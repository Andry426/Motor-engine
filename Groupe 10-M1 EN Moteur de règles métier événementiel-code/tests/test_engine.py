"""Tests d'intégration du moteur sur une base isolée."""
from __future__ import annotations

import json
import uuid

from app.db import now_iso, row, rows, session
from app.engine import RuleEngine


def _inserer(type_evenement: str, donnees: dict) -> str:
    identifiant = str(uuid.uuid4())
    with session() as conn:
        conn.execute(
            "INSERT INTO events(id, type, source, payload, status, received_at) "
            "VALUES (?,?,?,?,'en_attente',?)",
            (identifiant, type_evenement, "test", json.dumps(donnees), now_iso()),
        )
    return identifiant


def _commande(montant=1_850_000, segment="prioritaire", articles=3, canal="en ligne"):
    return {
        "commande_id": 99,
        "reference": "CMD-TEST-099",
        "montant": montant,
        "devise": "MGA",
        "statut": "creee",
        "nombre_articles": articles,
        "canal": canal,
        "client": {"id": 99, "nom": "Client test", "courriel": "test@exemple.mg", "segment": segment},
    }


def test_jeu_de_demonstration():
    with session() as conn:
        assert conn.execute("SELECT COUNT(*) FROM rules").fetchone()[0] == 6
        assert conn.execute("SELECT COUNT(*) FROM customers").fetchone()[0] >= 10
        assert conn.execute("SELECT COUNT(*) FROM orders").fetchone()[0] >= 10
        assert conn.execute("SELECT COUNT(*) FROM events").fetchone()[0] >= 20
        assert conn.execute("SELECT COUNT(*) FROM executions").fetchone()[0] >= 30


def test_commande_importante_et_client_prioritaire(client):
    identifiant = _inserer("commande.creee", _commande())
    resultat = RuleEngine().process_event(identifiant, appliquer_delai=False)

    assert resultat["status"] == "traite"
    assert resultat["matched"] == 2
    codes = {execution["rule_code"] for execution in resultat["executions"] if execution["matched"]}
    assert codes == {"R-01", "R-02"}
    popups = [execution["popup"] for execution in resultat["executions"] if execution["popup"]]
    assert len(popups) == 2
    assert popups[0]["couleur"].startswith("#")
    assert popups[0]["delai_ms"] > 0
    assert "1 850 000" in popups[0]["message"]

    with session() as conn:
        evenement = row(conn, "SELECT * FROM events WHERE id = ?", (identifiant,))
        assert evenement["status"] == "traite"
        executions = rows(conn, "SELECT * FROM executions WHERE event_id = ?", (identifiant,))
        assert len(executions) == 2
        assert all(execution["matched"] == 1 for execution in executions)


def test_commande_ordinaire_ne_declenche_rien(client):
    identifiant = _inserer("commande.creee", _commande(montant=120_000, segment="standard"))
    resultat = RuleEngine().process_event(identifiant, appliquer_delai=False)
    assert resultat["matched"] == 0


def test_delai_visible(client):
    import time

    with session() as conn:
        conn.execute("UPDATE rules SET delay_ms = 120 WHERE code = 'R-01'")
    identifiant = _inserer("commande.creee", _commande())
    debut = time.perf_counter()
    RuleEngine().process_event(identifiant, appliquer_delai=True)
    duree = time.perf_counter() - debut
    assert duree >= 0.12
    with session() as conn:
        conn.execute("UPDATE rules SET delay_ms = 900 WHERE code = 'R-01'")


def test_donnees_invalides():
    identifiant = str(uuid.uuid4())
    with session() as conn:
        conn.execute(
            "INSERT INTO events(id, type, source, payload, status, received_at) "
            "VALUES (?,?,?,?,'en_attente',?)",
            (identifiant, "commande.creee", "test", "{invalide", now_iso()),
        )
    resultat = RuleEngine().process_event(identifiant, appliquer_delai=False)
    assert resultat["status"] == "echec"
    with session() as conn:
        assert row(conn, "SELECT status FROM events WHERE id = ?", (identifiant,))["status"] == "echec"
