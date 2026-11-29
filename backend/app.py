"""FastAPI backend for the Predictive Cache dashboard.

It runs the simulator in ../src without changing it and returns JSON.
Start (from the project root):  uvicorn backend.app:app --reload --port 8000
"""
import sys
from functools import lru_cache
from pathlib import Path
from typing import Optional

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "src"
sys.path.insert(0, str(SRC))

from cache_map import CustomHashMap, fnv1a_hash, normalize_url  # noqa: E402
from ingestion import IngestionEngine  # noqa: E402
from main import (  # noqa: E402
    POLICY_FREQUENCY_RECENCY,
    POLICY_TRANSITION,
    PREDICTION_POLICIES,
    run_simulation,
)
from metrics import get_top_k  # noqa: E402
from predictor import CachePredictor  # noqa: E402
from transition_predictor import TransitionPredictor  # noqa: E402
from workloads import (  # noqa: E402
    generate_looping_traffic,
    generate_random_traffic,
    generate_zipfian_traffic,
    load_clothing_clickstream_urls,
)

app = FastAPI(title="Predictive Cache Simulator API")
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])

WORKLOADS = ("random", "looping", "zipfian", "clothing")
CLOTHING_CSV = ROOT / "data" / "e-shop clothing 2008.csv"


def make_urls(workload: str, size: int, seed: int, limit: Optional[int] = None):
    if workload == "random":
        return generate_random_traffic(length=size, seed=seed)
    if workload == "looping":
        return generate_looping_traffic(length=size)
    if workload == "zipfian":
        return generate_zipfian_traffic(length=size, seed=seed)
    if workload == "clothing":
        return list(load_clothing_clickstream_urls(filepath=CLOTHING_CSV, limit=limit))
    raise HTTPException(400, f"unknown workload {workload!r}")


def check(workload: str, policy: str, size: int):
    if workload not in WORKLOADS:
        raise HTTPException(400, f"workload must be one of {WORKLOADS}")
    if policy not in PREDICTION_POLICIES:
        raise HTTPException(400, f"policy must be one of {PREDICTION_POLICIES}")
    if workload != "clothing" and not 2 <= size <= 500_000:
        raise HTTPException(400, "size must be between 2 and 500000")


@lru_cache(maxsize=64)
def _run(workload: str, size: int, seed: int, policy: str, top_k: int):
    effective_size = 0 if workload == "clothing" else size
    effective_seed = 0 if workload in ("clothing", "looping") else seed
    urls = list(make_urls(workload, effective_size, effective_seed))
    result = run_simulation(urls, workload_name=workload, policy=policy)
    engine = IngestionEngine()
    engine.ingest_stream(urls)
    result["top_k"] = [
        {"rank": i + 1, "url": n.url, "frequency": n.frequency, "last_accessed": n.last_accessed_timestamp}
        for i, n in enumerate(get_top_k(engine.heap, top_k))
    ]
    return result


@app.get("/api/run")
def run(workload: str = "zipfian", size: int = 50_000, seed: int = 42,
        policy: str = POLICY_FREQUENCY_RECENCY, top_k: int = 20):
    check(workload, policy, size)
    top_k = max(1, min(top_k, 100))
    return _run(workload, size, seed, policy, top_k)


@app.get("/api/compare")
def compare(size: int = 50_000, seed: int = 42, policy: str = POLICY_FREQUENCY_RECENCY):
    check("random", policy, size)
    out = []
    for w in WORKLOADS:
        r = _run(w, size, seed, policy, 3)
        out.append({"workload": w, "accuracy": r["accuracy"], "latency_ms": r["latency_ms"],
                    "hits": r["hits"], "misses": r["misses"]})
    return out


@app.get("/api/trace")
def trace(workload: str = "zipfian", size: int = 50_000, seed: int = 42,
          policy: str = POLICY_FREQUENCY_RECENCY, steps: int = 200):
    """Step-by-step view of the first requests: bucket, prediction, hit or miss."""
    check(workload, policy, size)
    steps = max(1, min(steps, 500))
    urls = make_urls(workload, min(size, steps + 1), seed, limit=steps + 1)
    engine = IngestionEngine()
    baseline = CachePredictor(engine.heap)
    transition = TransitionPredictor()
    previous = None
    rows, hits, scored = [], 0, 0
    for raw in urls:
        url = normalize_url(raw)
        if url is None:
            continue
        bucket = fnv1a_hash(url) % engine.hash_map.bucket_count
        if previous is None:
            engine.process_request(url)
            node = engine.hash_map.get(url)
            rows.append({"step": 1, "url": url, "bucket": bucket, "predicted": None, "result": "warm-up",
                         "frequency": node.frequency, "heap_root": engine.heap.heap[0].url,
                         "heap_size": len(engine.heap), "hits": 0, "scored": 0})
            previous = url
            continue
        if policy == POLICY_TRANSITION:
            predicted = transition.predict_next(previous, fallback=baseline.predict_next())
        else:
            predicted = baseline.predict_next()
        hit = predicted == url
        hits += hit
        scored += 1
        engine.process_request(url)
        if policy == POLICY_TRANSITION:
            transition.record_transition(previous, url)
        node = engine.hash_map.get(url)
        rows.append({"step": len(rows) + 1, "url": url, "bucket": bucket, "predicted": predicted,
                     "result": "hit" if hit else "miss", "frequency": node.frequency,
                     "heap_root": engine.heap.heap[0].url, "heap_size": len(engine.heap),
                     "hits": hits, "scored": scored})
        previous = url
    return {"buckets": engine.hash_map.bucket_count, "rows": rows}


@app.get("/api/health")
def health():
    return {"status": "ok"}


DIST = ROOT / "frontend" / "dist"
if DIST.exists():
    app.mount("/", StaticFiles(directory=DIST, html=True), name="web")
