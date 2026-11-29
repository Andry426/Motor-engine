"""Jeu de démonstration : 12 clients, 12 commandes et 6 règles.

Par défaut, le journal est vide : les événements peuvent être injectés depuis
l'interface ou par `python -m app.seed` pour charger aussi l'historique.
"""
from __future__ import annotations

import json
import uuid
from datetime import datetime, timedelta, timezone

from .db import init_db, now_iso, scalar, session
from .engine import RuleEngine

DEMO_FLAG = "demo_seeded"


def _iso(dt: datetime) -> str:
    return dt.astimezone(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


CUSTOMERS = [
    ("Rakoto Andriana", "rakoto.andriana@exemple.mg", "+261 34 11 222 01", "prioritaire", "Antananarivo"),
    ("Rasoa Miora", "rasoa.miora@exemple.mg", "+261 33 12 333 02", "standard", "Toamasina"),
    ("Andry Raveloson", "andry.raveloson@exemple.mg", "+261 32 13 444 03", "standard", "Antsirabe"),
    ("Hery Ramanana", "hery.ramanana@exemple.mg", "+261 34 14 555 04", "prioritaire", "Antananarivo"),
    ("Fanja Rakotomalala", "fanja.rakotomalala@exemple.mg", "+261 33 15 666 05", "standard", "Mahajanga"),
    ("Tojo Randrianasolo", "tojo.randrianasolo@exemple.mg", "+261 32 16 777 06", "standard", "Fianarantsoa"),
    ("Lalao Razafindrakoto", "lalao.razafindrakoto@exemple.mg", "+261 34 17 888 07", "prioritaire", "Antananarivo"),
    ("Mamy Ranaivoson", "mamy.ranaivoson@exemple.mg", "+261 33 18 999 08", "standard", "Nosy Be"),
    ("Nirina Andriamihaja", "nirina.andriamihaja@exemple.mg", "+261 32 19 101 09", "standard", "Antananarivo"),
    ("Soa Ratsimandresy", "soa.ratsimandresy@exemple.mg", "+261 34 20 202 10", "standard", "Toliara"),
    ("Faly Razafimahatratra", "faly.razafimahatratra@exemple.mg", "+261 33 21 303 11", "prioritaire", "Antananarivo"),
    ("Vola Rabemananjara", "vola.rabemananjara@exemple.mg", "+261 32 22 404 12", "standard", "Toamasina"),
]

# (référence, client, montant, statut, priorité, articles, canal, heures écoulées)
ORDERS = [
    ("CMD-2026-101", 1, 1_850_000, "confirmee", "haute", 4, "en ligne", 92),
    ("CMD-2026-102", 2, 245_000, "expediee", "normale", 2, "mobile", 86),
    ("CMD-2026-103", 3, 780_000, "confirmee", "normale", 5, "boutique", 79),
    ("CMD-2026-104", 4, 2_400_000, "expediee", "critique", 3, "en ligne", 71),
    ("CMD-2026-105", 5, 96_500, "annulee", "normale", 1, "mobile", 64),
    ("CMD-2026-106", 6, 420_000, "confirmee", "normale", 5, "partenaire", 57),
    ("CMD-2026-107", 7, 3_150_000, "confirmee", "critique", 8, "en ligne", 48),
    ("CMD-2026-108", 8, 315_000, "expediee", "normale", 2, "boutique", 39),
    ("CMD-2026-109", 9, 1_120_000, "confirmee", "haute", 4, "en ligne", 30),
    ("CMD-2026-110", 10, 58_000, "annulee", "normale", 1, "mobile", 21),
    ("CMD-2026-111", 11, 1_680_000, "expediee", "haute", 7, "partenaire", 12),
    ("CMD-2026-112", 12, 210_000, "confirmee", "normale", 3, "en ligne", 4),
]

RULES = [
    {
        "code": "R-01",
        "name": "Commande importante",
        "summary": "Montant supérieur à 1 000 000 Ar",
        "description": "Signale au responsable toute commande dépassant un million d'ariary.",
        "event_type": "commande.creee",
        "condition": {"op": "gt", "field": "montant", "value": 1_000_000},
        "actions": [
            {"type": "notifier", "canal": "courriel", "destinataire": "responsable@exemple.mg",
             "sujet": "Commande importante {reference}",
             "message": "La commande {reference} de {montant:,.0f} Ar dépasse le seuil."},
            {"type": "prioriser", "priorite": "haute"},
        ],
        "color": "#d64545",
        "delay_ms": 900,
        "popup_title": "Commande importante",
        "popup_status": "Alerte envoyée",
        "priority": 10,
    },
    {
        "code": "R-02",
        "name": "Client prioritaire",
        "summary": "Client du segment prioritaire",
        "description": "Signale au service commercial toute commande d'un client prioritaire.",
        "event_type": "commande.creee",
        "condition": {"op": "eq", "field": "client.segment", "value": "prioritaire"},
        "actions": [
            {"type": "notifier", "canal": "tableau", "destinataire": "commercial",
             "sujet": "Client prioritaire {reference}",
             "message": "{client.nom} a commandé {nombre_articles} article(s) pour {montant:,.0f} Ar."},
        ],
        "color": "#7c4dff",
        "delay_ms": 700,
        "popup_title": "Client prioritaire",
        "popup_status": "Client signalé",
        "priority": 20,
    },
    {
        "code": "R-03",
        "name": "Commande annulée",
        "summary": "Statut de la commande égal à annulée",
        "description": "Prévient le responsable dès qu'une commande est annulée.",
        "event_type": "commande.statut.change",
        "condition": {"op": "eq", "field": "statut", "value": "annulee"},
        "actions": [
            {"type": "notifier", "canal": "courriel", "destinataire": "responsable@exemple.mg",
             "sujet": "Annulation {reference}",
             "message": "La commande {reference} ({montant:,.0f} Ar) a été annulée."},
        ],
        "color": "#e07a1f",
        "delay_ms": 800,
        "popup_title": "Commande annulée",
        "popup_status": "Responsable prévenu",
        "priority": 30,
    },
    {
        "code": "R-04",
        "name": "Stock faible",
        "summary": "Quantité disponible sous le seuil minimum",
        "description": "Alerte la logistique quand un produit passe sous son seuil.",
        "event_type": "stock.faible",
        "condition": {"op": "lt", "field": "disponible", "value_field": "seuil_minimum"},
        "actions": [
            {"type": "notifier", "canal": "tableau", "destinataire": "logistique",
             "sujet": "Stock faible {code_produit}",
             "message": "{produit} : {disponible} unités pour un seuil de {seuil_minimum}."},
        ],
        "color": "#c9a227",
        "delay_ms": 600,
        "popup_title": "Stock faible",
        "popup_status": "Réapprovisionnement demandé",
        "priority": 40,
    },
    {
        "code": "R-05",
        "name": "Paiement reçu",
        "summary": "Facture présente dans le paiement",
        "description": "Confirme au service financier la réception d'un paiement.",
        "event_type": "paiement.recu",
        "condition": {"op": "exists", "field": "facture", "value": True},
        "actions": [
            {"type": "notifier", "canal": "courriel", "destinataire": "finance@exemple.mg",
             "sujet": "Paiement {facture}",
             "message": "Paiement de {montant:,.0f} Ar reçu pour la facture {facture}."},
        ],
        "color": "#1f8a5b",
        "delay_ms": 500,
        "popup_title": "Paiement reçu",
        "popup_status": "Paiement enregistré",
        "priority": 50,
    },
    {
        "code": "R-06",
        "name": "Alerte critique",
        "summary": "Gravité de l'alerte égale à critique",
        "description": "Prévient l'astreinte par SMS et sur le tableau de bord.",
        "event_type": "alerte.critique",
        "condition": {"op": "eq", "field": "gravite", "value": "critique"},
        "actions": [
            {"type": "notifier", "canal": "sms", "destinataire": "+261 34 00 000 00",
             "sujet": "Alerte {code}",
             "message": "[{service}] {message}"},
            {"type": "notifier", "canal": "tableau", "destinataire": "astreinte",
             "sujet": "Alerte critique {code}", "message": "{message}"},
        ],
        "color": "#a61b1b",
        "delay_ms": 1_200,
        "popup_title": "Alerte critique",
        "popup_status": "Astreinte prévenue",
        "priority": 5,
    },
]


def _order_payload(conn, order: dict, **extra) -> dict:
    client = conn.execute("SELECT * FROM customers WHERE id = ?", (order["customer_id"],)).fetchone()
    payload = {
        "commande_id": order["id"],
        "reference": order["reference"],
        "montant": order["amount"],
        "devise": order["currency"],
        "statut": order["status"],
        "nombre_articles": order["items_count"],
        "canal": order["channel"],
        "client": {
            "id": client["id"],
            "nom": client["name"],
            "courriel": client["email"],
            "segment": client["segment"],
            "ville": client["city"],
        },
    }
    payload.update(extra)
    return payload


def reset_database(db_path: str | None = None) -> None:
    with session(db_path) as conn:
        for table in ("notifications", "executions", "events", "rules", "orders", "customers", "settings"):
            conn.execute(f"DROP TABLE IF EXISTS {table}")
    init_db(db_path)


def _seed_journal(conn, orders, heures_par_reference, maintenant, db_path) -> int:
    """Injecte les événements et le journal de démonstration (option CLI)."""
    events: list[tuple[str, str, dict, float]] = []

    for order in orders:
        events.append(("commande.creee", "jeu de démonstration",
                       _order_payload(conn, order, statut="creee"),
                       heures_par_reference[order["reference"]] + 0.5))

    for order, new_status in ((orders[1], "expediee"), (orders[4], "annulee"), (orders[6], "annulee")):
        events.append(("commande.statut.change", "jeu de démonstration",
                       _order_payload(conn, order, ancien_statut="confirmee", statut=new_status),
                       max(heures_par_reference[order["reference"]] - 0.4, 0.3)))

    for code, product, available, minimum, warehouse, hours in (
        ("SKU-1042", "Riz Makalioka 25 kg", 8, 20, "Antananarivo", 33),
        ("SKU-3075", "Café moulu 500 g", 3, 12, "Antsirabe", 18),
        ("SKU-5501", "Sucre roux 1 kg", 60, 30, "Fianarantsoa", 7),
    ):
        events.append(("stock.faible", "surveillance du dossier", {
            "code_produit": code, "produit": product, "disponible": available,
            "seuil_minimum": minimum, "entrepot": warehouse,
        }, hours))

    for invoice, order, amount, hours in (
        ("FAC-2026-301", orders[0], 1_850_000, 26),
        ("FAC-2026-302", orders[3], 2_400_000, 13),
        ("FAC-2026-303", orders[8], 1_120_000, 5),
    ):
        events.append(("paiement.recu", "jeu de démonstration", {
            "facture": invoice, "reference": order["reference"], "montant": amount,
            "client": {"nom": conn.execute(
                "SELECT name FROM customers WHERE id=?", (order["customer_id"],)).fetchone()[0]},
        }, hours))

    events.append(("alerte.critique", "jeu de démonstration", {
        "code": "ALT-901", "gravite": "critique", "service": "Paiement",
        "message": "Trois échecs de la passerelle en cinq minutes.",
    }, 9))
    events.append(("alerte.critique", "jeu de démonstration", {
        "code": "ALT-902", "gravite": "avertissement", "service": "Entrepôt",
        "message": "Température supérieure à la consigne.",
    }, 2))

    engine = RuleEngine()
    processed = 0
    for event_type, source, payload, hours_ago in events:
        received = _iso(maintenant - timedelta(hours=max(hours_ago, 0.2)))
        event_id = str(uuid.uuid4())
        order_id = payload.get("commande_id") if event_type.startswith("commande.") else None
        conn.execute(
            """INSERT INTO events(id, type, source, payload, order_id, status, received_at)
               VALUES (?,?,?,?,?, 'pending', ?)""",
            (event_id, event_type, source, json.dumps(payload, ensure_ascii=False), order_id, received),
        )
        conn.commit()
        engine.process_event(event_id, occurred_at=received, db_path=db_path, appliquer_delai=False)
        processed += 1

    conn.execute(
        "UPDATE notifications SET created_at = (SELECT created_at FROM executions WHERE executions.id = notifications.execution_id)"
    )
    return processed


def seed(force: bool = False, db_path: str | None = None, with_journal: bool = False) -> dict:
    init_db(db_path)
    with session(db_path) as conn:
        if not force and str(scalar(conn, "SELECT value FROM settings WHERE key = ?", (DEMO_FLAG,))) == "1":
            return {"seeded": False, "reason": "deja_charge"}

    if force:
        reset_database(db_path)

    now = datetime.now(timezone.utc).replace(microsecond=0)
    with session(db_path) as conn:
        created = _iso(now - timedelta(days=5))
        for name, email, phone, segment, city in CUSTOMERS:
            conn.execute(
                "INSERT INTO customers(name, email, phone, segment, city, created_at) VALUES (?,?,?,?,?,?)",
                (name, email, phone, segment, city, created),
            )

        for reference, customer_id, amount, status, priority, items, channel, hours in ORDERS:
            stamp = _iso(now - timedelta(hours=hours))
            conn.execute(
                """INSERT INTO orders(reference, customer_id, amount, currency, status, priority,
                                       items_count, channel, created_at, updated_at)
                   VALUES (?,?,?,?,?,?,?,?,?,?)""",
                (reference, customer_id, amount, "MGA", status, priority, items, channel, stamp, stamp),
            )

        stamp = _iso(now - timedelta(hours=4))
        for rule in RULES:
            conn.execute(
                """INSERT INTO rules(code, name, summary, description, event_type, condition, actions,
                                     color, delay_ms, popup_title, popup_status, priority,
                                     enabled, version, created_at, updated_at)
                   VALUES (?,?,?,?,?,?,?,?,?,?,?,?,1,1,?,?)""",
                (rule["code"], rule["name"], rule["summary"], rule["description"], rule["event_type"],
                 json.dumps(rule["condition"], ensure_ascii=False),
                 json.dumps(rule["actions"], ensure_ascii=False), rule["color"], rule["delay_ms"],
                 rule["popup_title"], rule["popup_status"], rule["priority"], stamp, stamp),
            )

        orders = [dict(r) for r in conn.execute("SELECT * FROM orders ORDER BY id").fetchall()]
        hours_by_ref = {row[0]: row[7] for row in ORDERS}
        processed = _seed_journal(conn, orders, hours_by_ref, now, db_path) if with_journal else 0
        conn.execute("INSERT OR REPLACE INTO settings(key, value) VALUES (?, '1')", (DEMO_FLAG,))
        counts = {
            "customers": conn.execute("SELECT COUNT(*) FROM customers").fetchone()[0],
            "orders": conn.execute("SELECT COUNT(*) FROM orders").fetchone()[0],
            "rules": conn.execute("SELECT COUNT(*) FROM rules").fetchone()[0],
            "events": conn.execute("SELECT COUNT(*) FROM events").fetchone()[0],
            "executions": conn.execute("SELECT COUNT(*) FROM executions").fetchone()[0],
            "notifications": conn.execute("SELECT COUNT(*) FROM notifications").fetchone()[0],
        }
    return {"seeded": True, "processed": processed, **counts}


if __name__ == "__main__":
    print(seed(force=True, with_journal=True))
