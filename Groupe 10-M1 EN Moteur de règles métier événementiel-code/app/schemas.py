"""Schémas d'entrée/sortie de l'API (Pydantic v2)."""
from __future__ import annotations

from typing import Any

from pydantic import BaseModel, Field, field_validator


class EventIn(BaseModel):
    type: str = Field(min_length=3, max_length=80, pattern=r"^[a-zA-Z0-9_.-]+$")
    payload: dict[str, Any] = Field(default_factory=dict)
    source: str = Field(default="interface", max_length=40)

    @field_validator("payload")
    @classmethod
    def payload_not_too_large(cls, value: dict) -> dict:
        import json
        if len(json.dumps(value, ensure_ascii=False)) > 64_000:
            raise ValueError("Données trop volumineuses (limite 64 Ko).")
        return value


class RuleIn(BaseModel):
    code: str | None = Field(default=None, max_length=20)
    name: str = Field(min_length=2, max_length=120)
    summary: str = Field(min_length=2, max_length=200)
    description: str = Field(default="", max_length=600)
    event_type: str = Field(min_length=1, max_length=80)
    condition: dict[str, Any]
    actions: list[dict[str, Any]]
    color: str = Field(default="#d64545", pattern=r"^#[0-9a-fA-F]{6}$")
    delay_ms: int = Field(default=600, ge=0, le=10_000)
    popup_title: str = Field(default="Alerte", max_length=80)
    popup_status: str = Field(default="Notification envoyée", max_length=80)
    priority: int = Field(default=100, ge=1, le=999)
    enabled: bool = True


class RuleTestIn(BaseModel):
    condition: dict[str, Any]
    actions: list[dict[str, Any]] = Field(default_factory=list)
    payload: dict[str, Any]


class PayloadIn(BaseModel):
    payload: dict[str, Any]


class OrderStatusIn(BaseModel):
    status: str = Field(pattern=r"^(creee|confirmee|expediee|livree|annulee)$")


class SelectionIn(BaseModel):
    ids: list[str] = Field(default_factory=list, max_length=500)


class JournalSelectionIn(BaseModel):
    ids: list[int] = Field(default_factory=list, max_length=500)


class ScenarioUpdateIn(BaseModel):
    libelle: str = Field(min_length=2, max_length=80)
    description: str = Field(default="", max_length=300)
    params: dict[str, Any] = Field(default_factory=dict)


class ScenarioIn(BaseModel):
    scenario: str = Field(pattern=r"^[a-z_]+$")


class WatchdogIn(BaseModel):
    enabled: bool


class ResetIn(BaseModel):
    confirm: str
