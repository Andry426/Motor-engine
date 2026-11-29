"""API HTTP + WebSocket du monolithe (FastAPI)."""
from __future__ import annotations

import asyncio
import csv
import io
import json
import uuid
from datetime import datetime, timedelta, timezone
from typing import Any

from fastapi import APIRouter, HTTPException, Query, Request, WebSocket, WebSocketDisconnect
from fastapi.responses import Response

from . import config, seed as seed_module
from .actions import ACTIONS, validate_actions
from .conditions import COMPOSITES, OPERATORS, ConditionError, summarise, validate_condition
from .db import now_iso, row, rows, scalar, session
from .engine import serialise_rule
from .schemas import (EventIn, JournalSelectionIn, OrderStatusIn, PayloadIn, ResetIn, RuleIn,
                      RuleTestIn, ScenarioIn, ScenarioUpdateIn, SelectionIn, WatchdogIn)
from .scenarios import (SCENARIOS, build_scenario, enregistrer_scenario,
                        lister_scenarios)

router = APIRouter(prefix="/api")


# --------------------------------------------------------------------------- #
# WebSocket : diffusion temps réel des événements du bus
# --------------------------------------------------------------------------- #
class WSManager:
    def __init__(self) -> None:
        self.clients: set[WebSocket] = set()
        self.lock = asyncio.Lock()

    async def connect(self, ws: WebSocket) -> None:
        await ws.accept()
        async with self.lock:
            self.clients.add(ws)

    async def disconnect(self, ws: WebSocket) -> None:
        async with self.lock:
            self.clients.discard(ws)

    async def broadcast(self, topic: str, data: dict) -> None:
        if not self.clients:
            return
        message = json.dumps({"topic": topic, "data": data}, ensure_ascii=False, default=str)
        dead = []
        for ws in list(self.clients):
            try:
                await ws.send_text(message)
            except Exception:
                dead.append(ws)
        for ws in dead:
            await self.disconnect(ws)

    async def forward(self, topic: str, data: dict) -> None:
        await self.broadcast(topic, data)


ws_manager = WSManager()


# --------------------------------------------------------------------------- #
# Utilitaires
# --------------------------------------------------------------------------- #
def _app(request: Request):
    return request.app.state


TYPES_COMMANDE = {"commande.creee", "commande.statut.change"}


def _resoudre_commande(conn, payload: dict) -> dict | None:
    identifiant = payload.get("commande_id")
    reference = str(payload.get("reference") or "").strip()
    commande = None
    if identifiant not in (None, ""):
        try:
            commande = row(conn, "SELECT * FROM orders WHERE id = ?", (int(identifiant),))
        except (TypeError, ValueError):
            commande = None
    if commande is None and reference:
        commande = row(conn, "SELECT * FROM orders WHERE reference = ?", (reference,))
    if commande is not None and reference and commande["reference"] != reference:
        raise HTTPException(422, "La référence ne correspond pas à la commande indiquée.")
    return commande


