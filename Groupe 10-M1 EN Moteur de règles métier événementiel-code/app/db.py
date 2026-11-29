"""Accès SQLite (une connexion courte par opération, WAL activé)."""
from __future__ import annotations

import sqlite3
from contextlib import contextmanager
from datetime import datetime, timezone
from typing import Any, Iterator

from . import config


def now_iso() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def connect(path: str | None = None) -> sqlite3.Connection:
    conn = sqlite3.connect(path or str(config.DB_PATH), timeout=15)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    conn.execute("PRAGMA journal_mode = WAL")
    conn.execute("PRAGMA busy_timeout = 5000")
    return conn


@contextmanager
def session(path: str | None = None) -> Iterator[sqlite3.Connection]:
    conn = connect(path)
    try:
        yield conn
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def init_db(path: str | None = None) -> None:
    config.DATA_DIR.mkdir(parents=True, exist_ok=True)
    with session(path) as conn:
        conn.executescript(config.SCHEMA_PATH.read_text(encoding="utf-8"))
        colonnes = {ligne[1] for ligne in conn.execute("PRAGMA table_info(events)").fetchall()}
        if "order_id" not in colonnes:
            conn.execute(
                "ALTER TABLE events ADD COLUMN order_id INTEGER REFERENCES orders(id) ON DELETE SET NULL"
            )
        conn.execute("CREATE INDEX IF NOT EXISTS idx_events_order ON events(order_id)")


def rows(conn: sqlite3.Connection, sql: str, params: tuple | dict = ()) -> list[dict[str, Any]]:
    return [dict(r) for r in conn.execute(sql, params).fetchall()]


def row(conn: sqlite3.Connection, sql: str, params: tuple | dict = ()) -> dict[str, Any] | None:
    r = conn.execute(sql, params).fetchone()
    return dict(r) if r else None


def scalar(conn: sqlite3.Connection, sql: str, params: tuple | dict = ()) -> Any:
    r = conn.execute(sql, params).fetchone()
    return r[0] if r else None
