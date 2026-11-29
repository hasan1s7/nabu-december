# Canonical node profile integration patch

This folder contains a bounded backend patch for the connected Nabu candidate. It is an integration reference, not a deployed backend or a change to the hosting platform's database. The hosted map can consume the optional scheduling extension when its authenticated Nabu API supplies it.

## Contents

- `canonical-node-profile.patch` changes the pure vocabulary projection and its existing authenticated route, and adds the focused test and contract document.
- `CONTRACT.md` describes the versioned payload, binding, schedule validation, and historical-view restrictions.
- `test_vocabulary_map_learner_profile.py` is a readable copy of the test added by the patch under `tests/`.
- `PROVENANCE.json` records exact input/output SHA-256 hashes, the source archive, and verification limits.

## Exact baseline

The originals were recovered from the previously delivered `Nabu-Connected-Backend.zip`, whose SHA-256 is:

```
34caf68bd70c74ea8f45fe8711a4c13a3058c063a7f40e7eddad6d6ed27eaec6
```

That archive's candidate source fingerprint is `b5807262726a9649490543074754f5517b6784bae79a0d43ae6443ef69e6f406`. It was reconstructed source with no Git ancestry claim, `releaseAccepted: false`, and `productMode: null`. This patch does not change those acceptance decisions.

| Original file | SHA-256 before this patch |
| --- | --- |
| `vocabulary_map.py` | `9f83d4a8ae8677a50d5b4d774f8868a606daad7a9d737439ce71c348b792fc1c` |
| `vocabulary_map_api.py` | `df5012ed73822c0ce31ef298143206c53d609fdfd74341d60247a48d613b5dd5` |

The patch was checked and applied in an isolated directory containing those exact original bytes. All four resulting files matched the edited implementation byte for byte. This does not establish applicability to a different checkout or to GitHub `main`; compare the two original hashes before applying it elsewhere.

## Apply and verify

From the connected Nabu candidate root, with the matching files and its existing Python development environment:

```sh
git apply --check /absolute/path/to/canonical-node-profile.patch
git apply /absolute/path/to/canonical-node-profile.patch
python -m pytest -q tests/test_vocabulary_map_learner_profile.py tests/test_vocabulary_map.py tests/test_vocabulary_map_authority.py tests/test_vocabulary_map_capacity.py
```

The patch does not change the canonical database schema, learner algorithm, original exercises, account sharing, or production configuration. Keep the existing endpoint's authority, generation, revision, and content-history checks when integrating it. Its new timestamp is captured inside the original read transaction.

The account frontend must validate the extension's account/card/language/context/concept binding before display, preserve `assessmentEvidence: false`, and suppress current schedules while scrubbing historical growth. The legacy schedule named `production` should be shown as **Recall a form**, not as a free-production assessment.

The exact validation outcome is recorded in `PROVENANCE.json`. The separate actual-trained-encoder test requires explicitly prepared model assets and is not represented by fixture-vector transport tests. No real learner performance or model calibration result was generated.