def _preparer_evenement(event_type: str, payload: dict) -> tuple[dict, int | None]:
    """Valide et relie les événements qui concernent une commande."""
    if event_type not in TYPES_COMMANDE and event_type != "paiement.recu":
        return payload, None
    with session() as conn:
        commande = _resoudre_commande(conn, payload)
        if event_type == "commande.creee" and commande is None:
            client = payload.get("client") if isinstance(payload.get("client"), dict) else {}
            customer = None
            if client.get("id") not in (None, ""):
                try:
                    customer = row(conn, "SELECT * FROM customers WHERE id = ?", (int(client["id"]),))
                except (TypeError, ValueError):
                    customer = None
            if customer is None and client.get("segment"):
                customer = row(conn, "SELECT * FROM customers WHERE segment = ? ORDER BY id LIMIT 1",
                               (client["segment"],))
            if customer is None:
                customer = row(conn, "SELECT * FROM customers ORDER BY id LIMIT 1")
            if customer is None:
                raise HTTPException(422, "Aucun client disponible pour créer la commande.")
            try:
                montant = float(payload.get("montant"))
            except (TypeError, ValueError):
                raise HTTPException(422, "Le montant est obligatoire pour créer la commande.") from None
            reference = str(payload.get("reference") or f"CMD-EVT-{uuid.uuid4().hex[:6].upper()}")
            stamp = now_iso()
            cursor = conn.execute(
                """INSERT INTO orders(reference, customer_id, amount, currency, status, priority,
                                      items_count, channel, created_at, updated_at)
                   VALUES (?,?,?,'MGA','creee','normale',?,?,?,?)""",
                (reference, customer["id"], montant, int(payload.get("nombre_articles") or 1),
                 str(payload.get("canal") or "en ligne"), stamp, stamp),
            )
            commande = row(conn, "SELECT * FROM orders WHERE id = ?", (cursor.lastrowid,))
        if event_type in TYPES_COMMANDE and commande is None:
            raise HTTPException(
                422,
                "Une commande existante est obligatoire pour cet événement : "
                "renseignez une référence ou un identifiant valide.",
            )
        if event_type == "paiement.recu" and payload.get("reference") and commande is None:
            raise HTTPException(422, "La commande référencée par le paiement est introuvable.")
        if event_type == "commande.statut.change" and commande is not None:
            cible = str(payload.get("statut") or "")
            if cible not in {"creee", "confirmee", "expediee", "livree", "annulee"}:
                raise HTTPException(422, "Le nouveau statut de la commande est invalide.")
            ancien = str(payload.get("ancien_statut") or commande["status"])
            if cible != commande["status"]:
                autorisees = TRANSITIONS_AUTORISEES.get(commande["status"], set())
                if cible not in autorisees:
                    raise HTTPException(
                        409,
                        f"Transition interdite : {commande['status']} → {cible}. "
                        f"États autorisés : {', '.join(sorted(autorisees)) or 'aucun (état final)'}.",
                    )
                ancien = commande["status"]
                conn.execute("UPDATE orders SET status = ?, updated_at = ? WHERE id = ?",
                             (cible, now_iso(), commande["id"]))
            payload = {
                **payload,
                "commande_id": commande["id"],
                "reference": commande["reference"],
                "ancien_statut": ancien,
                "statut": cible,
            }
        elif commande is not None:
            payload = {
                **payload,
                "commande_id": commande["id"],
                "reference": commande["reference"],
            }
        return payload, commande["id"] if commande else None


async def ingest_event(event_type: str, payload: dict, source: str = "interface") -> dict:
    payload, order_id = _preparer_evenement(event_type, payload)
    event_id = str(uuid.uuid4())
    received = now_iso()
    with session() as conn:
        conn.execute(
            "INSERT INTO events(id, type, source, payload, order_id, status, received_at) "
            "VALUES (?,?,?,?,?,'en_attente',?)",
            (event_id, event_type, source, json.dumps(payload, ensure_ascii=False), order_id, received),
        )
        row_ = row(conn, "SELECT * FROM events WHERE id = ?", (event_id,))
    from .main import bus  # import tardif pour éviter un cycle
    await bus.publish_event(row_)
    return {"id": event_id, "type": event_type, "status": "en_attente", "received_at": received,
            "order_id": order_id}


def _parse_event(event: dict) -> dict:
    payload = event.get("payload")
    if isinstance(payload, str):
        try:
            event["payload"] = json.loads(payload)
        except json.JSONDecodeError:
            event["payload"] = {}
    return event


