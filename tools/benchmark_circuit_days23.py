#!/usr/bin/env python3
"""Small reproducible authenticated Circuit endpoint latency measurement.

Run from the repository:
  .venv/bin/python tools/benchmark_circuit_days23.py

Uses the actual ASGI app, SQLite, validation, and Node evaluator. TestClient
does not open a socket. Two disposable accounts/databases contain zero or a
modest deterministic history of valid SYNTHETIC authored-task attempts. This
is neither a load test nor a browser/network/production latency estimate.
The report includes every measured duration, not just favorable percentiles.
"""
from __future__ import annotations

import argparse
from contextlib import contextmanager
from datetime import datetime, timezone
import importlib.metadata
import json
import math
import os
from pathlib import Path
import platform
import sqlite3
import statistics
import subprocess
import sys
import tempfile
import time
import uuid

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from fastapi.testclient import TestClient
import circuit_backend
from circuit_runtime import (MAX_INPUT_BYTES, MAX_OUTPUT_BYTES, TIMEOUT_SECONDS,
                             canonical, digest, implementation_hash, node_binary)
from content_progress import MAX_EVENTS
from server import create_app


FIXTURE_SCRIPT = r"""
import {createSupportFixture} from './tools/support_cycle_fixtures.mjs';
import {circuitCatalogue} from './public/nabu-circuit-core.js';
import {supportTask} from './public/nabu-support-tasks.js';
let raw=''; for await (const chunk of process.stdin) raw += chunk;
const input=JSON.parse(raw), catalogue=circuitCatalogue(), day=86400000;
const tasks=catalogue.scenes.map(scene => {
  const ref=scene.reviewedTasks.find(task=>task.direction==='reading');
  if (!ref) throw Error('Every registered scene must have an authored reading task.');
  return supportTask(ref.taskRef.id);
});
if (new Set(tasks.map(t=>t.language)).size !== catalogue.languages.length)
  throw Error('The history generator must cover the current language registry.');
const f=createSupportFixture({actor:{userId:input.actor,tenantId:null},
  at:input.referenceAt-(input.attempts+5)*day});
let assisted=0, correct=0;
for(let i=0;i<input.attempts;i++) {
  f.now+=day;
  const task=tasks[i%tasks.length], c=f.begin(task.id);
  if(i%3===0) {
    const help=task.supports.find(s=>s.id==='translation') ?? task.supports[0];
    if (!help) throw Error('Synthetic assisted attempt requires an authored support.');
    f.open(c,help.id); assisted++;
  }
  const success=i%4!==0;
  f.respond(c,{choice:success?task.correctChoice:(task.correctChoice+1)%task.options.length});
  correct+=Number(success);
}
const source=catalogue.scenes.find(scene=>scene.contentId==='moment:camille');
if (!source) throw Error('The explicitly measured source is unavailable.');
console.log(JSON.stringify({events:f.events,source,
  pattern:'round-robin authored reading tasks; every third attempt assisted; every fourth incorrect; one day apart',
  attempts:input.attempts,assistedAttempts:assisted,correctResponses:correct,
  registryLanguages:catalogue.languages.map(x=>x.code),
  taskIds:[...new Set(f.events.filter(e=>e.cycle.observation==='response').map(e=>e.cycle.taskRef.id))]}));
"""


@contextmanager
def isolated_settings():
    # No provider credential or background backup may leak into this local run.
    overrides = {'NABU_BACKUP_ENABLED': 'false', 'DEEPL_API_KEY': '',
                 'ELEVENLABS_API_KEY': '', 'ELEVENLABS_VOICES_JSON': '{}'}
    previous = {key: os.environ.get(key) for key in overrides}
    os.environ.update(overrides)
    try:
        yield
    finally:
        for key, value in previous.items():
            if value is None:
                os.environ.pop(key, None)
            else:
                os.environ[key] = value


def successful(response):
    if not 200 <= response.status_code < 300:
        # Never print auth responses, cookies, tokens or fixture bodies.
        raise RuntimeError(f'{response.request.url.path}: HTTP {response.status_code}')
    return response.json()


