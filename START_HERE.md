# Start this Nabu package

Use **[CURRENT_RELEASE.md](CURRENT_RELEASE.md)** for the current installation, populated upgrade, backup, restore, and rollback procedure.

1. Extract the complete package into a writable user-owned folder; do not run inside the ZIP viewer.
2. Install Python 3.11 or newer. Run `Start-Nabu.cmd` on Windows, `Start-Nabu.command` on macOS, or `bash start-local.sh` on Linux. First dependency setup needs internet.
3. Keep the terminal open and use the exact application address it prints.
4. Open **Build & connection** and compare its identity to the current release record.

An already prepared installation can use `py -3 start_local.py --offline` on Windows or `python3 start_local.py --offline` elsewhere. This disables dependency downloads; cloud services still require their declared connectivity and configuration.

For an upgrade, first preserve the database, configuration, guest exports, and pending browser work using the detailed current procedure. Keep the original browser profile and exact origin. Do not overwrite a live database or clear browser storage.

This is a separate milestones 31–40 candidate toward 1.18.1; Desktop Alpha, native Windows, actual-browser, target performance and usability acceptance remain open. The previous start guide is preserved in [history](docs/history/desktop-journey/START_HERE.md).

Read [the separate milestone status](docs/milestones-31-40/MILESTONES.json) before using provider, hosted, offsite or native foundations. No installed-client, external-service, qualified-content or human-learning acceptance is implied.
