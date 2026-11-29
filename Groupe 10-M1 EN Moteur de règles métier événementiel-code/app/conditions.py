"""Évaluation des conditions — pattern Strategy.

Une condition est un arbre JSON, sûr (aucun eval) :

    {"op": "gt", "field": "amount", "value": 1000000}
    {"op": "and", "conditions": [
        {"op": "eq", "field": "customer.segment", "value": "VIP"},
        {"op": "gte", "field": "amount", "value": 300000}
    ]}
    {"op": "lt", "field": "available", "value_field": "min_stock"}

Chaque opérateur est une stratégie interchangeable enregistrée dans OPERATORS.
"""
from __future__ import annotations

import operator
import re
from abc import ABC, abstractmethod
from typing import Any

MISSING = object()


# --------------------------------------------------------------------------- #
# Résolution de chemins (« customer.segment », « items.0.sku »)
# --------------------------------------------------------------------------- #
def resolve_path(payload: Any, path: str) -> Any:
    if path in ("", ".", "$"):
        return payload
    if path.startswith("$."):
        path = path[2:]
    current = payload
    for part in path.split("."):
        if isinstance(current, dict) and part in current:
            current = current[part]
        elif isinstance(current, list) and part.lstrip("-").isdigit():
            try:
                current = current[int(part)]
            except IndexError:
                return None
        else:
            return None
    return current


def _coerce(value: Any) -> Any:
    """Rend comparables deux valeurs JSON (nombres sous forme de chaînes, etc.)."""
    if isinstance(value, str):
        stripped = value.strip()
        if re.fullmatch(r"-?\d+", stripped):
            return int(stripped)
        if re.fullmatch(r"-?\d+\.\d+", stripped):
            return float(stripped)
    return value


# --------------------------------------------------------------------------- #
# Stratégies de comparaison
# --------------------------------------------------------------------------- #
class ComparisonStrategy(ABC):
    name: str = ""
    label: str = ""

    @abstractmethod
    def compare(self, actual: Any, expected: Any) -> bool: ...

    def evaluate(self, actual: Any, expected: Any) -> bool:
        if actual is MISSING:
            return False
        try:
            return self.compare(actual, expected)
        except (TypeError, ValueError):
            return False


class EqStrategy(ComparisonStrategy):
    name, label = "eq", "égal à"

    def compare(self, actual, expected):
        return _coerce(actual) == _coerce(expected)


class NeStrategy(ComparisonStrategy):
    name, label = "ne", "différent de"

    def compare(self, actual, expected):
        return _coerce(actual) != _coerce(expected)


class GtStrategy(ComparisonStrategy):
    name, label = "gt", "supérieur à"

    def compare(self, actual, expected):
        return _coerce(actual) > _coerce(expected)


class GteStrategy(ComparisonStrategy):
    name, label = "gte", "supérieur ou égal à"

    def compare(self, actual, expected):
        return _coerce(actual) >= _coerce(expected)


class LtStrategy(ComparisonStrategy):
    name, label = "lt", "inférieur à"

    def compare(self, actual, expected):
        return _coerce(actual) < _coerce(expected)


class LteStrategy(ComparisonStrategy):
    name, label = "lte", "inférieur ou égal à"

    def compare(self, actual, expected):
        return _coerce(actual) <= _coerce(expected)


class InStrategy(ComparisonStrategy):
    name, label = "in", "parmi"

    def compare(self, actual, expected):
        values = expected if isinstance(expected, list) else [expected]
        return any(_coerce(actual) == _coerce(v) for v in values)


class NotInStrategy(ComparisonStrategy):
    name, label = "not_in", "hors de"

    def compare(self, actual, expected):
        values = expected if isinstance(expected, list) else [expected]
        return all(_coerce(actual) != _coerce(v) for v in values)


class ContainsStrategy(ComparisonStrategy):
    name, label = "contains", "contient"

    def compare(self, actual, expected):
        if isinstance(actual, list):
            return any(_coerce(v) == _coerce(expected) for v in actual)
        return str(expected).lower() in str(actual).lower()


class StartsWithStrategy(ComparisonStrategy):
    name, label = "starts_with", "commence par"

    def compare(self, actual, expected):
        return str(actual).lower().startswith(str(expected).lower())


class ExistsStrategy(ComparisonStrategy):
    name, label = "exists", "existe"

    def compare(self, actual, expected):
        wanted = True if expected is None else bool(expected)
        return (actual not in (None, "", [], {})) is wanted


class BetweenStrategy(ComparisonStrategy):
    name, label = "between", "entre"

    def compare(self, actual, expected):
        if not isinstance(expected, (list, tuple)) or len(expected) != 2:
            return False
        return _coerce(expected[0]) <= _coerce(actual) <= _coerce(expected[1])


