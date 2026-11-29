"""Configuration centrale du moteur de règles (monolithe)."""
from __future__ import annotations

import os
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent
DATA_DIR = Path(os.environ.get("ERE_DATA_DIR", BASE_DIR / "data"))
DB_PATH = Path(os.environ.get("ERE_DB_PATH", DATA_DIR / "engine.db"))
DROPBOX_DIR = Path(os.environ.get("ERE_DROPBOX", BASE_DIR / "dropbox"))
WEB_DIST = Path(os.environ.get("ERE_WEB_DIST", BASE_DIR / "web" / "dist"))
SCHEMA_PATH = BASE_DIR / "sql" / "schema.sql"

HOST = os.environ.get("ERE_HOST", "127.0.0.1")
PORT = int(os.environ.get("ERE_PORT", "8000"))
WORKERS = max(1, int(os.environ.get("ERE_WORKERS", "2")))

# Identité affichée dans l'interface et le journal.
APP_NAME = "Moteur de règles événementiel"
APP_VERSION = "1.0.0"
