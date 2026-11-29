"""Scénarios de démonstration — un scénario par règle, modifiable.

Les valeurs par défaut sont décrites dans `SCENARIOS`. Les modifications faites
dans l'interface sont conservées dans la table `settings`, sous la clé
`scenario.<id>`, sans toucher au code.
"""
from __future__ import annotations

import json
from datetime import datetime, timezone

from .db import now_iso, row, rows, session
from .seed import _order_payload

SCENARIOS = [
    {
        "id": "commande_importante", "libelle": "Commande importante", "regle": "R-01",
        "description": "Crée une commande de 1 850 000 Ar : la règle R-01 prévient le responsable.",
        "params": {"montant": 1_850_000, "articles": 6, "canal": "en ligne", "segment": "standard"},
    },
    {
        "id": "client_prioritaire", "libelle": "Client prioritaire", "regle": "R-02",
        "description": "Crée une commande de 1 250 000 Ar pour un client prioritaire : R-01 et R-02 se déclenchent.",
        "params": {"montant": 1_250_000, "articles": 2, "canal": "mobile", "segment": "prioritaire"},
    },
    {
        "id": "annulation", "libelle": "Annulation", "regle": "R-03",
        "description": "Annule la dernière commande en cours : R-03 prévient le responsable.",
        "params": {"reference": ""},
    },
    {
        "id": "stock_faible", "libelle": "Stock faible", "regle": "R-04",
        "description": "Déclare 3 unités pour un seuil de 12 : R-04 alerte la logistique.",
        "params": {"code_produit": "SKU-7788", "produit": "Vanille Bourbon 250 g",
                   "disponible": 3, "seuil_minimum": 12, "entrepot": "Antananarivo"},
    },
    {
        "id": "paiement_recu", "libelle": "Paiement reçu", "regle": "R-05",
        "description": "Enregistre un paiement de 1 250 000 Ar : R-05 confirme au service financier.",
        "params": {"facture": "FAC-2026-455", "reference": "CMD-2026-112",
                   "montant": 1_250_000, "client_nom": "Andry Raveloson"},
    },
    {
        "id": "alerte_critique", "libelle": "Alerte critique", "regle": "R-06",
        "description": "Déclenche une alerte critique : R-06 prévient l'astreinte par SMS.",
        "params": {"code": "ALT-910", "gravite": "critique", "service": "Paiement",
                   "message": "Passerelle indisponible : douze échecs consécutifs."},
    },
]

PAR_DEFAUT = {scenario["id"]: scenario for scenario in SCENARIOS}


def _cle(scenario_id: str) -> str:
    return f"scenario.{scenario_id}"


def _fusion(defaut: dict, surcharge: dict | None) -> dict:
    return {
        **defaut,
        **{cle: valeur for cle, valeur in (surcharge or {}).items()
           if cle in {"libelle", "description", "params"}},
        "params": {**defaut.get("params", {}), **((surcharge or {}).get("params") or {})},
    }


def lister_scenarios() -> list[dict]:
    with session() as conn:
        surcharges = {
            item["key"][len("scenario."):]: json.loads(item["value"])
            for item in rows(conn, "SELECT key, value FROM settings WHERE key LIKE 'scenario.%'")
        }
    return [_fusion(scenario, surcharges.get(scenario["id"])) for scenario in SCENARIOS]


def charger_scenario(scenario_id: str) -> dict | None:
    defaut = PAR_DEFAUT.get(scenario_id)
    if defaut is None:
        return None
    with session() as conn:
        item = row(conn, "SELECT value FROM settings WHERE key = ?", (_cle(scenario_id),))
    surcharge = json.loads(item["value"]) if item else None
    return _fusion(defaut, surcharge)


def enregistrer_scenario(scenario_id: str, libelle: str, description: str, params: dict) -> dict:
    if scenario_id not in PAR_DEFAUT:
        raise ValueError(f"Scénario inconnu : {scenario_id}")
    valeur = {"libelle": libelle.strip(), "description": description.strip(), "params": params}
    with session() as conn:
        conn.execute(
            "INSERT OR REPLACE INTO settings(key, value) VALUES (?, ?)",
            (_cle(scenario_id), json.dumps(valeur, ensure_ascii=False)),
        )
    return charger_scenario(scenario_id) or _fusion(PAR_DEFAUT[scenario_id], valeur)


def _nombre(valeur, defaut: float) -> float:
    try:
        return float(valeur)
    except (TypeError, ValueError):
        return defaut


def _entier(valeur, defaut: int) -> int:
    try:
        return int(float(valeur))
    except (TypeError, ValueError):
        return defaut