def _log_filters(event_type: str | None, status: str | None, rule_code: str | None,
                 matched: bool | None, q: str | None) -> tuple[str, list[Any]]:
    clauses, params = [], []
    if event_type:
        clauses.append("e.type = ?")
        params.append(event_type)
    if status:
        clauses.append("x.status = ?")
        params.append(status)
    if rule_code:
        clauses.append("x.rule_code = ?")
        params.append(rule_code)
    if matched is not None:
        clauses.append("x.matched = ?")
        params.append(1 if matched else 0)
    if q:
        clauses.append("(e.payload LIKE ? OR x.rule_name LIKE ? OR x.rule_code LIKE ? OR x.error LIKE ?)")
        params.extend([f"%{q}%"] * 4)
    where = ("WHERE " + " AND ".join(clauses)) if clauses else ""
    return where, params


# --------------------------------------------------------------------------- #
# Santé et métadonnées
# --------------------------------------------------------------------------- #
@router.get("/health")
async def health(request: Request):
    state = _app(request)
    with session() as conn:
        events = scalar(conn, "SELECT COUNT(*) FROM events")
        pending = scalar(conn, "SELECT COUNT(*) FROM events WHERE status IN ('en_attente','en_cours')")
    return {
        "status": "ok",
        "version": config.APP_VERSION,
        "events": events,
        "pending": pending,
        "queue": state.bus.queued,
        "workers_running": state.bus.running,
        "watchdog": state.watchdog.status(),
        "websockets": len(ws_manager.clients),
        "database": str(config.DB_PATH),
    }


@router.get("/meta")
async def meta():
    with session() as conn:
        types = [r["type"] for r in rows(conn, "SELECT DISTINCT type FROM events ORDER BY type")]
        rule_types = [r["event_type"] for r in rows(conn, "SELECT DISTINCT event_type FROM rules")]
    return {
        "app": config.APP_NAME,
        "version": config.APP_VERSION,
        "event_types": sorted((set(types) | set(rule_types)) - {"*"}),
        "operators": [{"name": s.name, "label_fr": s.label} for s in OPERATORS.values()],
        "composites": sorted(COMPOSITES),
        "action_types": [{"name": a.type, "label": a.label} for a in ACTIONS.values()],
        "scenarios": lister_scenarios(),
    }


