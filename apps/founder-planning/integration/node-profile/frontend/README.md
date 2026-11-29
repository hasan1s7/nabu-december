# Connected Nabu frontend integration

This patch connects the expanded per-word learner profile UI to the **existing authenticated Nabu map entrypoint**. It is separate from the hosted Sites demonstration. It does not deploy the Nabu backend, change account sharing, or authorize a new assessment feed.

## Files

- `connected-frontend-node-profile.patch` is the complete bounded frontend patch.
- `reference/` contains the exact resulting files at their intended Nabu paths.
- `PROVENANCE.json` records original and resulting file hashes, the precise Site inputs, intentional host adaptations, and verification results.
- `VERIFICATION.tap` contains the controlled test run.
- `rebuild_frontend_patch.py` regenerates the patch from the exact connected ZIP and a specified completed Site checkout.
- `account-profile.dom-template.mjs` is the source for the account entrypoint integration test included in the patch.

The patch includes eleven frontend files and five focused test files. Existing catalog metadata, trained vector assets, canonical language registry, base styles, worker layout, and account notice stylesheet remain from the connected baseline.

## Preserved account behavior

`public/vocabulary-map/index.html` remains the account view. It retains `data-nabu-source="account"`, the `accountStatus` live notice, `/library` return links, no-storage explanation, same-origin content security policy, and account-specific help. The new mobile and desktop profile selectors are both disabled in this mode. The upload input is disabled, and the header button refreshes the authenticated vocabulary.

All new learner overview, lens, filter, inspector, and history controls are included in this account HTML. Its DOM is checked against every literal element lookup in the app, preventing a JavaScript upgrade from being installed alongside the old incomplete page.

`demo.html` retains clearly fictional sample learners. Neither host entrypoint contains the Sites-only `/plan` link.

Account mode does not fetch demo assets or use local storage. The new integration test opens the word list, closes it, and triggers page hide with animation frames paused. Private hidden rows, the selected profile, and evidence totals must clear synchronously. This tests an actual account-mode mount using fixture HTTP responses; it is not a production sign-in or browser visual test.

## Reset-generation fencing

The original connected candidate's account client had stronger reset fencing than the older standalone Site copy. The integration preserves that connected baseline: validate `metadata.libraryBinding`, require a matching account and explicit library generation before saving, and send the originally captured `libraryGeneration` with the command. A stale command must not reattach itself to a cleared library.

The learner scheduling extension is merged into that boundary. Raw unbound `learnerEvidence` remains rejected on the authenticated path. Account ownership, card identity, language direction, context, concept, schedule capture time, and session checks still apply. The same preserved reset fencing has also been incorporated into the Site source's account adapter so future integrations do not copy the older behavior.

## Exact baseline and application

The baseline is the previously delivered `Nabu-Connected-Backend.zip`:

```
SHA-256: 34caf68bd70c74ea8f45fe8711a4c13a3058c063a7f40e7eddad6d6ed27eaec6
Source fingerprint: b5807262726a9649490543074754f5517b6784bae79a0d43ae6443ef69e6f406
```

This is reconstructed candidate provenance, not a claim that the patch applies to GitHub `main`. Compare the original file hashes in `PROVENANCE.json` before integration. The patch has been checked and applied to the exact ZIP originals, and every resulting byte has been compared with `reference/`.

From that matching connected Nabu root:

```sh
git apply --check /absolute/path/to/connected-frontend-node-profile.patch
git apply /absolute/path/to/connected-frontend-node-profile.patch
```

Apply the sibling `canonical-node-profile.patch` to add the backend's optional scheduling extension. The frontend stays compatible with an older map snapshot that omits that extension; it shows the missing schedule and assessment state as unavailable or unassessed.

To run the frontend checks in Nabu's existing development environment:

```sh
node --test tests/vocabulary-map-node-profile.test.mjs tests/vocabulary-map-node-profile-view.test.mjs tests/vocabulary-map-learner-overlay.test.mjs tests/vocabulary-map-renderer-3d.test.mjs tests/vocabulary-map-node-profile.dom.mjs tests/vocabulary-map-account.test.mjs tests/vocabulary-map-ui.dom.mjs tests/vocabulary-map-interaction.dom.mjs
```

These tests cover data binding, historical cutoffs, all twelve languages, categorical display, bounded overlays, both entrypoints, session races, library-reset fencing, and synchronous privacy clearing. They use fixture records and controlled Canvas/DOM objects; no human learning, trained-model calibration, physical touch, WebGL-driver, or screen-reader result is claimed.

## Regeneration

The generator reads its inputs and writes only the output/reference files plus a temporary verification directory. It never edits the original archive, connected source checkout, or Site source. Use explicit paths when moving this folder:

```sh
python rebuild_frontend_patch.py --archive /absolute/path/to/Nabu-Connected-Backend.zip --site /absolute/path/to/completed-site-checkout --output /absolute/path/to/output-folder --test --final --node-modules /absolute/path/to/existing/node_modules
```

The output folder must contain `account-profile.dom-template.mjs`. The exact input hash list makes later source changes visible; regenerate if the Site app, HTML, learner modules, CSS, or adapted tests change.
