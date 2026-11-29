"""Moteur de règles : évaluation, actions, délai et journal."""
from __future__ import annotations

import json
import sqlite3
import time
from typing import Any

from .actions import ACTIONS, render_template, validate_actions
from .conditions import evaluate_condition, validate_condition
from .db import now_iso, row, rows, session


class RuleEngine:
    """Cœur métier indépendant du transport (API, CLI, surveillance, tests)."""

    def select_rules(self, conn: sqlite3.Connection, event_type: str) -> list[dict]:
        return rows(
            conn,
            """SELECT * FROM rules
               WHERE enabled = 1 AND (event_type = ? OR event_type = '*')
               ORDER BY priority ASC, id ASC""",
            (event_type,),
        )

    def process_event(self, event_id: str, occurred_at: str | None = None,
                      db_path: str | None = None, appliquer_delai: bool = True) -> dict:
        """Traite un événement. `appliquer_delai=False` sert au chargement et aux tests."""
        stamp = occurred_at or now_iso()
        started = time.perf_counter()
        with session(db_path) as conn:
            event = row(conn, "SELECT * FROM events WHERE id = ?", (event_id,))
            if event is None:
                raise KeyError(f"Événement inconnu : {event_id}")

            conn.execute("UPDATE events SET status = 'en_cours' WHERE id = ?", (event_id,))
            try:
                payload = json.loads(event["payload"])
                if not isinstance(payload, dict):
                    raise ValueError("Les données doivent être un objet JSON.")
            except (json.JSONDecodeError, ValueError) as exc:
                conn.execute(
                    "UPDATE events SET status='echec', error=?, processed_at=?, duration_ms=? WHERE id=?",
                    (f"Données JSON invalides : {exc}", stamp,
                     round((time.perf_counter() - started) * 1000, 2), event_id),
                )
                return {"event_id": event_id, "status": "echec", "executions": [],
                        "error": f"Données JSON invalides : {exc}"}

            rules = self.select_rules(conn, event["type"])
            executions: list[dict] = []

            for rule in rules:
                condition = json.loads(rule["condition"])
                actions = json.loads(rule["actions"])
                t_rule = time.perf_counter()
                matched, trace = evaluate_condition(condition, payload)

                execution_id = conn.execute(
                    """INSERT INTO executions(event_id, rule_id, rule_code, rule_name, rule_version,
                                               matched, trace, status, created_at)
                       VALUES (?,?,?,?,?,?,?,?,?)""",
                    (event_id, rule["id"], rule["code"], rule["name"], rule["version"],
                     1 if matched else 0, json.dumps(trace, ensure_ascii=False, default=str),
                     "declenchee" if matched else "ignoree", stamp),
                ).lastrowid

                action_results: list[dict] = []
                status = "declenchee" if matched else "ignoree"
                error: str | None = None
                popup = None

                if matched:
                    # Délai pédagogique : rend visible le traitement asynchrone.
                    if appliquer_delai and rule["delay_ms"]:
                        time.sleep(rule["delay_ms"] / 1000)

                    for config in actions:
                        executor = ACTIONS.get(config.get("type", ""))
                        if executor is None:
                            action_results.append({"type": config.get("type"), "status": "echec",
                                                   "detail": "Exécuteur inconnu"})
                            continue
                        try:
                            action_results.append(executor.executer(config, payload, conn, execution_id))
                        except Exception as exc:  # une action ne doit jamais casser le flux
                            action_results.append({"type": config.get("type"), "status": "echec",
                                                   "detail": str(exc)})

                    failures = [a for a in action_results if a["status"] == "echec"]
                    if failures:
                        status = "echec"
                        error = "; ".join(a.get("detail", "") for a in failures)

                    message = ""
                    for config in actions:
                        if config.get("type") == "notifier" and config.get("message"):
                            message = render_template(config["message"], payload)
                            break
                    popup = {
                        "titre": rule["popup_title"],
                        "statut": rule["popup_status"],
                        "couleur": rule["color"],
                        "delai_ms": rule["delay_ms"],
                        "message": message,
                    }

                conn.execute(
                    """UPDATE executions SET action_count = ?, success_count = ?, status = ?,
                                             error = ?, duration_ms = ?, action_results = ?
                       WHERE id = ?""",
                    (len(action_results), sum(1 for a in action_results if a["status"] != "echec"),
                     status, error, round((time.perf_counter() - t_rule) * 1000, 2),
                     json.dumps(action_results, ensure_ascii=False), execution_id),
                )
                executions.append({
                    "id": execution_id,
                    "rule_id": rule["id"],
                    "rule_code": rule["code"],
                    "rule_name": rule["name"],
                    "matched": matched,
                    "status": status,
                    "actions": action_results,
                    "trace": trace,
                    "popup": popup,
                })

            duration = round((time.perf_counter() - started) * 1000, 2)
            conn.execute(
                "UPDATE events SET status='traite', processed_at=?, duration_ms=?, error=NULL WHERE id=?",
                (stamp, duration, event_id),
            )
            return {
                "event_id": event_id,
                "event_type": event["type"],
                "status": "traite",
                "duration_ms": duration,
                "matched": sum(1 for e in executions if e["matched"]),
                "evaluated": len(executions),
                "executions": executions,
                "occurred_at": stamp,
            }

    def test_rule(self, condition: dict, actions: list[dict], payload: dict) -> dict:
        """Test à blanc : aucune écriture, aucune notification."""
        validate_condition(condition)
        validate_actions(actions)
        started = time.perf_counter()
        matched, trace = evaluate_condition(condition, payload)
        previews = []
        for action in actions:
            executor = ACTIONS.get(action.get("type", ""))
            previews.append({
                "type": action.get("type"),
                "label": executor.label if executor else "Inconnu",
                "valid": executor is not None,
            })
        return {
            "matched": matched,
            "trace": trace,
            "actions": previews,
            "duration_ms": round((time.perf_counter() - started) * 1000, 3),
        }


def serialise_rule(rule: dict) -> dict:
    """Transforme une ligne SQL en objet lisible par l'interface."""
    condition = json.loads(rule["condition"])
    actions = json.loads(rule["actions"])
    return {
        **{k: v for k, v in rule.items() if k not in ("condition", "actions")},
        "condition": condition,
        "condition_summary": rule["summary"],
        "actions": actions,
        "action_types": [a.get("type") for a in actions],
        "enabled": bool(rule["enabled"]),
    }
