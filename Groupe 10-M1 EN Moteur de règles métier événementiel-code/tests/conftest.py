"""Fixtures de test : base isolée, application démarrée avec le jeu de démo."""
from __future__ import annotations

import os
import tempfile
from pathlib import Path

_TMP = Path(tempfile.mkdtemp(prefix="ere-tests-"))
os.environ["ERE_DATA_DIR"] = str(_TMP)
os.environ["ERE_DB_PATH"] = str(_TMP / "test.db")
os.environ["ERE_DROPBOX"] = str(_TMP / "dropbox")
os.environ["ERE_WEB_DIST"] = str(_TMP / "no-dist")

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402


@pytest.fixture(scope="session")
def client():
    from app.main import app

    with TestClient(app) as test_client:
        from app.seed import seed
        seed(force=True, with_journal=True)
        yield test_client


@pytest.fixture(scope="session")
def api():
    return "/api"
