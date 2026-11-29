"""Bus d'événements asynchrone — pattern Observer + file de travail.

- `subscribe(topic, handler)` : les observateurs s'abonnent à un sujet
  (`event.received`, `event.processed`, `rule.changed`, `watchdog.changed`).
- `publish_event()` : persiste l'événement puis le place dans une file bornée ;
  des workers consomment la file et délèguent au moteur de règles.
"""
from __future__ import annotations

import asyncio
import json
import logging
from collections import defaultdict
from typing import Awaitable, Callable

from .engine import RuleEngine

log = logging.getLogger("ere.bus")

Handler = Callable[[str, dict], Awaitable[None]]


class EventBus:
    def __init__(self, maxsize: int = 1000) -> None:
        self._subscribers: dict[str, list[Handler]] = defaultdict(list)
        self._queue: asyncio.Queue[str] = asyncio.Queue(maxsize=maxsize)
        self._workers: list[asyncio.Task] = []
        self._engine: RuleEngine | None = None
        self._stopping = False

    # ---------------------------------------------------------------- #
    def subscribe(self, topic: str, handler: Handler) -> None:
        self._subscribers[topic].append(handler)

    async def emit(self, topic: str, data: dict) -> None:
        for handler in list(self._subscribers.get(topic, [])):
            try:
                await handler(topic, data)
            except Exception:  # un observateur défaillant ne bloque pas le bus
                log.exception("Observateur en échec sur %s", topic)

    # ---------------------------------------------------------------- #
    async def start(self, engine: RuleEngine, workers: int = 2) -> None:
        self._engine = engine
        self._stopping = False
        self._workers = [asyncio.create_task(self._worker(i), name=f"ere-worker-{i}")
                         for i in range(workers)]
        log.info("Bus démarré avec %s worker(s)", workers)

    async def stop(self) -> None:
        self._stopping = True
        for task in self._workers:
            task.cancel()
        await asyncio.gather(*self._workers, return_exceptions=True)
        self._workers.clear()

    async def publish_event(self, event: dict) -> None:
        """Point d'entrée unique : tout événement persistant passe par ici."""
        await self.emit("event.received", event)
        try:
            self._queue.put_nowait(event["id"])
        except asyncio.QueueFull:
            log.error("File saturée, événement %s abandonné", event["id"])
            await self.emit("event.rejected", {"id": event["id"], "reason": "queue_full"})

    # ---------------------------------------------------------------- #
    async def _worker(self, index: int) -> None:
        assert self._engine is not None
        while not self._stopping:
            event_id = await self._queue.get()
            try:
                result = await asyncio.to_thread(self._engine.process_event, event_id)
                await self.emit("event.processed", result)
            except asyncio.CancelledError:
                raise
            except Exception as exc:
                log.exception("Traitement impossible pour %s", event_id)
                await self.emit("event.failed", {"event_id": event_id, "error": str(exc)})
            finally:
                self._queue.task_done()

    @property
    def queued(self) -> int:
        return self._queue.qsize()

    @property
    def running(self) -> bool:
        return any(not t.done() for t in self._workers)


def event_row_to_message(event: dict) -> dict:
    return {
        "id": event["id"],
        "type": event["type"],
        "source": event["source"],
        "status": event["status"],
        "received_at": event["received_at"],
        "payload": json.loads(event["payload"]) if isinstance(event["payload"], str) else event["payload"],
    }
