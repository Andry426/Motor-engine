"""Tests de l'API et du bus événementiel (bout en bout)."""
from __future__ import annotations

import json
import time
from pathlib import Path

from app import config


def attendre(client, identifiant: str, statut: str = "traite", delai_max: float = 8.0):
    limite = time.time() + delai_max
    while time.time() < limite:
        reponse = client.get(f"/api/events/{identifiant}")
        if reponse.status_code == 200 and reponse.json()["event"]["status"] == statut:
            return reponse.json()
        time.sleep(0.15)
    raise AssertionError(f"L'événement {identifiant} n'a pas atteint l'état {statut}")


def test_sante_et_metadonnees(client):
    sante = client.get("/api/health").json()
    assert sante["status"] == "ok"
    assert sante["workers_running"] is True

    meta = client.get("/api/meta").json()
    assert "commande.creee" in meta["event_types"]
    assert any(operateur["name"] == "gt" for operateur in meta["operators"])
    assert any(scenario["id"] == "commande_importante" for scenario in meta["scenarios"])


def test_injection_et_traitement_asynchrone(client):
    donnees = {
        "commande_id": 77,
        "reference": "CMD-API-077",
        "montant": 1_500_000,
        "statut": "creee",
        "nombre_articles": 2,
        "canal": "en ligne",
        "client": {"nom": "Client API", "segment": "prioritaire"},
    }
    reponse = client.post("/api/events", json={"type": "commande.creee", "payload": donnees})
    assert reponse.status_code == 202
    detail = attendre(client, reponse.json()["id"])

    codes = {execution["rule_code"] for execution in detail["executions"] if execution["matched"]}
    assert {"R-01", "R-02"} <= codes
    assert len(detail["notifications"]) >= 2
    assert all(execution["trace"]["result"] is not None for execution in detail["executions"])


def test_statistiques_et_journal(client):
    stats = client.get("/api/stats").json()
    assert stats["events_total"] >= 20
    assert len(stats["series"]) == 7
    assert stats["trigger_rate"] > 0
    assert all("color" in regle for regle in stats["top_rules"])

    journal = client.get("/api/journal", params={"limit": 5}).json()
    assert journal["total"] > 0
    ligne = journal["items"][0]
    assert ligne["status"] in {"declenchee", "ignoree", "echec"}
    assert isinstance(ligne["trace"], dict)

    csv = client.get("/api/journal.csv")
    assert csv.status_code == 200
    assert "horodatage;type_evenement" in csv.text


def test_cycle_de_vie_des_regles(client):
    corps = {
        "name": "Règle de test",
        "summary": "Montant supérieur à 100 000 Ar",
        "description": "Créée par les tests.",
        "event_type": "commande.creee",
        "condition": {"op": "gt", "field": "montant", "value": 100_000},
        "actions": [{"type": "consigner", "libelle": "test"}],
        "color": "#2f5bd3",
        "delay_ms": 0,
        "popup_title": "Test",
        "popup_status": "Consigné",
        "priority": 80,
        "enabled": True,
    }
    creation = client.post("/api/rules", json=corps)
    assert creation.status_code == 201, creation.text
    regle = creation.json()
    assert regle["code"].startswith("R-")

    essai = client.post(f"/api/rules/{regle['id']}/test", json={
        "payload": {"montant": 250_000},
    })
    assert essai.status_code == 200
    assert essai.json()["matched"] is True

    basculee = client.patch(f"/api/rules/{regle['id']}/toggle").json()
    assert basculee["enabled"] is False

    invalide = client.post("/api/rules", json={**corps, "condition": {"op": "nope", "field": "x", "value": 1}})
    assert invalide.status_code == 422
    assert client.delete(f"/api/rules/{regle['id']}").status_code == 204


def test_changement_de_statut_de_commande(client):
    commandes = client.get("/api/orders").json()["items"]
    commande = next(element for element in commandes if element["status"] in {"creee", "confirmee"})
    reponse = client.patch(f"/api/orders/{commande['id']}/status", json={"status": "annulee"})
    assert reponse.status_code == 200
    detail = attendre(client, reponse.json()["id"])

    codes = {execution["rule_code"] for execution in detail["executions"] if execution["matched"]}
    assert "R-03" in codes
    commandes = client.get("/api/orders").json()["items"]
    assert next(element for element in commandes if element["id"] == commande["id"])["status"] == "annulee"

    interdite = client.patch(f"/api/orders/{commande['id']}/status", json={"status": "confirmee"})
    assert interdite.status_code == 409
    assert "Transition interdite" in interdite.text


def test_scenario_de_demonstration(client):
    reponse = client.post("/api/demo/scenario", json={"scenario": "commande_importante"})
    assert reponse.status_code == 202
    detail = attendre(client, reponse.json()["id"])
    codes = {execution["rule_code"] for execution in detail["executions"] if execution["matched"]}
    assert "R-01" in codes


def test_surveillance_de_dossier(client):
    actif = client.post("/api/watchdog", json={"enabled": True}).json()
    assert actif["running"] is True

    dossier = Path(config.DROPBOX_DIR)
    dossier.mkdir(parents=True, exist_ok=True)
    fichier = dossier / "test-surveillance.json"
    fichier.write_text(json.dumps({
        "type": "alerte.critique",
        "payload": {"code": "ALT-TEST", "gravite": "critique", "service": "Tests",
                    "message": "Alerte créée par le test de surveillance."},
    }), encoding="utf-8")

    limite = time.time() + 8
    trouvee = None
    while time.time() < limite and not trouvee:
        evenements = client.get("/api/events", params={"event_type": "alerte.critique", "limit": 20}).json()["items"]
        trouvee = next((element for element in evenements if element["source"] == "surveillance"
                        and element["payload"].get("code") == "ALT-TEST"), None)
        time.sleep(0.2)
    client.post("/api/watchdog", json={"enabled": False})
    assert trouvee is not None
