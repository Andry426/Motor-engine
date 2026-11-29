"""Actions exécutées par les règles — pattern Strategy.

Chaque action est une stratégie enregistrée dans ACTIONS : le moteur ne connaît
que l'interface `executer()`, ce qui permet d'ajouter un canal sans le modifier.
"""
from __future__ import annotations

import json
import re
import sqlite3
from abc import ABC, abstractmethod
from typing import Any

from .conditions import resolve_path
from .db import now_iso

TEMPLATE_RE = re.compile(r"\{([A-Za-z0-9_.]+)(?::([^{}]+))?\}")


def render_template(template: str, payload: dict) -> str:
    """Remplace {chemin} et {chemin:format} par les valeurs du payload."""

    def replace(match: re.Match) -> str:
        path, spec = match.group(1), match.group(2)
        value = resolve_path(payload, path)
        if value is None:
            return "—"
        if spec:
            try:
                texte = format(value, spec)
                if "," in spec:
                    texte = texte.replace(",", " ")
                return texte
            except (ValueError, TypeError):
                pass
        if isinstance(value, (dict, list)):
            return json.dumps(value, ensure_ascii=False)
        return str(value)

    return TEMPLATE_RE.sub(replace, template or "")


class ActionExecutor(ABC):
    type: str = ""
    label: str = ""

    @abstractmethod
    def executer(self, config: dict, payload: dict, conn: sqlite3.Connection,
                 execution_id: int) -> dict: ...


class NotifierAction(ActionExecutor):
    type = "notifier"
    label = "Notification"

    def executer(self, config, payload, conn, execution_id):
        canal = (config.get("canal") or "tableau").lower()
        destinataire = render_template(config.get("destinataire") or "responsable", payload)
        sujet = render_template(config.get("sujet") or "Alerte métier", payload)
        message = render_template(config.get("message") or "Événement détecté.", payload)

        detail: dict[str, Any] = {"canal": canal, "destinataire": destinataire}
        if canal == "console":
            print(f"[NOTIFICATION:{destinataire}] {sujet} — {message}")
        elif canal == "courriel":
            detail["transport"] = "courriel simulé"
        elif canal == "sms":
            detail["transport"] = "sms simulé"

        conn.execute(
            """INSERT INTO notifications(execution_id, channel, recipient, subject, message, status, detail, created_at)
               VALUES (?,?,?,?,?,?,?,?)""",
            (execution_id, canal, destinataire, sujet, message, "envoyee",
             json.dumps(detail, ensure_ascii=False), now_iso()),
        )
        return {"type": self.type, "status": "envoyee", "detail": f"{canal} → {destinataire}"}


class PrioriserAction(ActionExecutor):
    type = "prioriser"
    label = "Prioriser la commande"

    def executer(self, config, payload, conn, execution_id):
        priorite = config.get("priorite") or "haute"
        commande_id = payload.get("commande_id")
        reference = payload.get("reference")
        if commande_id is None and reference:
            found = conn.execute("SELECT id FROM orders WHERE reference = ?", (reference,)).fetchone()
            commande_id = found[0] if found else None
        if commande_id is None:
            return {"type": self.type, "status": "echec", "detail": "Aucune commande dans les données."}
        cur = conn.execute(
            "UPDATE orders SET priority = ?, updated_at = ? WHERE id = ?",
            (priorite, now_iso(), commande_id),
        )
        if cur.rowcount == 0:
            return {"type": self.type, "status": "echec", "detail": f"Commande {commande_id} introuvable."}
        return {"type": self.type, "status": "envoyee", "detail": f"Commande {commande_id} → priorité {priorite}"}


class ConsignerAction(ActionExecutor):
    type = "consigner"
    label = "Consigner dans le journal"

    def executer(self, config, payload, conn, execution_id):
        return {"type": self.type, "status": "envoyee",
                "detail": config.get("libelle") or "Événement consigné."}


ACTIONS: dict[str, ActionExecutor] = {
    a.type: a for a in (NotifierAction(), PrioriserAction(), ConsignerAction())
}


def validate_actions(actions: Any) -> None:
    if not isinstance(actions, list) or not actions:
        raise ValueError("Une règle doit déclarer au moins une action.")
    for action in actions:
        if not isinstance(action, dict) or "type" not in action:
            raise ValueError("Chaque action doit être un objet avec un « type ».")
        if action["type"] not in ACTIONS:
            raise ValueError(f"Type d'action inconnu : {action['type']!r}.")
