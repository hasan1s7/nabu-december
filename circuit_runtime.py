"""Bounded access to Nabu's existing JavaScript evidence and learner models.

No model is reimplemented in Python. The worker has no network or database role;
it receives one owner-scoped snapshot and emits JSON. Runtime failures never
turn into a fabricated belief or intervention.
"""
from __future__ import annotations

import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import threading

from fastapi import HTTPException

ROOT = Path(__file__).resolve().parent
WORKER = ROOT / 'tools' / 'circuit_worker.mjs'
MAX_INPUT_BYTES = 2 * 1024 * 1024
MAX_OUTPUT_BYTES = 4 * 1024 * 1024
SLOTS = threading.BoundedSemaphore(2)
TIMEOUT_SECONDS = 8


def canonical(value):
    return json.dumps(value, ensure_ascii=False, sort_keys=True,
                      separators=(',', ':'), allow_nan=False)


def digest(value):
    return hashlib.sha256(canonical(value).encode('utf-8')).hexdigest()


def node_binary():
    return shutil.which(os.environ.get('NABU_NODE_BIN', 'node'))


def capability():
    available = bool(node_binary() and WORKER.is_file())
    return {
        'available': available,
        'schemaVersion': 1,
        'policy': 'bounded-assistance-and-capability-aware-practice',
        'automaticDelivery': False,
        'requires': 'Node.js 22 or newer and the bundled circuit worker',
        'reason': None if available else 'The shared decision runtime is unavailable.',
    }


def implementation_hash():
    # Pin all maintained modules reachable from the worker, including content.
    paths = sorted((ROOT / 'public').glob('nabu-*.js'))
    paths += [WORKER, ROOT / 'circuit_runtime.py', ROOT / 'circuit_backend.py', ROOT / 'circuit_media.py', ROOT / 'research_backend.py']
    h = hashlib.sha256()
    for path in paths:
        h.update(str(path.relative_to(ROOT)).encode('utf-8'))
        h.update(b'\0')
        h.update(path.read_bytes())
    return h.hexdigest()


def run_worker(payload):
    binary = node_binary()
    if not binary or not WORKER.is_file():
        raise HTTPException(503, 'The shared decision runtime is unavailable. Existing reading and saves remain available.')
    encoded = canonical(payload).encode('utf-8')
    if len(encoded) > MAX_INPUT_BYTES:
        raise HTTPException(413, 'This evidence snapshot exceeds the decision work bound. No history was trimmed.')
    if not SLOTS.acquire(blocking=False):
        raise HTTPException(503, 'The decision service is busy. Try again shortly.', headers={'Retry-After': '2'})
    try:
        result = subprocess.run(
            [binary, '--max-old-space-size=128', str(WORKER)],
            input=encoded, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
            cwd=ROOT, timeout=TIMEOUT_SECONDS, check=False,
            env={'PATH': os.environ.get('PATH', ''), 'LANG': 'C.UTF-8', 'TZ': 'UTC'},
        )
    except (subprocess.TimeoutExpired, OSError):
        raise HTTPException(503, 'The decision could not be evaluated within its work bound. Nothing was delivered.') from None
    finally:
        SLOTS.release()
    if result.returncode != 0 or len(result.stdout) > MAX_OUTPUT_BYTES:
        raise HTTPException(503, 'The shared evaluator could not process this snapshot. Nothing was delivered.')
    try:
        output = json.loads(result.stdout)
    except (ValueError, UnicodeDecodeError):
        raise HTTPException(503, 'The shared evaluator returned an invalid result. Nothing was delivered.') from None
    if not isinstance(output, dict) or output.get('error'):
        raise HTTPException(503, 'The shared evaluator rejected this snapshot. Nothing was delivered.')
    return output
