# Nabu December — GitHub Pages

Static browser distribution of Nabu 1.18.0. This repository contains only the browser files from the verified distribution import, with the existing candidate status retained.

The browser app supports local reading, the bundled word bank, notes, saved vocabulary and practice. GitHub Pages does not run the Python backend, account synchronization, or the full Lexama dictionary/morphology service. Those capabilities require the full Nabu server. The UI preserves its existing Pages notices and capability checks.

The complete application and offline dictionary release remain in the private `hasan1s7/nabu-december` repository. This public repository is a deployment copy of `public/` from release commit `2995efc9bc2b87541a269b845565354c7c074df8`; it does not include the server source, research workspace or user databases.

Pages publishes `main` at `/ (root)` without a custom Actions workflow. The bundled app, cache worker and CSP hashes are copied unchanged. Browser storage remains subject to the existing app's origin and storage rules. Export your saved library before switching devices or site addresses.

Application code retains its MIT license. See `THIRD_PARTY_MEDIA.md` and in-app attribution for bundled media.
