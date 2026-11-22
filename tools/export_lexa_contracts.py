#!/usr/bin/env python3
"""Export maintained Lexa request and provider-item schemas without an app.

This imports model modules only, never server.py, creates no database, reads no
account data and makes no provider request. Route declarations are discovered
from the backend's syntax tree so added/renamed endpoints are not silently lost.
Custom state, source-currentness, identity and exact-item-set checks remain
runtime constraints; JSON Schema is not an authorization implementation.
"""
from __future__ import annotations

import argparse
import ast
import json
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

import lexa_backend as backend
import lexa_contracts as contracts
import lexa_provider as provider


def route_contracts():
    """Introspect actual decorator paths and annotated request model classes."""
    tree = ast.parse((ROOT / "lexa_backend.py").read_text(encoding="utf-8"))
    installation = next(node for node in tree.body
                        if isinstance(node, ast.FunctionDef)
                        and node.name == "install_lexa")
    routes, requests = [], {}
    for function in installation.body:
        if not isinstance(function, (ast.FunctionDef, ast.AsyncFunctionDef)):
            continue
        for decorator in function.decorator_list:
            if not (isinstance(decorator, ast.Call)
                    and isinstance(decorator.func, ast.Attribute)
                    and isinstance(decorator.func.value, ast.Name)
                    and decorator.func.value.id == "app"
                    and decorator.func.attr in ("get", "post", "put", "patch", "delete")):
                continue
            path = decorator.args[0]
            if not (isinstance(path, ast.BinOp) and isinstance(path.op, ast.Add)
                    and isinstance(path.left, ast.Name) and path.left.id == "prefix"
                    and isinstance(path.right, ast.Constant)
                    and isinstance(path.right.value, str)):
                raise RuntimeError("Lexa route declaration needs an explicit schema exporter update.")
            method, path = decorator.func.attr.upper(), "/api/lexa" + path.right.value
            entry = {"method": method, "path": path}
            for argument in function.args.args:
                if argument.arg == "tenantId":
                    entry["optionalQueryParameters"] = ["tenantId"]
                if argument.arg != "body":
                    continue
                if not isinstance(argument.annotation, ast.Name):
                    raise RuntimeError("Lexa request model annotation needs an exporter update.")
                model = getattr(backend, argument.annotation.id)
                if not issubclass(model, backend.Model):
                    raise RuntimeError("Lexa request model does not use the strict model contract.")
                entry["requestModel"] = model.__name__
                requests[method + " " + path] = model.model_json_schema()
            routes.append(entry)
    if not routes or not requests:
        raise RuntimeError("No maintained Lexa contracts were discovered.")
    return routes, requests


def export_contracts():
    routes, requests = route_contracts()
    return {
        "schemaVersion": 1,
        "sourceModules": ["lexa_backend.py", "lexa_contracts.py", "lexa_provider.py"],
        "extensionEquivalentPrefix": "/api/extension/lexa",
        "requiredAccountHeader": "X-Nabu-Account",
        "webMutationHeader": "X-CSRF-Token",
        "webMutationOrigin": "exact configured Nabu origin",
        "extensionAuthentication": "existing bound extension bearer token and exact extension origin",
        "routes": routes,
        "requests": requests,
        "providerItemOutputs": {
            task: model.model_json_schema()
            for task, model in provider._ITEM_TYPES.items()
        },
        "providerTaskLimits": dict(provider.TASK_LIMITS),
        "languageRegistry": contracts.language_registry(),
        "stateRuntimeContract": {
            "version": contracts.STATE_VERSION,
            "contractVersion": contracts.CONTRACT_VERSION,
            "maxStateBytes": contracts.MAX_STATE_BYTES,
            "maxTexts": contracts.MAX_TEXTS,
            "maxSourceUtf16Units": contracts.MAX_SOURCE_UTF16,
            "maxStringUtf16Units": contracts.MAX_STRING_UTF16,
            "maxKeyUtf16Units": contracts.MAX_KEY_UTF16,
            "maxDepth": contracts.MAX_DEPTH,
            "maxNodes": contracts.MAX_NODES,
            "maxCollectionItems": contracts.MAX_COLLECTION_ITEMS,
            "maxSafeInteger": contracts.MAX_SAFE_INTEGER,
            "forbiddenObjectKeys": sorted(contracts.FORBIDDEN_KEYS),
            "manualStatusValues": [0, 1, 2],
            "unknownSafeFields": "preserved within the same bounds",
            "documentMetadataAuthority": "document-level _nabu is rebuilt by the server",
            "sourceOffsets": "exact original UTF-16 code units; surrogate splits rejected",
        },
        "admissionLimits": {
            "recordsPerAccountPerBoundedTable": backend.MAX_RECORDS,
            "storageBytesPerAccount": backend.MAX_STORAGE_BYTES,
            "activeJobsPerAccount": backend.MAX_ACTIVE_ACCOUNT,
            "activeJobsGlobal": backend.MAX_ACTIVE_GLOBAL,
            "dailyJobsPerAccount": backend.MAX_DAILY_ACCOUNT_JOBS,
            "dailyReservationUnitsPerAccount": backend.MAX_DAILY_ACCOUNT_UNITS,
            "dailyReservationUnitsGlobal": backend.MAX_DAILY_GLOBAL_UNITS,
            "importPreviewsPerAccountHour": backend.MAX_IMPORT_PREVIEWS_HOUR,
            "newJobAdmissionsPerAccountHour": backend.MAX_NEW_JOB_ADMISSIONS_HOUR,
            "queueLeaseMs": backend.QUEUE_LEASE_MS,
            "pendingOutputReservationBytes": backend.OUTPUT_RESERVATION_BYTES,
        },
        "runtimeChecksNotExpressedByJsonSchema": [
            "live account/session/extension authority and current scope membership",
            "optimistic state/document/job revisions and command identity",
            "bounded lossless Lexa state validation including unique document IDs",
            "registered declared languages and unresolved empty/Other sources",
            "exact source text hash, UTF-16 boundaries and selection binding",
            "task-specific item count, question field and distinct opaque item IDs",
            "provider response exact requested ID set and all-or-nothing validation",
            "bounded duplicate-key/nonfinite/unsafe-key provider JSON rejection",
            "current source/preferences/provider before dispatch and result commit",
            "transactional concurrency, daily admission and private storage bounds",
        ],
        "scope": "Request bodies and provider item schemas; not a complete OpenAPI response schema.",
        "assessmentEvidenceCreatedByAnnotationsOrManualMarks": False,
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--check", action="store_true",
                        help="Fail if the existing output differs; do not rewrite it.")
    args = parser.parse_args()
    value = export_contracts()
    encoded = json.dumps(value, ensure_ascii=False, indent=2, allow_nan=False) + "\n"
    if args.check:
        if not args.output.is_file() or args.output.read_text(encoding="utf-8") != encoded:
            raise SystemExit("Lexa schemas are missing or stale. Regenerate the specified output.")
    else:
        args.output.parent.mkdir(parents=True, exist_ok=True)
        args.output.write_text(encoded, encoding="utf-8")
    print(json.dumps({"routes": len(value["routes"]), "requests": len(value["requests"]),
                      "providerItemSchemas": len(value["providerItemOutputs"]),
                      "languages": len(value["languageRegistry"]),
                      "checked": args.check, "output": str(args.output)}))


if __name__ == "__main__":
    main()