OPERATORS: dict[str, ComparisonStrategy] = {
    s.name: s
    for s in (
        EqStrategy(), NeStrategy(), GtStrategy(), GteStrategy(), LtStrategy(), LteStrategy(),
        InStrategy(), NotInStrategy(), ContainsStrategy(), StartsWithStrategy(),
        ExistsStrategy(), BetweenStrategy(),
    )
}

COMPOSITES = {"and", "or", "not"}
MAX_DEPTH = 12


class ConditionError(ValueError):
    """Condition invalide (structure ou opérateur inconnu)."""


def validate_condition(node: Any, depth: int = 0) -> None:
    if depth > MAX_DEPTH:
        raise ConditionError("Condition trop profonde (max 12 niveaux).")
    if not isinstance(node, dict):
        raise ConditionError("Une condition doit être un objet JSON.")
    op = node.get("op")
    if op in ("and", "or"):
        children = node.get("conditions")
        if not isinstance(children, list) or not children:
            raise ConditionError(f"L'opérateur « {op} » exige une liste « conditions » non vide.")
        for child in children:
            validate_condition(child, depth + 1)
    elif op == "not":
        child = node.get("condition")
        if not isinstance(child, dict):
            raise ConditionError("L'opérateur « not » exige une condition « condition ».")
        validate_condition(child, depth + 1)
    elif op in OPERATORS:
        if not isinstance(node.get("field"), str) or not node["field"].strip():
            raise ConditionError("Chaque comparaison exige un champ « field ».")
        if "value" not in node and "value_field" not in node:
            raise ConditionError("Chaque comparaison exige « value » ou « value_field ».")
        if "value_field" in node and not isinstance(node["value_field"], str):
            raise ConditionError("« value_field » doit être une chaîne.")
    else:
        raise ConditionError(f"Opérateur inconnu : {op!r}.")


def evaluate_condition(node: dict, payload: dict, depth: int = 0) -> tuple[bool, dict]:
    """Retourne (résultat, trace détaillée) — la trace alimente le journal."""
    if depth > MAX_DEPTH:
        return False, {"op": "error", "message": "profondeur maximale dépassée", "result": False}

    op = node.get("op")
    if op in ("and", "or"):
        children = [evaluate_condition(c, payload, depth + 1) for c in node.get("conditions", [])]
        results = [r for r, _ in children]
        result = all(results) if op == "and" else any(results)
        return result, {"op": op, "result": result, "children": [t for _, t in children]}

    if op == "not":
        inner_result, inner_trace = evaluate_condition(node.get("condition", {}), payload, depth + 1)
        return (not inner_result), {"op": "not", "result": not inner_result, "children": [inner_trace]}

    strategy = OPERATORS.get(op)
    field = node.get("field", "")
    actual = resolve_path(payload, field)
    expected_field = None
    if "value_field" in node:
        expected = resolve_path(payload, node["value_field"])
        expected_field = node["value_field"]
        expected_label = expected
    else:
        expected = node.get("value", None)
        expected_label = expected

    if strategy is None:
        return False, {"op": op, "field": field, "result": False, "error": "opérateur inconnu"}

    result = strategy.evaluate(actual, expected)
    return result, {
        "op": op,
        "field": field,
        "actual": actual,
        "expected": expected_label,
        "expected_field": expected_field,
        "result": result,
    }


def summarise(node: dict, lang: str = "fr") -> str:
    """Résumé lisible d'une condition, pour les listes et les cartes de règles."""
    if not isinstance(node, dict):
        return "—"
    op = node.get("op")
    if op in ("and", "or"):
        glue = " ET " if op == "and" else " OU "
        return glue.join(f"({summarise(c, lang)})" for c in node.get("conditions", []))
    if op == "not":
        return f"NON ({summarise(node.get('condition', {}), lang)})"
    strategy = OPERATORS.get(op)
    label = strategy.label if strategy else op
    if lang == "en":
        label = {
            "eq": "equals", "ne": "not equals", "gt": "greater than", "gte": "greater or equal",
            "lt": "less than", "lte": "less or equal", "in": "in", "not_in": "not in",
            "contains": "contains", "starts_with": "starts with", "exists": "exists",
            "between": "between",
        }.get(op, op)
    field = node.get("field", "?")
    if "value_field" in node:
        expected = f"{{{node['value_field']}}}"
    else:
        value = node.get("value")
        expected = ", ".join(str(v) for v in value) if isinstance(value, list) else str(value)
    return f"{field} {label} {expected}"
