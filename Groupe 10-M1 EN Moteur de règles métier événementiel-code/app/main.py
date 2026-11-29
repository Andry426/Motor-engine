"""Point d'entrée du monolithe : API + interface React compilée + worker.

Lancement :  python -m app          (ou  uvicorn app.main:app --reload)
"""
from __future__ import annotations

import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles

from . import config, db, seed
from .api import router, start_watcher, ws_manager
from .bus import EventBus
from .engine import RuleEngine
from .watcher import DropboxWatcher

logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s %(levelname)s %(name)s %(message)s',
)

bus = EventBus()
engine = RuleEngine()
watcher = DropboxWatcher()


@asynccontextmanager
async def lifespan(app: FastAPI):
    import asyncio

    db.init_db()
    seed.seed()  # idempotent : ne remplit la base que si elle est vide

    app.state.loop = asyncio.get_running_loop()
    app.state.bus = bus
    app.state.engine = engine
    app.state.watchdog = watcher

    for topic in ("event.received", "event.processed", "event.failed",
                  "event.rejected", "rule.changed", "watchdog.changed", "demo.reset"):
        bus.subscribe(topic, ws_manager.forward)

    await bus.start(engine, config.WORKERS)

    with db.session() as conn:
        enabled = db.scalar(conn, "SELECT value FROM settings WHERE key='watchdog_enabled'")
    if str(enabled) == "1":
        start_watcher(app.state)

    logging.getLogger("ere").info("Monolithe prêt — %s", config.DB_PATH)
    try:
        yield
    finally:
        watcher.stop()
        await bus.stop()


app = FastAPI(
    title=config.APP_NAME,
    version=config.APP_VERSION,
    description="Micro-service monolithique : bus d'événements, moteur de règles, journal d'exécution.",
    docs_url="/api/docs",
    openapi_url="/api/openapi.json",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"],
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(router)

# --------------------------------------------------------------------------- #
# Interface React (build Vite) servie par le même processus
# --------------------------------------------------------------------------- #
if (config.WEB_DIST / "assets").is_dir():
    app.mount("/assets", StaticFiles(directory=config.WEB_DIST / "assets"), name="assets")


@app.get("/{full_path:path}", include_in_schema=False)
async def spa(full_path: str):
    if full_path.startswith("api"):
        return JSONResponse({"detail": "Not Found"}, status_code=404)
    candidate = (config.WEB_DIST / full_path).resolve()
    if full_path and candidate.is_file() and config.WEB_DIST.resolve() in candidate.parents:
        return FileResponse(candidate)
    index = config.WEB_DIST / "index.html"
    if index.is_file():
        return FileResponse(index)
    return JSONResponse({
        "message": "Interface non compilée. Exécutez « npm install && npm run build » dans web/.",
        "api_docs": "/api/docs",
    })
