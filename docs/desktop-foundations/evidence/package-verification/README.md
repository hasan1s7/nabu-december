# Actual delivered-package verification harness

This supplemental delivery verifier is retained for reproducibility. It is not
application runtime code. It accepts the final outer ZIP and a new evidence
folder. Run on Linux with Python and `httpx` prepared, Git installed, and internet
access for the normal first-run dependency installation:

```sh
python docs/desktop-foundations/evidence/package-verification/check_delivered_package.py /absolute/path/Nabu-Desktop-Foundations-4f9f4a390c49.zip /absolute/path/new-package-evidence
```

It extracts the exact archive into a disposable writable folder, starts the
normal launcher without `--ready`, verifies served identity/assets, restarts the
prepared installation offline, and reconstructs Git history from the included
bundle. Application/provider and inherited Python environment overrides are
removed; ordinary network/proxy configuration is retained. Only synthetic default
data is created. The actual result and archive digest are supplied in the
adjacent external `Nabu-Desktop-Foundations-DELIVERY.json` because they cannot be
embedded in the archive after verification without changing that archive.

This check does not run a browser, execute native Windows, or prove populated
user-data recovery from the delivered package. Those acceptance checks remain
open in the next assignment.