@router.get("/stats")
async def stats():
    today = datetime.now(timezone.utc).replace(microsecond=0)
    since_24h = (today - timedelta(hours=24)).isoformat().replace("+00:00", "Z")
    since_7d = (today - timedelta(days=7)).isoformat().replace("+00:00", "Z")

    with session() as conn:
        events_total = scalar(conn, "SELECT COUNT(*) FROM events") or 0
        events_24h = scalar(conn, "SELECT COUNT(*) FROM events WHERE received_at >= ?", (since_24h,)) or 0
        rules_total = scalar(conn, "SELECT COUNT(*) FROM rules") or 0
        rules_enabled = scalar(conn, "SELECT COUNT(*) FROM rules WHERE enabled = 1") or 0
        evaluations = scalar(conn, "SELECT COUNT(*) FROM executions") or 0
        triggered = scalar(conn, "SELECT COUNT(*) FROM executions WHERE matched = 1") or 0
        notifications = scalar(conn, "SELECT COUNT(*) FROM notifications") or 0
        avg_duration = scalar(conn, "SELECT ROUND(AVG(duration_ms), 2) FROM events WHERE status='traite'") or 0
        max_duration = scalar(conn, "SELECT ROUND(MAX(duration_ms), 2) FROM events WHERE status='traite'") or 0

        series_raw = rows(
            conn,
            """SELECT substr(e.received_at, 1, 10) AS day, COUNT(DISTINCT e.id) AS events,
                      SUM(CASE WHEN x.matched = 1 THEN 1 ELSE 0 END) AS triggers
               FROM events e LEFT JOIN executions x ON x.event_id = e.id
               WHERE e.received_at >= ? GROUP BY day ORDER BY day""",
            (since_7d,),
        )
        by_type = rows(conn, "SELECT type, COUNT(*) AS count FROM events GROUP BY type ORDER BY count DESC")
        top_rules = rows(
            conn,
            """SELECT r.code, r.name, r.color, COUNT(*) AS count
               FROM executions x JOIN rules r ON r.id = x.rule_id
               WHERE x.matched = 1 GROUP BY r.id ORDER BY count DESC LIMIT 6""",
        )
        channels = rows(
            conn,
            "SELECT channel, COUNT(*) AS count FROM notifications GROUP BY channel ORDER BY count DESC",
        )
        statuses = rows(conn, "SELECT status, COUNT(*) AS count FROM events GROUP BY status")
        recent = rows(
            conn,
            """SELECT e.*, (SELECT COUNT(*) FROM executions x WHERE x.event_id=e.id AND x.matched=1) AS triggered
               FROM events e ORDER BY e.received_at DESC LIMIT 8""",
        )
        recent_exec = rows(
            conn,
            """SELECT x.*, e.type AS event_type FROM executions x JOIN events e ON e.id = x.event_id
               WHERE x.matched = 1 ORDER BY x.created_at DESC, x.id DESC LIMIT 8""",
        )

    # Série complète sur 7 jours (jours sans événement inclus)
    series_map = {r["day"]: r for r in series_raw}
    series = []
    for offset in range(6, -1, -1):
        day = (today - timedelta(days=offset)).strftime("%Y-%m-%d")
        entry = series_map.get(day, {})
        series.append({"date": day, "events": entry.get("events", 0) or 0,
                       "triggers": entry.get("triggers", 0) or 0})

    return {
        "events_total": events_total,
        "events_24h": events_24h,
        "rules_total": rules_total,
        "rules_enabled": rules_enabled,
        "evaluations": evaluations,
        "triggered": triggered,
        "trigger_rate": round(triggered / evaluations * 100, 1) if evaluations else 0,
        "notifications": notifications,
        "avg_duration_ms": avg_duration,
        "max_duration_ms": max_duration,
        "series": series,
        "by_type": by_type,
        "top_rules": top_rules,
        "channels": channels,
        "statuses": statuses,
        "recent_events": [_parse_event(e) for e in recent],
        "recent_executions": recent_exec,
    }


