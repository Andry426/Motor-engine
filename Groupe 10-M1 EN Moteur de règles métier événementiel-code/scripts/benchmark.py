"""Mesure de performance du moteur sur une base temporaire.

Usage : python scripts/benchmark.py [nombre_evenements]
"""
from __future__ import annotations

import json
import os
import random
import statistics
import sys
import tempfile
import time
import uuid
from pathlib import Path

TMP = Path(tempfile.mkdtemp(prefix="ere-bench-"))
os.environ["ERE_DATA_DIR"] = str(TMP)
os.environ["ERE_DB_PATH"] = str(TMP / "bench.db")
os.environ["ERE_DROPBOX"] = str(TMP / "dropbox")
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app.db import now_iso, session  # noqa: E402
from app.engine import RuleEngine  # noqa: E402
from app.seed import seed  # noqa: E402

COUNT = int(sys.argv[1]) if len(sys.argv) > 1 else 500
SEGMENTS = ["standard", "prioritaire"]
CHANNELS = ["en ligne", "mobile", "boutique", "partenaire"]


def build_event(index: int) -> tuple[str, dict]:
    segment = random.choice(SEGMENTS)
    return "commande.creee", {
        "commande_id": 10_000 + index,
        "reference": f"CMD-BANC-{index:05d}",
        "montant": random.choice([85_000, 250_000, 480_000, 950_000, 1_450_000, 2_600_000]),
        "devise": "MGA",
        "statut": "creee",
        "nombre_articles": random.randint(1, 8),
        "canal": random.choice(CHANNELS),
        "client": {"id": index, "nom": f"Client {index}", "segment": segment,
                   "courriel": f"client{index}@exemple.mg"},
    }


def main() -> None:
    seed()
    engine = RuleEngine()
    events = []
    with session() as conn:
        for index in range(COUNT):
            event_type, payload = build_event(index)
            event_id = str(uuid.uuid4())
            conn.execute(
                "INSERT INTO events(id, type, source, payload, status, received_at) "
                "VALUES (?,?,?,?,'en_attente',?)",
                (event_id, event_type, "banc d'essai", json.dumps(payload), now_iso()),
            )
            events.append(event_id)

    latencies = []
    matched = 0
    evaluated = 0
    started = time.perf_counter()
    for event_id in events:
        result = engine.process_event(event_id, appliquer_delai=False)
        latencies.append(result["duration_ms"])
        matched += result.get("matched", 0)
        evaluated += result.get("evaluated", 0)
    elapsed = time.perf_counter() - started

    latencies.sort()
    p95 = latencies[max(0, int(len(latencies) * 0.95) - 1)]
    report = {
        "events": COUNT,
        "elapsed_s": round(elapsed, 3),
        "throughput_events_per_s": round(COUNT / elapsed, 1),
        "latency_avg_ms": round(statistics.mean(latencies), 3),
        "latency_median_ms": round(statistics.median(latencies), 3),
        "latency_p95_ms": round(p95, 3),
        "latency_max_ms": round(max(latencies), 3),
        "evaluations": evaluated,
        "triggered": matched,
        "evaluations_per_event": round(evaluated / COUNT, 2),
    }
    print(json.dumps(report, indent=2, ensure_ascii=False))


if __name__ == "__main__":
    main()