def timed_post(client, path, body):
    start = time.perf_counter_ns()
    response = client.post(path, json=body)
    duration = (time.perf_counter_ns() - start) / 1_000_000
    value = successful(response)
    if value.get('schemaVersion') != 1:
        raise RuntimeError(f'{path}: unexpected result contract')
    return duration, value, len(response.content)


def percentile(values, quantile):
    ordered = sorted(values)
    position = (len(ordered) - 1) * quantile
    low, high = math.floor(position), math.ceil(position)
    return ordered[low] + (ordered[high] - ordered[low]) * (position - low)


def summarize(values):
    return {'n': len(values), 'minMs': min(values), 'meanMs': statistics.mean(values),
            'p50Ms': percentile(values, .50), 'p90Ms': percentile(values, .90),
            'p95Ms': percentile(values, .95), 'maxMs': max(values), 'samplesMs': values}


def fixture(actor, attempts, reference_at):
    result = subprocess.run([node_binary(), '--input-type=module', '-e', FIXTURE_SCRIPT],
                            cwd=ROOT, input=json.dumps({'actor': actor, 'attempts': attempts,
                                                       'referenceAt': reference_at}),
                            text=True, capture_output=True, timeout=60, check=True)
    value = json.loads(result.stdout)
    if len(value['events']) > MAX_EVENTS:
        raise ValueError('Requested fixture exceeds the existing event bound; no history is truncated.')
    return value


def check_history(client, db_path, actor, expected):
    actual = successful(client.get('/api/content-progress'))['events']
    expected_by_id = {event['id']: event for event in expected}
    actual_by_id = {event['id']: event for event in actual}
    if len(actual) != len(actual_by_id) or actual_by_id != expected_by_id:
        raise RuntimeError('History differs from the complete ingested fixture; measurement invalid.')
    with sqlite3.connect(db_path) as conn:
        database_count = conn.execute('SELECT COUNT(*) FROM content_events WHERE user_id=?', (actor,)).fetchone()[0]
    if database_count != len(expected):
        raise RuntimeError('SQLite count differs from the complete fixture; measurement invalid.')
    return {'expectedEventCount': len(expected), 'readBackEventCount': len(actual),
            'sqliteEventCount': database_count, 'allPayloadsAndIdsMatch': True}


def check_manifest(client, body, events, source_hash):
    # The read-only snapshot does not persist a receipt. The shadow preparation
    # uses the same evaluate/snapshot_inputs functions and exposes their exact
    # event manifest. Audit outside the timed region, never deliver it.
    value = successful(client.post('/api/circuit/prepare', json={
        **body, 'requestId': str(uuid.uuid4()), 'mode': 'shadow'}))
    receipt = value['decision']
    expected = {event['id']: digest(event) for event in events}
    manifest = receipt['inputManifest']
    actual = {entry['eventId']: entry['payloadHash'] for entry in manifest}
    if len(manifest) != len(actual) or actual != expected:
        raise RuntimeError('Decision input manifest omitted or changed history; measurement invalid.')
    if receipt['implementationHash'] != source_hash:
        raise RuntimeError('Implementation changed during the run; discard and rerun after source freeze.')
    return {'eventCount': len(manifest), 'allIdsAndPayloadHashesMatch': True,
            'performedAfterTimedSamples': True, 'shadowOnly': True,
            'scope': 'same evaluator input path; measured snapshot responses do not expose individual manifests'}


