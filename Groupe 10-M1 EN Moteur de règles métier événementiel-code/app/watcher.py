"""Surveillance d'un dossier (watchdog) : chaque fichier JSON déposé devient
un événement applicatif. Permet de démontrer l'écoute d'une source externe
sans dépendre d'un broker MQTT.
"""
from __future__ import annotations

import json
import logging
import threading
from pathlib import Path
from typing import Callable

from watchdog.observers import Observer
from watchdog.events import FileSystemEventHandler

from . import config

log = logging.getLogger("ere.watchdog")


class _JsonHandler(FileSystemEventHandler):
    def __init__(self, callback: Callable[[Path], dict | None], inbox: Path) -> None:
        self.callback = callback
        self.inbox = inbox
        self.ignore = inbox / "processed"

    def _handle(self, path: Path) -> None:
        if path.suffix.lower() != ".json" or self.ignore in path.parents:
            return
        self.callback(path)

    def on_created(self, event):  # noqa: N802 (API watchdog)
        if not event.is_directory:
            self._handle(Path(event.src_path))

    def on_moved(self, event):  # noqa: N802
        # Les éditeurs écrivent souvent dans un fichier temporaire puis renomment.
        if not event.is_directory:
            self._handle(Path(event.dest_path))


class DropboxWatcher:
    def __init__(self) -> None:
        self._observer: Observer | None = None
        self._lock = threading.Lock()
        self.processed = 0
        self.last_file: str | None = None
        self.last_error: str | None = None

    @property
    def running(self) -> bool:
        return self._observer is not None and self._observer.is_alive()

    def status(self) -> dict:
        return {
            "running": self.running,
            "path": str(config.DROPBOX_DIR),
            "processed": self.processed,
            "last_file": self.last_file,
            "last_error": self.last_error,
        }

    def start(self, callback: Callable[[Path], dict | None]) -> dict:
        with self._lock:
            if self.running:
                return self.status()
            inbox = config.DROPBOX_DIR
            (inbox / "processed").mkdir(parents=True, exist_ok=True)
            done = inbox / "processed"

            def handle(path: Path) -> None:
                try:
                    raw = json.loads(path.read_text(encoding="utf-8"))
                    if not isinstance(raw, dict) or "type" not in raw:
                        raise ValueError("Le fichier doit contenir {'type': ..., 'payload': {...}}")
                    callback(path)
                    done.mkdir(parents=True, exist_ok=True)
                    path.replace(done / f"{path.stem}.{path.stat().st_mtime_ns}{path.suffix}")
                    self.processed += 1
                    self.last_file = path.name
                    self.last_error = None
                except Exception as exc:
                    self.last_error = f"{path.name} : {exc}"
                    log.warning("Fichier ignoré : %s", self.last_error)

            self._observer = Observer()
            self._observer.schedule(_JsonHandler(handle, inbox), str(inbox), recursive=False)
            self._observer.start()
            # Traite les fichiers déjà présents (reprise après redémarrage).
            for pending in sorted(inbox.glob("*.json")):
                handle(pending)
            log.info("Watchdog actif sur %s", inbox)
            return self.status()

    def stop(self) -> dict:
        with self._lock:
            if self._observer is not None:
                self._observer.stop()
                self._observer.join(timeout=2)
                self._observer = None
            return self.status()
