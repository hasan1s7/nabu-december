# Keyboard, focus and Capture motion repairs

This is a scoped software report for step 23. The final source identity and
verification results are in `CURRENT_RELEASE.md` and the final verification
index. Real browser layout, assistive technology and Windows acceptance remain
unperformed; these DOM checks do not certify them.

## Reproduced failures

Against the unchanged previous shipping bundle, the initial three reader tests
had one pass and two failures: opening a layout left focus outside its dialog,
and Study intercepted Enter/Space on the focused Close control. Layout-control
focus retention already passed. See
[accessibility-baseline.log](evidence/accessibility-baseline.log) and its
[source provenance](evidence/accessibility-baseline-provenance.json).

Two additional Capture regressions failed before repair: initially invisible
handle/toast controls were still keyboard-reachable, and the reduced-motion path
still requested smooth scrolling and animated dismissals. The original results
are [capture-accessibility-baseline.log](evidence/capture-accessibility-baseline.log).

## Repairs that preserve the existing interface

`lexa/src/82-accessibility.js` adds focus handling to the existing layout, table
and study windows. Opening places focus inside one modal dialog; Tab/Shift+Tab
remain inside it; existing background content is inert while it is open; closing
restores the exact opener or its matching replacement. A rerender preserves
focus on the matching live control. Escape closes the current layout without
stealing ownership from a higher account dialog.

The Study key handler leaves Enter/Space to native focused-button activation.
A focused study card retains the existing arrow marking/movement and undo
shortcuts. Independent review caught the initial overly broad interactive-control
guard before source freeze; the positive card case now accompanies the negative
Close/navigation case. No manual mark becomes a scored answer.

Capture uses the `hidden` state for initially invisible controls, focuses the
visible phrase when Try is chosen, cancels a prior demo timeline when control
changes, and respects reduced motion for scrolling and card dismissal. Demo
feedback says “Saved in this demo” or “Marked familiar in this demo”; it does not
claim an account write or installed capture capability. The existing design,
scenes, Play/Try sequence and Undo behavior remain in place.

## Verification and remaining scope

The rebuilt shipping assets passed the initial combined 54-check focused DOM run,
including four reader keyboard tests, six Capture tests and the coordinated
help/intake tests. That preliminary log is retained at
[shipping-dom-initial.log](evidence/integration-rehearsal/shipping-dom-initial.log).
Later cross-review repairs changed other source files, so final integrated gates
are required to certify the delivered revision; use their actual counts and
hashes rather than treating this preliminary result as package acceptance.

```text
node --test --test-concurrency=1 tests/desktop-journey*.dom.mjs tests/capture-demo.dom.mjs
```

Actual browser work remains necessary for pointer dragging/selection painting,
mixed-direction shaping and Arabic marks, narrow/zoomed layouts, scrolling,
native keyboard activation, screen readers, reduced-motion rendering and
focus visibility. The inaccessible browser environments are recorded in
[browser-environments.json](evidence/browser-environments.json). No screenshot,
browser console result or performance measurement is invented here.