def measure_case(label, attempts, samples, reference_at, source_hash):
    started = time.perf_counter_ns()
    with tempfile.TemporaryDirectory(prefix='nabu-latency-synthetic-') as directory:
        db_path = Path(directory) / 'synthetic.sqlite3'
        app = create_app(db_path, 'http://testserver', invite='', translation_key='')
        with TestClient(app, headers={'Origin': 'http://testserver'}) as client:
            account = successful(client.post('/api/register', json={
                'handle': 'synthetic_latency_' + label,
                'password': str(uuid.uuid4()) + '-synthetic-only'}))
            actor = account['user']['id']
            client.headers.update({'X-CSRF-Token': account['csrf'], 'X-Nabu-Account': actor})
            generated = fixture(actor, attempts, reference_at)
            events = generated.pop('events')
            source = generated.pop('source')
            if events and max(event['at'] for event in events) >= reference_at:
                raise RuntimeError('Synthetic observations must precede endpoint measurements.')
            for offset in range(0, len(events), 50):
                batch = events[offset:offset + 50]
                accepted = successful(client.post('/api/content-progress', json={'events': batch}))['accepted']
                if accepted != [event['id'] for event in batch]:
                    raise RuntimeError('The server did not accept the exact full batch.')
            before = check_history(client, db_path, actor, events)
            setup_ms = (time.perf_counter_ns() - started) / 1_000_000
            body = {'language': source['language'], 'contentId': source['contentId'],
                    'sessionId': 'synthetic-latency-session', 'context': {
                        'requested': True, 'goalMode': 'practice',
                        'clientCapabilities': {'schemaVersion': 1, 'renderers': ['text'],
                                               'responseModes': ['choice', 'text'], 'playableAssets': []}}}
            routes = {'snapshot': '/api/circuit/snapshot', 'sourceAnalysis': '/api/circuit/sources/analysis'}
            endpoints = {}
            for name, route in routes.items():
                # Explicitly cold only for this one Python catalogue cache.
                # Imports, auth, fixture validation, OS caches remain warm.
                circuit_backend.catalogue.cache_clear()
                duration, value, size = timed_post(client, route, body)
                endpoints[name] = {'path': route, 'catalogueCacheCold': {'n': 1, 'milliseconds': duration},
                                   'repeatedMs': [], 'responseBytes': [size]}
                if name == 'sourceAnalysis':
                    source_counts = value['analysis']['counts']
                    if not value['analysis']['textCoverage']['completeNonWhitespaceText']:
                        raise RuntimeError('Measured source analysis did not cover the entire source.')
            # Sequential; alternate which endpoint goes first to make ordering
            # explicit rather than silently batching only the faster endpoint.
            for iteration in range(samples):
                order = list(routes) if iteration % 2 == 0 else list(reversed(routes))
                for name in order:
                    duration, _, size = timed_post(client, routes[name], body)
                    endpoints[name]['repeatedMs'].append(duration)
                    endpoints[name]['responseBytes'].append(size)
            after = check_history(client, db_path, actor, events)
            audit = check_manifest(client, body, events, source_hash)
            if implementation_hash() != source_hash:
                raise RuntimeError('Implementation changed during measurement; rerun after source freeze.')
            for item in endpoints.values():
                item['repeated'] = summarize(item.pop('repeatedMs'))
                sizes = item.pop('responseBytes')
                item['responseBytes'] = {'min': min(sizes), 'max': max(sizes)}
            return {'label': label, 'setupMsExcluded': setup_ms, 'history': generated,
                    'historyBytesCanonicalJson': len(canonical(events).encode('utf-8')),
                    'source': {'contentId': source['contentId'], 'language': source['language'],
                               'version': source['version'], 'counts': source_counts},
                    'historyIntegrity': {'before': before, 'after': after, 'decisionManifest': audit},
                    'endpoints': endpoints}


