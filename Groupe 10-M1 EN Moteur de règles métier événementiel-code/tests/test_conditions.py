"""Tests unitaires des conditions (pattern Strategy)."""
from __future__ import annotations

import pytest

from app.conditions import (ConditionError, evaluate_condition, resolve_path,
                            summarise, validate_condition)

DONNEES = {
    "montant": 1_850_000,
    "statut": "creee",
    "nombre_articles": "3",
    "client": {"segment": "prioritaire", "nom": "Rakoto Andriana"},
    "disponible": 4,
    "seuil_minimum": 15,
    "produit": "Riz",
    "code_produit": "SKU-1042",
}


def test_resolve_paths():
    assert resolve_path(DONNEES, "client.segment") == "prioritaire"
    assert resolve_path(DONNEES, "client.absent") is None
    assert resolve_path(DONNEES, "$.montant") == 1_850_000


@pytest.mark.parametrize(
    "condition,attendu",
    [
        ({"op": "gt", "field": "montant", "value": 1_000_000}, True),
        ({"op": "lt", "field": "montant", "value": 1_000_000}, False),
        ({"op": "eq", "field": "client.segment", "value": "prioritaire"}, True),
        ({"op": "eq", "field": "nombre_articles", "value": 3}, True),
        ({"op": "ne", "field": "statut", "value": "annulee"}, True),
        ({"op": "in", "field": "statut", "value": ["creee", "confirmee"]}, True),
        ({"op": "not_in", "field": "statut", "value": ["annulee"]}, True),
        ({"op": "contains", "field": "produit", "value": "Riz"}, True),
        ({"op": "starts_with", "field": "code_produit", "value": "SKU"}, True),
        ({"op": "exists", "field": "code_produit", "value": True}, True),
        ({"op": "between", "field": "montant", "value": [1_000_000, 2_000_000]}, True),
        ({"op": "gt", "field": "inconnu", "value": 1}, False),
    ],
)
def test_operateurs(condition, attendu):
    resultat, trace = evaluate_condition(condition, DONNEES)
    assert resultat is attendu
    assert trace["result"] is attendu


def test_comparaison_entre_champs():
    resultat, trace = evaluate_condition(
        {"op": "lt", "field": "disponible", "value_field": "seuil_minimum"}, DONNEES
    )
    assert resultat is True
    assert trace["expected"] == 15
    assert trace["expected_field"] == "seuil_minimum"


def test_conditions_composees():
    condition = {
        "op": "and",
        "conditions": [
            {"op": "gt", "field": "montant", "value": 1_000_000},
            {"op": "eq", "field": "client.segment", "value": "prioritaire"},
        ],
    }
    assert evaluate_condition(condition, DONNEES)[0] is True

    condition["conditions"][1] = {"op": "eq", "field": "client.segment", "value": "standard"}
    assert evaluate_condition(condition, DONNEES)[0] is False
    assert evaluate_condition({"op": "not", "condition": condition}, DONNEES)[0] is True

    alternative = {"op": "or", "conditions": [
        {"op": "eq", "field": "statut", "value": "annulee"},
        {"op": "eq", "field": "statut", "value": "creee"},
    ]}
    assert evaluate_condition(alternative, DONNEES)[0] is True


def test_validation_refuse_les_conditions_invalides():
    with pytest.raises(ConditionError):
        validate_condition({"op": "gt", "field": "montant"})
    with pytest.raises(ConditionError):
        validate_condition({"op": "inconnu", "field": "montant", "value": 1})
    with pytest.raises(ConditionError):
        validate_condition({"op": "and", "conditions": []})


def test_resume_lisible():
    resume = summarise({"op": "gt", "field": "montant", "value": 1_000_000})
    assert "montant" in resume
    assert "1000000" in resume
