# Preliminary integration evidence

These checks happened while the candidate was being assembled. They do not
certify the final source or delivered package; the final verification index is
authoritative for those claims.

- `shipping-dom-initial.log`: 54 focused tests passed after the first rebuild,
  including reader keyboard, Capture, intake and help/persistence behavior.
- `http-dom-initial.json` / `.log`: failed because the newly extended harness
  assumed the manual note input was visible in every retained per-language
  layout. The existing design permits hiding that field. The harness was fixed
  to use Card layout → note → 1st through the actual controls. No product design
  was changed to accommodate the test.
- `http-dom-second.json` / `.log`: the complete all-12 HTTP/DOM journey passed
  with 15 deterministic fixture help jobs and 1,042 HTTP operations. However,
  source changed during independent timing/exposure repairs, so the verifier
  correctly returned exit 2 and `unverified-source-change`. This is not a release
  pass. The complete harness must run again against the final unchanged source.

The provider is a labeled synthetic HTTPX fixture. JSDOM does not enforce real
browser CSP or exercise native layout, browser selection painting, installed
device speech, Windows or human usability.