def machine_metadata():
    packages = {}
    for name in ('fastapi', 'starlette', 'httpx', 'pydantic'):
        packages[name] = importlib.metadata.version(name)
    limits = {}
    for name in ('cpu.max', 'memory.max'):
        path = Path('/sys/fs/cgroup') / name
        if path.is_file():
            limits[name] = path.read_text().strip()
    return {'platform': platform.platform(), 'machine': platform.machine(),
            'python': platform.python_version(), 'sqlite': sqlite3.sqlite_version,
            'node': subprocess.check_output([node_binary(), '--version'], text=True).strip(),
            'packages': packages, 'logicalCpuCount': os.cpu_count(),
            'affinityCpuCount': len(os.sched_getaffinity(0)) if hasattr(os, 'sched_getaffinity') else None,
            'cgroupLimits': limits,
            'loadAverageBefore': list(os.getloadavg()) if hasattr(os, 'getloadavg') else None}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--samples', type=int, default=20, help='Repeated samples per endpoint per case, 2..100.')
    parser.add_argument('--history-attempts', type=int, default=24, help='Modest deterministic authored attempts, 12..120.')
    parser.add_argument('--output', type=Path, default=ROOT / 'docs/release-2026-11-23/DAYS23_LATENCY.json')
    args = parser.parse_args()
    if not 2 <= args.samples <= 100 or not 12 <= args.history_attempts <= 120:
        parser.error('Use 2..100 repeated samples and 12..120 modest history attempts; nothing is truncated.')
    if node_binary() is None:
        raise RuntimeError('The actual Node evaluator is required; no mock fallback is available.')
    at = int(time.time() * 1000)
    source_hash = implementation_hash()
    report = {'schemaVersion': 1, 'measuredAtUtc': datetime.fromtimestamp(at / 1000, timezone.utc).isoformat(),
              'implementationHashBefore': source_hash, 'machine': machine_metadata(),
              'configuration': {'samplesPerEndpointPerCase': args.samples, 'historyAttempts': args.history_attempts,
                                'referenceAtMs': at, 'seed': None,
                                'determinism': 'No PRNG; explicit round-robin/pattern fixture. Account IDs and timestamps vary.'},
              'method': {'timer': 'time.perf_counter_ns; complete TestClient request/response wall time',
                         'transport': 'in-process ASGI TestClient; no socket, browser, TLS or external provider',
                         'authentication': 'actual register, session cookie, account header and CSRF',
                         'database': 'one temporary on-disk SQLite database and synthetic owner per case; deleted afterward',
                         'coldMeaning': 'One sample per endpoint after only circuit_backend.catalogue.cache_clear(); imports, auth, validation and OS caches are not cold.',
                         'repeatedMeaning': 'Catalogue cache populated; all calls sequential, alternating endpoint order. Every snapshot still launches its actual bounded Node subprocess.',
                         'percentiles': 'Linear interpolation at (n-1)*q over all samples; no outlier removal.',
                         'historyAudit': 'Exact payload/ID readback and SQLite counts before/after; same-evaluator shadow preparation manifest after timing.',
                         'analysisScope': 'Source analysis describes the source and goal context; it does not project learner event history or estimate difficulty.'},
              'existingBounds': {'eventsPerOwner': MAX_EVENTS, 'eventsPerIngestBatch': 50,
                                 'workerInputBytes': MAX_INPUT_BYTES, 'workerOutputBytes': MAX_OUTPUT_BYTES,
                                 'workerTimeoutSeconds': TIMEOUT_SECONDS, 'workerConcurrentSlots': 2,
                                 'nodeMaxOldSpaceMiB': 128, 'privateSourceUtf16Units': 20000,
                                 'overflowBehavior': 'Reject explicitly; never trim benchmark history to fit.'},
              'limitations': [
                  'Two small synthetic histories and one short authored French source; not the maximum event/source bounds.',
                  'No confidence interval or production SLA from 20 default repeated samples and one cache-cold sample.',
                  'Single process sequential requests; no concurrent users, queues, deployment network, phones or extension runtime.',
                  'Shared workspace scheduling and machine load can affect measurements; no hardware isolation is claimed.',
                  'Valid synthetic records exercise computation, not human learning effects or realistic population distributions.',
                  'History-size differences are observations, not an isolated causal estimate of event-processing cost.'
              ]}
    with isolated_settings():
        report['cases'] = [measure_case('empty', 0, args.samples, at, source_hash),
                           measure_case('modest', args.history_attempts, args.samples, at, source_hash)]
    report['implementationHashAfter'] = implementation_hash()
    if report['implementationHashAfter'] != source_hash:
        raise RuntimeError('Implementation changed during the run. No report written; rerun after source freeze.')
    report['implementationUnchanged'] = True
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(report, indent=2, ensure_ascii=False, allow_nan=False) + '\n')
    print(str(args.output))
    for case in report['cases']:
        for name, result in case['endpoints'].items():
            repeated = result['repeated']
            print(f"{case['label']} {name}: n={repeated['n']}, median={repeated['p50Ms']:.2f}ms, p95={repeated['p95Ms']:.2f}ms; catalogue-cold={result['catalogueCacheCold']['milliseconds']:.2f}ms")


if __name__ == '__main__':
    main()
