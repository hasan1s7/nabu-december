# Per-node learner schedule projection

This change lets the vocabulary map display the canonical card's learning mode and review timing. It does not turn a saved word, encounter count, review repetition, or cosine similarity into evidence of recognition, recall, or production ability.

## Source and account boundary

`GET /api/vocabulary-map` continues to read the authenticated account's canonical `cloud_cards` and content-event snapshot. The route captures `snapshot_at` in integer Unix milliseconds inside its first read transaction and passes it to `project_snapshot`. After embedding, the existing session, library-generation, library-revision, and exact content-history checks must still pass before any result is returned. The route makes no writes and its responses remain `no-store`.

The optional `metadata.learnerProfiles` extension is emitted only when `project_snapshot` receives an explicit valid `snapshot_at`. Callers without an attested capture time can omit the parameter; the previous map contract remains available. No date is inferred from a save, an update, or the most recent practice.

## Version 1 contract

```json
{
  "metadata": {
    "learnerProfiles": {
      "schemaVersion": 1,
      "profileId": "authenticated-account-id",
      "asOf": 1800000000000,
      "source": "canonical-card-scheduling",
      "assessmentEvidence": false,
      "snapshotOnly": true,
      "nodes": {
        "canonical-card-uuid": {
          "binding": {
            "profileId": "authenticated-account-id",
            "nodeId": "canonical-card-uuid",
            "language": "en",
            "glossLanguage": "es",
            "context": "A glass of water",
            "conceptId": "food.water"
          },
          "learningMode": "learning",
          "archived": false,
          "schedule": {
            "algorithm": "nabu-srs-v1",
            "state": "review",
            "step": 0,
            "due": 1800086400000,
            "interval": 7,
            "ease": 2.5,
            "reps": 4,
            "lapses": 1,
            "lastReview": 1799913600000
          },
          "skills": {},
          "scheduleStatus": "available",
          "snapshotOnly": true
        }
      }
    }
  }
}
```

This is an illustrative schema example. Its numbers do not describe a real learner.

The trusted caller supplies the account identifier. The projection constructs each binding from the actual canonical card and its projected node. An imported owner field, arbitrary `learnerProfiles` object, or model posterior inside a card cannot supply identity or overwrite this binding. Exact context, concept, and language direction remain separate even when two cards have the same label. All languages in `public/nabu-core.js` use this same contract.

`learningMode` is `learning`, `reference`, or `null` when unavailable. `archived` retains the canonical card flag. A reference card may retain its historical schedule; its presence does not authorize automatically resuming practice.

`schedule` is the canonical recognition schedule. `skills` can contain independently validated `recognition`, `production`, `listening`, and `cloze` schedules. In this legacy scheduler, `production` names **Recall a form**. It is not evidence that the learner can produce the word freely in a new context. The projection preserves the key; a display adapter must use the correct user-facing label.

## Bounds and unavailable values

Schedules must contain exactly the canonical fields. Values are copied without coercion, clamping, or fallback creation:

| Field | Accepted value |
| --- | --- |
| `algorithm` | `nabu-srs-v1` |
| `state` | `new`, `learning`, `review`, or `relearning` |
| `step` | Integer from 0 through 10 |
| `due` | Integer milliseconds from 0 through 8,640,000,000,000,000 |
| `interval` | Finite number from 0 through 36,500 days |
| `ease` | Finite number from 1.3 through 3.5 |
| `reps`, `lapses` | Integers from 0 through 10,000,000 |
| `lastReview` | `null`, or a valid integer timestamp no later than `asOf` |

Missing, invalid, nonfinite, or future review values cannot manufacture a new schedule. An invalid main schedule becomes `null`; an invalid individual skill is omitted. `scheduleStatus` is `available` when the supplied schedules are valid, `partial` when some valid schedules survive other invalid scheduling fields, and `unavailable` when none survive. The saved word and its original saved-date history remain available. Unknown modes are `null` rather than silently defaulting to `learning`.

## Time and evidence rules for the UI

This extension contains one current snapshot, not a schedule event log. It is suitable for the current-snapshot view only. While a user scrubs backward through vocabulary growth, the UI must hide these schedules and state that historical scheduling is unavailable. It must not paint today's due dates, repetitions, or practice timestamps onto an earlier day. `asOf` marks when the snapshot was captured, not when every schedule field last changed.

Review counts, lapses, ease, and intervals are scheduling fields. They do not encode a success percentage, calibrated retention probability, independent success, assistance, compound participation, delayed transfer, or mastery. The extension deliberately declares `assessmentEvidence: false` and leaves existing `masteryUpdated` and `automaticEvidenceTransfer` flags false.

Research-model posteriors and ladder observations still require a validated, versioned canonical-card-to-research-target binding and a separately authorized evidence projection. This scheduling extension does not create that binding. Until such evidence arrives, recognition, recall, and production evidence segments remain unassessed even if the card has a long review schedule.

## Validation

`tests/test_vocabulary_map_learner_profile.py` covers explicit snapshot time, exact account/card/sense/direction binding, all registered languages, independent skill validation, unknown values, no input mutation, no invented outcomes, and live authenticated endpoint reads without writes. The existing vocabulary projection and authority suites exercise library changes and revoked sessions during encoding so the extension stays behind the same account boundary.
