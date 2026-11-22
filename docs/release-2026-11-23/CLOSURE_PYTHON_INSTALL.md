# Fresh Python installation and dependency repair

The repaired requirements installed successfully in a new isolated environment
using the checked-in constraints. **195 focused tests passed**, with no failures,
errors or skips. The installed distributions also passed `pip check`, native
cryptography checks, authenticated packaged-runtime checks in all 12 registered
languages and the actual loopback HTTP acceptance journey.

The exact commands, package versions, requirement hashes and outputs are in
[CLOSURE_PYTHON_INSTALL.json](CLOSURE_PYTHON_INSTALL.json). The repository's active
`.venv` was not modified by these isolated installation checks. The later
release integration updated it to the verified constraints; its actual versions
are recorded separately in `CLOSURE_ACTIVE_ENVIRONMENT.json`.

## What the fresh install uncovered

The original requirements installed and ran, but a separate `pip-audit` check
reported known advisories. Its feed contained 35 records representing 18 unique
package/advisory IDs; duplicate feed entries are not separate vulnerabilities.

| Dependency | Original resolved version | Verified replacement | Reason |
| --- | --- | --- | --- |
| FastAPI | 0.128.2 | 0.165.0 | The original framework constrained Starlette below the patched releases. |
| Starlette | 0.50.0 | 1.6.0 | Five unique advisory IDs affected the installed version; 1.6.0 satisfies the selected FastAPI release. |
| cryptography | 46.0.4 | 50.0.0 | Seven unique advisory IDs affected the original package. |
| pip, installer only | 25.0.1 | 26.2 | Six unique installer advisory IDs affected the venv's bootstrap version. |

The initially proposed Starlette 1.3.1 pin failed resolution because FastAPI
0.165.0 requires Starlette 1.6.0 or later. That failed resolution installed no
application packages. The accepted candidate used the exact versions above.

The raw findings are preserved in
[CLOSURE_PYTHON_AUDIT_BEFORE.json](CLOSURE_PYTHON_AUDIT_BEFORE.json).
The final strict audit checked **36 installed distributions, including pip, with
zero reported advisories and zero skipped distributions**. Its raw output is
[CLOSURE_PYTHON_AUDIT_AFTER.json](CLOSURE_PYTHON_AUDIT_AFTER.json).
`pip-audit` 2.10.1 ran from a separate environment; its dependencies were not added
to Nabu's tested environment. No automatic audit fixes or ignored advisory IDs
were used.

## Reproducible dependency selection

`requirements-lock.txt` constrains all 35 installed application/development
distributions to the exact versions tested. It excludes bootstrap pip. Production
continues to install only `requirements.txt`; a constraint on a development package
does not install that package.

For a new recovery environment:

```sh
python3 -m venv .venv
.venv/bin/python -m pip install --upgrade pip==26.2
.venv/bin/python -m pip install -c requirements-lock.txt -r requirements.txt -r requirements-dev.txt
.venv/bin/python -m pip check
```

A third empty environment verified these actual checked-in files. Its installed
versions exactly matched both the accepted candidate's `pip freeze --all` output
and all application constraints. The exact freeze output is retained in the JSON
record.

## What was exercised

- 195 tests covering authentication, concurrent recovery, account deletion,
  backup/restore, operations, Circuit APIs, extension API contracts, support-cycle
  evidence, the actual CSP headers and packaged-runtime isolation.
- Native Fernet and AES-GCM encryption/decryption, rejection of a tampered token,
  and decryption under cryptography 50.0.0 of a synthetic Fernet ciphertext created
  under 46.0.4. No real backup or user key was involved.
- Packaged execution from the declared Docker COPY inputs, including the new
  constraints file: account creation, catalogue, 12 authenticated language
  snapshots and five operator CLI checks.
- Actual loopback HTTP startup through Uvicorn, plus synthetic import/save/return
  journeys and temporary SQLite cleanup.

The focused tests took 104.464 seconds. Two dependency deprecation warnings
remained, for Starlette's legacy `httpx` test-client adapter and the AnyIO portal
alias; neither was suppressed. Focused totals must not be added to final
full-suite totals.

These executions used Linux and CPython 3.12.14. No OCI image was built; the Docker
base remains Python 3.13, whose installed image still requires its own build/run
evidence. Constraints pin Python package versions, not OS/browser binaries or
cross-platform wheel hashes. A clean known-advisory report is a point-in-time
dependency check, not proof that every application path is secure. No production
database, external provider, real offsite store or installed client was exercised.
