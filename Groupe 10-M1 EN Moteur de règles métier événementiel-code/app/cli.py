"""CLI d'administration : injection d'événements, journal, règles, seed."""
from __future__ import annotations

import argparse
import json
import sys

import httpx

from . import config
from .db import init_db, rows, session
from .seed import seed


def api_url(path: str) -> str:
    return f"http://{config.HOST}:{config.PORT}{path}"


def cmd_emit(args) -> int:
    payload = json.loads(args.payload) if args.payload else {}
    response = httpx.post(api_url("/api/events"), json={
        "type": args.type, "payload": payload, "source": "ligne de commande",
    }, timeout=10)
    print(response.status_code, response.text)
    return 0 if response.status_code < 400 else 1


def cmd_scenario(args) -> int:
    response = httpx.post(api_url("/api/demo/scenario"), json={"scenario": args.name}, timeout=10)
    print(response.status_code, response.text)
    return 0 if response.status_code < 400 else 1


def cmd_health(args) -> int:
    response = httpx.get(api_url("/api/health"), timeout=10)
    print(json.dumps(response.json(), indent=2, ensure_ascii=False))
    return 0 if response.status_code == 200 else 1


def cmd_journal(args) -> int:
    init_db()
    with session() as conn:
        items = rows(
            conn,
            """SELECT x.created_at, e.type, x.rule_code, x.rule_name, x.matched, x.status, x.duration_ms
               FROM executions x JOIN events e ON e.id = x.event_id
               ORDER BY x.created_at DESC, x.id DESC LIMIT ?""",
            (args.limit,),
        )
    for item in items:
        flag = "✔" if item["matched"] else "·"
        print(f"{flag} {item['created_at']}  {item['type']:<22} {item['rule_code']:<6} "
              f"{item['rule_name'][:46]:<46} {item['status']:<8} {item['duration_ms']:.2f} ms")
    print(f"\n{len(items)} ligne(s) — journal complet : {config.DB_PATH}")
    return 0


def cmd_rules(args) -> int:
    init_db()
    with session() as conn:
        items = rows(conn, "SELECT code, name, event_type, priority, enabled, version FROM rules ORDER BY priority")
    for rule in items:
        state = "actif" if rule["enabled"] else "inactif"
        print(f"{rule['code']:<6} P{rule['priority']:<3} v{rule['version']} {state:<8} "
              f"{rule['event_type']:<22} {rule['name']}")
    return 0


def cmd_seed(args) -> int:
    result = seed(force=args.force, with_journal=not args.sans_journal)
    print(json.dumps(result, indent=2, ensure_ascii=False))
    return 0


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="python -m app.cli",
        description="Administration du moteur de règles événementiel.",
    )
    sub = parser.add_subparsers(dest="command", required=True)

    emit = sub.add_parser("emit", help="Injecter un événement via l'API")
    emit.add_argument("type", help="Type d'événement, par exemple commande.creee")
    emit.add_argument("--payload", "-p", default="{}", help="Payload JSON")
    emit.set_defaults(func=cmd_emit)

    scenario = sub.add_parser("scenario", help="Exécuter un scénario de démonstration")
    scenario.add_argument("name", help="commande_importante, client_prioritaire, annulation, stock_faible, paiement_recu, alerte_critique")
    scenario.set_defaults(func=cmd_scenario)

    health = sub.add_parser("health", help="État du service")
    health.set_defaults(func=cmd_health)

    journal = sub.add_parser("journal", help="Afficher le journal d'exécution")
    journal.add_argument("-n", "--limit", type=int, default=20)
    journal.set_defaults(func=cmd_journal)

    rules = sub.add_parser("rules", help="Lister les règles")
    rules.set_defaults(func=cmd_rules)

    seed_cmd = sub.add_parser("seed", help="Charger le jeu de démonstration")
    seed_cmd.add_argument("--force", action="store_true", help="Réinitialiser la base puis recharger")
    seed_cmd.add_argument("--sans-journal", action="store_true",
                          help="Charger uniquement les clients, commandes et règles, sans historique")
    seed_cmd.set_defaults(func=cmd_seed)
    return parser


def main() -> int:
    parser = build_parser()
    args = parser.parse_args()
    try:
        return args.func(args)
    except httpx.ConnectError:
        print("Serveur injoignable. Lancez d'abord : python -m app", file=sys.stderr)
        return 2


if __name__ == "__main__":
    raise SystemExit(main())