def _next_reference(conn) -> str:
    last = conn.execute("SELECT reference FROM orders ORDER BY id DESC LIMIT 1").fetchone()
    number = 1000
    if last:
        try:
            number = int(last[0].rsplit("-", 1)[1])
        except (IndexError, ValueError):
            number = 1000
    return f"CMD-2026-{number + 1:04d}"


def _creer_commande(conn, montant: float, articles: int, canal: str, segment: str | None = None) -> dict:
    if segment:
        client = conn.execute(
            "SELECT * FROM customers WHERE segment = ? ORDER BY RANDOM() LIMIT 1", (segment,)
        ).fetchone()
    else:
        client = conn.execute("SELECT * FROM customers ORDER BY RANDOM() LIMIT 1").fetchone()
    if client is None:
        client = conn.execute("SELECT * FROM customers ORDER BY id LIMIT 1").fetchone()
    reference = _next_reference(conn)
    stamp = now_iso()
    cursor = conn.execute(
        """INSERT INTO orders(reference, customer_id, amount, currency, status, priority,
                              items_count, channel, created_at, updated_at)
           VALUES (?,?,?,'MGA','creee','normale',?,?,?,?)""",
        (reference, client["id"], montant, articles, canal, stamp, stamp),
    )
    commande = row(conn, "SELECT * FROM orders WHERE id = ?", (cursor.lastrowid,))
    return _order_payload(conn, commande)


def build_scenario(name: str, params: dict | None = None) -> tuple[str, dict]:
    """Retourne (type d'événement, données) avec les paramètres du scénario."""
    scenario = charger_scenario(name)
    if scenario is None:
        raise ValueError(f"Scénario inconnu : {name}")
    p = {**scenario.get("params", {}), **(params or {})}

    if name in ("commande_importante", "client_prioritaire"):
        montant = _nombre(p.get("montant"), 1_850_000 if name == "commande_importante" else 1_250_000)
        articles = _entier(p.get("articles"), 6 if name == "commande_importante" else 2)
        canal = str(p.get("canal") or "en ligne")
        segment = str(p.get("segment") or ("standard" if name == "commande_importante" else "prioritaire"))
        with session() as conn:
            donnees = _creer_commande(conn, montant, articles, canal, segment=segment)
        return "commande.creee", donnees

    if name == "annulation":
        with session() as conn:
            reference = str(p.get("reference") or "").strip()
            if reference:
                commande = conn.execute(
                    "SELECT * FROM orders WHERE reference = ? AND status IN ('creee','confirmee')",
                    (reference,),
                ).fetchone()
            else:
                commande = conn.execute(
                    "SELECT * FROM orders WHERE status IN ('creee','confirmee') ORDER BY id DESC LIMIT 1"
                ).fetchone()
            if commande is None:
                raise ValueError("Aucune commande à annuler. Vérifiez la référence ou l'état des commandes.")
            ancien = commande["status"]
            conn.execute("UPDATE orders SET status='annulee', updated_at=? WHERE id=?",
                         (now_iso(), commande["id"]))
            donnees = _order_payload(conn, dict(commande), ancien_statut=ancien, statut="annulee")
        return "commande.statut.change", donnees

    if name == "stock_faible":
        return "stock.faible", {
            "code_produit": str(p.get("code_produit") or "SKU-7788"),
            "produit": str(p.get("produit") or "Vanille Bourbon 250 g"),
            "disponible": _entier(p.get("disponible"), 3),
            "seuil_minimum": _entier(p.get("seuil_minimum"), 12),
            "entrepot": str(p.get("entrepot") or "Antananarivo"),
        }

    if name == "paiement_recu":
        return "paiement.recu", {
            "facture": str(p.get("facture") or "FAC-2026-455"),
            "reference": str(p.get("reference") or "CMD-2026-112"),
            "montant": _nombre(p.get("montant"), 1_250_000),
            "client": {"nom": str(p.get("client_nom") or "Andry Raveloson")},
        }

    return "alerte.critique", {
        "code": str(p.get("code") or "ALT-910"),
        "gravite": str(p.get("gravite") or "critique"),
        "service": str(p.get("service") or "Paiement"),
        "message": str(p.get("message") or "Passerelle indisponible : douze échecs consécutifs."),
        "detectee_le": datetime.now(timezone.utc).isoformat(),
    }


def scenario_event_row(name: str) -> tuple[str, str]:
    event_type, payload = build_scenario(name)
    return event_type, json.dumps(payload, ensure_ascii=False)