# --------------------------------------------------------------------------- #
# Événements
# --------------------------------------------------------------------------- #
@router.get("/events")
async def list_events(
    event_type: str | None = Query(default=None),
    status: str | None = Query(default=None),
    q: str | None = Query(default=None, max_length=120),
    limit: int = Query(default=25, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
):
    clauses, params = [], []
    if event_type:
        clauses.append("e.type = ?")
        params.append(event_type)
    if status:
        clauses.append("e.status = ?")
        params.append(status)
    if q:
        clauses.append("(e.payload LIKE ? OR e.id LIKE ? OR e.type LIKE ?)")
        params.extend([f"%{q}%"] * 3)
    where = ("WHERE " + " AND ".join(clauses)) if clauses else ""
    with session() as conn:
        total = scalar(conn, f"SELECT COUNT(*) FROM events e {where}", tuple(params)) or 0
        items = rows(
            conn,
            f"""SELECT e.*,
                    (SELECT COUNT(*) FROM executions x WHERE x.event_id = e.id) AS evaluations,
                    (SELECT COUNT(*) FROM executions x WHERE x.event_id = e.id AND x.matched = 1) AS triggered
                FROM events e {where}
                ORDER BY e.received_at DESC LIMIT ? OFFSET ?""",
            tuple(params) + (limit, offset),
        )
    return {"total": total, "items": [_parse_event(e) for e in items], "limit": limit, "offset": offset}


@router.get("/events/{event_id}")
async def get_event(event_id: str):
    with session() as conn:
        event = row(conn, "SELECT * FROM events WHERE id = ?", (event_id,))
        if event is None:
            raise HTTPException(404, "Événement introuvable.")
        executions = rows(
            conn,
            """SELECT x.*, r.color AS rule_color, r.delay_ms AS rule_delay
               FROM executions x LEFT JOIN rules r ON r.id = x.rule_id
               WHERE x.event_id = ? ORDER BY x.id""",
            (event_id,),
        )
        notifications = rows(
            conn,
            """SELECT n.* FROM notifications n JOIN executions x ON x.id = n.execution_id
               WHERE x.event_id = ? ORDER BY n.id""",
            (event_id,),
        )
    for execution in executions:
        try:
            execution["trace"] = json.loads(execution["trace"])
        except (TypeError, json.JSONDecodeError):
            execution["trace"] = {}
    return {"event": _parse_event(event), "executions": executions, "notifications": notifications}


@router.post("/events", status_code=202)
async def create_event(body: EventIn):
    return await ingest_event(body.type, body.payload, body.source)


@router.post("/events/delete")
async def delete_events(body: SelectionIn):
    if not body.ids:
        return {"deleted": 0}
    placeholders = ",".join("?" * len(body.ids))
    with session() as conn:
        cursor = conn.execute(f"DELETE FROM events WHERE id IN ({placeholders})", tuple(body.ids))
        deleted = cursor.rowcount
    await ws_manager.broadcast("event.deleted", {"count": deleted})
    return {"deleted": deleted}


# --------------------------------------------------------------------------- #
# Règles
# --------------------------------------------------------------------------- #
@router.get("/rules")
async def list_rules():
    with session() as conn:
        items = rows(conn, "SELECT * FROM rules ORDER BY code ASC")
    return {"items": [serialise_rule(r) for r in items]}


def _validate_rule(body: RuleIn) -> None:
    try:
        validate_condition(body.condition)
        validate_actions(body.actions)
    except (ConditionError, ValueError) as exc:
        raise HTTPException(422, str(exc)) from exc


@router.post("/rules", status_code=201)
async def create_rule(body: RuleIn, request: Request):
    _validate_rule(body)
    with session() as conn:
        count = scalar(conn, "SELECT COUNT(*) FROM rules") or 0
        code = body.code or f"R-{count + 1:02d}"
        if row(conn, "SELECT id FROM rules WHERE code = ?", (code,)):
            raise HTTPException(409, f"Le code {code} existe déjà.")
        stamp = now_iso()
        cursor = conn.execute(
            """INSERT INTO rules(code, name, summary, description, event_type, condition, actions,
                                 color, delay_ms, popup_title, popup_status, priority,
                                 enabled, version, created_at, updated_at)
               VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,1,?,?)""",
            (code, body.name, body.summary, body.description, body.event_type,
             json.dumps(body.condition, ensure_ascii=False), json.dumps(body.actions, ensure_ascii=False),
             body.color, body.delay_ms, body.popup_title, body.popup_status, body.priority,
             1 if body.enabled else 0, stamp, stamp),
        )
        rule = row(conn, "SELECT * FROM rules WHERE id = ?", (cursor.lastrowid,))
    await ws_manager.broadcast("rule.changed", {"action": "created", "code": rule["code"]})
    return serialise_rule(rule)


@router.put("/rules/{rule_id}")
async def update_rule(rule_id: int, body: RuleIn):
    _validate_rule(body)
    with session() as conn:
        existing = row(conn, "SELECT * FROM rules WHERE id = ?", (rule_id,))
        if existing is None:
            raise HTTPException(404, "Règle introuvable.")
        conn.execute(
            """UPDATE rules SET name=?, summary=?, description=?, event_type=?,
                   condition=?, actions=?, color=?, delay_ms=?, popup_title=?, popup_status=?,
                   priority=?, enabled=?, version=version+1, updated_at=?
               WHERE id=?""",
            (body.name, body.summary, body.description, body.event_type,
             json.dumps(body.condition, ensure_ascii=False), json.dumps(body.actions, ensure_ascii=False),
             body.color, body.delay_ms, body.popup_title, body.popup_status,
             body.priority, 1 if body.enabled else 0, now_iso(), rule_id),
        )
        rule = row(conn, "SELECT * FROM rules WHERE id = ?", (rule_id,))
    await ws_manager.broadcast("rule.changed", {"action": "updated", "code": rule["code"]})
    return serialise_rule(rule)


@router.patch("/rules/{rule_id}/toggle")
async def toggle_rule(rule_id: int):
    with session() as conn:
        rule = row(conn, "SELECT * FROM rules WHERE id = ?", (rule_id,))
        if rule is None:
            raise HTTPException(404, "Règle introuvable.")
        new_state = 0 if rule["enabled"] else 1
        conn.execute("UPDATE rules SET enabled=?, updated_at=? WHERE id=?",
                     (new_state, now_iso(), rule_id))
        rule = row(conn, "SELECT * FROM rules WHERE id = ?", (rule_id,))
    await ws_manager.broadcast("rule.changed", {"action": "toggled", "code": rule["code"]})
    return serialise_rule(rule)


@router.delete("/rules/{rule_id}", status_code=204)
async def delete_rule(rule_id: int):
    with session() as conn:
        rule = row(conn, "SELECT * FROM rules WHERE id = ?", (rule_id,))
        if rule is None:
            raise HTTPException(404, "Règle introuvable.")
        conn.execute("DELETE FROM rules WHERE id = ?", (rule_id,))
    await ws_manager.broadcast("rule.changed", {"action": "deleted", "code": rule["code"]})
    return Response(status_code=204)


@router.post("/rules/test")
async def test_condition(body: RuleTestIn):
    from .engine import RuleEngine
    engine = RuleEngine()
    try:
        return engine.test_rule(body.condition, body.actions, body.payload)
    except (ConditionError, ValueError) as exc:
        raise HTTPException(422, str(exc)) from exc


@router.post("/rules/{rule_id}/test")
async def test_saved_rule(rule_id: int, body: PayloadIn):
    from .engine import RuleEngine
    with session() as conn:
        rule = row(conn, "SELECT * FROM rules WHERE id = ?", (rule_id,))
    if rule is None:
        raise HTTPException(404, "Règle introuvable.")
    engine = RuleEngine()
    result = engine.test_rule(json.loads(rule["condition"]), json.loads(rule["actions"]), body.payload)
    return {"rule": serialise_rule(rule), **result}


# --------------------------------------------------------------------------- #
# Journal d'exécution
# --------------------------------------------------------------------------- #
@router.get("/journal")
async def journal(
    event_type: str | None = None,
    status: str | None = None,
    rule_code: str | None = None,
    matched: bool | None = None,
    q: str | None = Query(default=None, max_length=120),
    limit: int = Query(default=30, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
):
    where, params = _log_filters(event_type, status, rule_code, matched, q)
    with session() as conn:
        total = scalar(conn, f"SELECT COUNT(*) FROM executions x JOIN events e ON e.id = x.event_id {where}",
                       tuple(params)) or 0
        items = rows(
            conn,
            f"""SELECT x.id, x.event_id, x.rule_code, x.rule_name, x.rule_version, x.matched, x.status,
                       x.action_count, x.success_count, x.duration_ms, x.trace, x.action_results,
                       x.error, x.created_at, r.color AS rule_color, r.delay_ms AS rule_delay,
                       e.type AS event_type, e.source AS event_source, e.received_at
                FROM executions x JOIN events e ON e.id = x.event_id
                LEFT JOIN rules r ON r.id = x.rule_id
                {where} ORDER BY x.created_at DESC, x.id DESC LIMIT ? OFFSET ?""",
            tuple(params) + (limit, offset),
        )
        ids = [i["id"] for i in items]
        notifications: list[dict] = []
        if ids:
            placeholders = ",".join("?" * len(ids))
            notifications = rows(
                conn,
                f"SELECT * FROM notifications WHERE execution_id IN ({placeholders}) ORDER BY id",
                tuple(ids),
            )
    by_exec: dict[int, list] = {}
    for notification in notifications:
        by_exec.setdefault(notification["execution_id"], []).append(notification)
    for item in items:
        try:
            item["trace"] = json.loads(item["trace"])
        except (TypeError, json.JSONDecodeError):
            item["trace"] = {}
        try:
            item["action_results"] = json.loads(item["action_results"] or "[]")
        except (TypeError, json.JSONDecodeError):
            item["action_results"] = []
        item["matched"] = bool(item["matched"])
        item["notifications"] = by_exec.get(item["id"], [])
    return {"total": total, "items": items, "limit": limit, "offset": offset}


@router.post("/journal/delete")
async def delete_journal(body: JournalSelectionIn):
    if not body.ids:
        return {"deleted": 0}
    placeholders = ",".join("?" * len(body.ids))
    with session() as conn:
        cursor = conn.execute(f"DELETE FROM executions WHERE id IN ({placeholders})", tuple(body.ids))
        deleted = cursor.rowcount
    await ws_manager.broadcast("journal.deleted", {"count": deleted})
    return {"deleted": deleted}


@router.get("/journal.csv")
async def journal_csv():
    with session() as conn:
        items = rows(
            conn,
            """SELECT x.created_at, e.type AS event_type, x.rule_code, x.rule_name, x.matched,
                      x.status, x.action_count, x.duration_ms, x.error, e.id AS event_id
               FROM executions x JOIN events e ON e.id = x.event_id
               ORDER BY x.created_at DESC, x.id DESC LIMIT 5000""",
        )
    buffer = io.StringIO()
    writer = csv.writer(buffer, delimiter=";")
    writer.writerow(["horodatage", "type_evenement", "code_regle", "nom_regle", "declenchee",
                     "statut", "actions", "duree_ms", "erreur", "id_evenement"])
    for item in items:
        writer.writerow([item["created_at"], item["event_type"], item["rule_code"], item["rule_name"],
                         "oui" if item["matched"] else "non", item["status"], item["action_count"],
                         item["duration_ms"], item["error"] or "", item["event_id"]])
    return Response(
        content=buffer.getvalue(),
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": 'attachment; filename="journal-execution.csv"'},
    )


@router.get("/notifications")
async def list_notifications(limit: int = Query(default=50, ge=1, le=200)):
    with session() as conn:
        items = rows(
            conn,
            """SELECT n.*, x.rule_code, x.rule_name, e.type AS event_type
               FROM notifications n JOIN executions x ON x.id = n.execution_id
               JOIN events e ON e.id = x.event_id
               ORDER BY n.created_at DESC, n.id DESC LIMIT ?""",
            (limit,),
        )
    return {"items": items}


# --------------------------------------------------------------------------- #
# Commandes
# --------------------------------------------------------------------------- #
TRANSITIONS_AUTORISEES = {
    "creee": {"confirmee", "annulee"},
    "confirmee": {"expediee", "annulee"},
    "expediee": {"livree"},
    "livree": set(),
    "annulee": set(),
}


@router.get("/orders")
async def list_orders(limit: int = Query(default=50, ge=1, le=200)):
    with session() as conn:
        items = rows(
            conn,
            """SELECT o.*, c.name AS customer_name, c.segment AS customer_segment, c.email AS customer_email
               FROM orders o JOIN customers c ON c.id = o.customer_id
               ORDER BY o.created_at DESC LIMIT ?""",
            (limit,),
        )
    return {"items": items}


@router.patch("/orders/{order_id}/status")
async def change_order_status(order_id: int, body: OrderStatusIn):
    from .seed import _order_payload
    with session() as conn:
        order = row(conn, "SELECT * FROM orders WHERE id = ?", (order_id,))
        if order is None:
            raise HTTPException(404, "Commande introuvable.")
        if order["status"] == body.status:
            raise HTTPException(409, "La commande possède déjà ce statut.")
        autorisees = TRANSITIONS_AUTORISEES.get(order["status"], set())
        if body.status not in autorisees:
            raise HTTPException(
                409,
                f"Transition interdite : {order['status']} → {body.status}. "
                f"États autorisés : {', '.join(sorted(autorisees)) or 'aucun (état final)'}.",
            )
        previous = order["status"]
        conn.execute("UPDATE orders SET status = ?, updated_at = ? WHERE id = ?",
                     (body.status, now_iso(), order_id))
        payload = _order_payload(conn, {**order, "status": body.status},
                                 ancien_statut=previous, statut=body.status)
    result = await ingest_event("commande.statut.change", payload, source="interface")
    return {**result, "commande_id": order_id, "ancien_statut": previous, "statut": body.status}


# --------------------------------------------------------------------------- #
# Démonstration, watchdog, maintenance
# --------------------------------------------------------------------------- #
@router.get("/scenarios")
async def list_scenarios():
    return {"items": lister_scenarios()}


@router.put("/scenarios/{scenario_id}")
async def update_scenario(scenario_id: str, body: ScenarioUpdateIn):
    try:
        scenario = enregistrer_scenario(scenario_id, body.libelle, body.description, body.params)
    except ValueError as exc:
        raise HTTPException(404, str(exc)) from exc
    await ws_manager.broadcast("scenario.changed", {"id": scenario_id})
    return scenario


@router.post("/demo/scenario", status_code=202)
async def run_scenario(body: ScenarioIn):
    try:
        event_type, payload = build_scenario(body.scenario)
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from exc
    return await ingest_event(event_type, payload, source="scénario")


@router.get("/watchdog")
async def watchdog_status(request: Request):
    return _app(request).watchdog.status()


def start_watcher(state) -> dict:
    """Démarre le watchdog et branche les fichiers déposés sur le bus."""
    loop = state.loop

    def on_file(path):
        try:
            raw = json.loads(path.read_text(encoding="utf-8"))
            event_type = raw.get("type", "fichier.depose")
            payload = raw.get("payload", raw)
            futur = asyncio.run_coroutine_threadsafe(
                ingest_event(event_type, payload, source="surveillance"), loop
            )
            futur.result(timeout=10)
        except Exception as exc:  # fichier invalide : signalé dans le statut
            state.watchdog.last_error = f"{path.name} : {exc}"

    status = state.watchdog.start(on_file)
    with session() as conn:
        conn.execute("INSERT OR REPLACE INTO settings(key, value) VALUES ('watchdog_enabled', ?)",
                     ("1" if status["running"] else "0",))
    return status


@router.post("/watchdog")
async def watchdog_toggle(body: WatchdogIn, request: Request):
    state = _app(request)
    status = start_watcher(state) if body.enabled else state.watchdog.stop()
    if not body.enabled:
        with session() as conn:
            conn.execute("INSERT OR REPLACE INTO settings(key, value) VALUES ('watchdog_enabled', '0')")
    await ws_manager.broadcast("watchdog.changed", status)
    return status


@router.post("/demo/reset")
async def reset_demo(body: ResetIn):
    if body.confirm != "EFFACER":
        raise HTTPException(422, "Confirmation invalide : envoyez {'confirm': 'EFFACER'}.")
    result = await asyncio.to_thread(seed_module.seed, True, None, False)
    await ws_manager.broadcast("demo.reset", {"counts": result})
    return result


@router.get("/series")
async def event_series():
    return {"items": (await stats())["series"]}


# --------------------------------------------------------------------------- #
# WebSocket
# --------------------------------------------------------------------------- #
@router.websocket("/ws")
async def websocket_endpoint(ws: WebSocket):
    await ws_manager.connect(ws)
    try:
        await ws.send_text(json.dumps({"topic": "hello", "data": {"server_time": now_iso()}}))
        while True:
            message = await ws.receive_text()
            if message == "ping":
                await ws.send_text(json.dumps({"topic": "pong", "data": {"time": now_iso()}}))
    except WebSocketDisconnect:
        pass
    finally:
        await ws_manager.disconnect(ws)
