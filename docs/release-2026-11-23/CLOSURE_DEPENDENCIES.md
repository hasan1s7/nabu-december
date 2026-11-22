# Release dependency repairs and clean installation

20 November 2026. These records concern the actual dependency trees queried and
executed here. They do not establish absence of vulnerabilities, future advisory
status, OS/SDK/browser security, native installation or an OCI image build.

## JavaScript installation

The delivered branch had no package-lock.json, although the recovery and quality
workflow instructed npm ci. An initial lock generated from existing modules also
contained only the installed Linux esbuild variant. The final lock was resolved
from a separate project directory and retains all 25 published esbuild platform
entries. Only the installed Linux variant was executed.

The initial clean installation exposed native-framework and tar advisories.
Core, CLI, Android and iOS were upgraded together from 8.0.0 to exact 8.6.2;
the existing compatible App/Share/Filesystem plugin pins remain 8.0.0. The final
tree resolves tar 7.5.23. No blanket automatic audit-fix command was used.

```sh
npm ci --no-audit --no-fund --fetch-retries=0 --fetch-timeout=20000
npm ls --all --json
npm audit --json --fetch-retries=0 --fetch-timeout=20000
```

The clean install succeeded, npm ls reported a valid tree, and the final recorded
audit reported zero known findings. JSDOM document access, actual native esbuild
TypeScript transformation and Capacitor imports/CLI version were exercised.
The complete clean-installed module tree then replaced the earlier local modules
for the integrated run; the earlier tree was retained outside the repository.

The environment emitted an npm http-proxy configuration warning and a notice
that esbuild's postinstall had no configured script approval. No proxy value is
recorded. The installed platform executable completed the native transform;
an absent or failed binary was not assumed to work.

Records: CLOSURE_CLEAN_INSTALL.json, CLOSURE_NODE_DEPENDENCIES.json,
CLOSURE_NPM_AUDIT_BEFORE.json and CLOSURE_NPM_AUDIT_AFTER.json.

## Python installation

The original fresh environment's audit identified advisories in cryptography
46.0.4, Starlette 0.50.0 (resolved by FastAPI 0.128.2) and bootstrap pip 25.0.1.
The raw feed contains duplicate records; the Python installation record reports
both raw and unique counts rather than treating duplicates as new defects.

Final direct repairs are FastAPI 0.165.0, explicit Starlette 1.6.0, cryptography
50.0.0 and separately bootstrapped pip 26.2. Remaining direct runtime pins are
unchanged. requirements-lock.txt constrains all 35 tested application/development
distributions. Constraints restrict selected versions without installing unused
development packages into a runtime-only installation.

```sh
python3 -m venv .venv
.venv/bin/python -m pip install --upgrade pip==26.2
.venv/bin/python -m pip install -r requirements.txt -r requirements-dev.txt -c requirements-lock.txt
.venv/bin/python -m pip check
```

A third, empty environment installed the actual checked-in requirements and
constraints. Its versions exactly matched the candidate, pip check passed and
the strict audit reported zero known findings across 36 distributions including
pip, with no skipped distribution or ignored advisory. The audit tool lived in
a separate environment and did not change application packages.

Actual native Fernet/AES-GCM round trips and tampered-token rejection passed.
The new cryptography version decrypted synthetic Fernet ciphertext produced by
the prior version. Actual loopback HTTP and the copied packaged runtime passed,
including authenticated decisions in all 12 registry languages. The focused
auth/recovery/Circuit/CSP/packaging group passed 195 cases; these overlap the
complete suite and are not added to its totals.

The initially attempted Starlette 1.3.1 candidate was rejected by dependency
resolution because the chosen FastAPI requires >=1.6.0. That rejected resolution
installed no application packages. The attempt remains in the installation
record. Deprecation warnings were retained, not suppressed or counted as passes.

The active verification environment is updated to the same constraints before
the full run. CLOSURE_ACTIVE_ENVIRONMENT.json records its actual installed
versions. The clean install used Linux/CPython 3.12.14; the existing Python 3.13
Docker base remains unexecuted. Dockerfile copies the constraints and bootstraps
pip 26.2, but neither source preparation nor host smoke proves that image works.

Records: CLOSURE_PYTHON_INSTALL.json, CLOSURE_PYTHON_INSTALL.md,
CLOSURE_PYTHON_AUDIT_BEFORE.json and CLOSURE_PYTHON_AUDIT_AFTER.json.

## Reverification

The requirement text and hashes, audit tool/service, queried versions, raw
outputs and exact commands are retained. Recheck advisories when changing
dependencies or preparing a later release. The full integrated run is bound to
the final source and lockfiles; historical passes do not replace that run.
