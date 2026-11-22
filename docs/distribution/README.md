# Nabu December distribution provenance

This private repository is a new distribution of the recovered Lexama-Nabu-0.3.0-All-Languages.zip, SHA-256 `f85250b9af2c2edbc96696e4b179429531ed15fbad3523ea1883cd2a18320a20`. The recovered app source matched its original 581-file fingerprint `86e2cf2d607976a834fa2859d0363812d90b18a26e63ea1a48ec7738cb261a8e` before distribution changes. The original source commit declared by that archive was `60c84d6b1e8a1283a233ddb58d94744851ea8b4a`; its Git ancestry is not reconstructed here. Original README and build manifest are preserved in this directory.

Changes in this repository: GitHub download/run instructions, a SHA-256 checked dictionary installer, its Windows wrapper and focused tests, and refreshed build identity. Application behavior, learner data semantics, UI, dictionary manifest and all dictionary bytes are preserved. The obsolete nested Nabu-1.17.zip and generated ignored files are not added to source control; the original full archive remains the recovery source. Private runtime files are excluded.

The 17 public-source dictionary assets are distributed in the release named `nabu-december-2026-11-22`. Every asset must match `lexama/data/manifest.json` before it is installed. This preserves the existing Wiktionary/Wiktextract attribution and CC BY-SA 4.0 terms. Application code retains its existing license.

Verification is limited to distribution tests, source/build integrity, dictionary size/hash verification, and the existing Lexama integration checks actually rerun. A GitHub upload does not confer release acceptance or demonstrate a Windows installation. The application remains an unaccepted review candidate.
