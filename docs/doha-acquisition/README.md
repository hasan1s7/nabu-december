# Doha acquisition: concrete status and preparation

Checked 22 November 2026. **Zero Doha lexical records were collected or imported.** No crawl, login, CAPTCHA bypass, internal-API probing, model training or external message was performed. The Lexama 0.2 application remains unchanged and still reports Doha as not connected.

## Why bulk acquisition did not proceed

Doha's published terms require prior permission for use in commercial projects, AI training or digital services, and prior written permission for derivative works. Limited personal/research consultation is described separately. An automated import for Nabu is therefore pending permission from the project. This is a statement of the published access conditions, not a legal opinion.

Sources inspected:

- Terms: https://www.dohadictionary.org/terms-of-use
- Editorial guide: https://www.dohadictionary.org/standard-guide
- Official contact: https://www.dohadictionary.org/contact-us
- Public portal: https://www.dohadictionary.org/

The official-domain searches did not establish a documented public bulk API or open data license. This is not proof that a partnership API does not exist. The web lookup could not retrieve robots.txt; its contents remain unverified and are not treated as permission. No crawler was started.

## Implemented independently

`labs/lexical_ingestion/` is an **offline staging module**, kept out of the production provider and Docker source inventory. It ingests an explicitly mapped, authorized JSONL export into a versioned SQLite index, preserving the exact input line and its hash alongside queryable metadata. It processes rows incrementally and indexes language, variety, grammatical category, lemma and sense ID.

This is Lexama's proposed exchange contract. It is **not** Doha's actual export schema or an implemented Doha API adapter. Once Doha provides a permitted export or documented interface, the source-specific mapping must be written and verified against it. The existing generic dictionary importer has not magically become a Doha connector.

The importer records permission scope without claiming to authenticate an agreement. Indexing permission does not imply retrieval, training or redistribution permission. Missing permission stops before the lexical export is opened. Missing evidence is retained in `needs-review` rows; it is excluded from the lookup path. Duplicate IDs, malformed rows and bound violations stop the import rather than silently dropping data. Failed imports do not publish a partial database or overwrite an existing version.

A `metadata-complete` label means the supplied fields satisfy mechanical checks. It does not certify the truth of a definition, date, citation, reviewer's assertion or permission statement. No record is marked as independently verified. There is no learner assessment or mastery write.

## The standard we intend to match

Doha's editorial guide distinguishes the lexical unit, grammatical description, usage date, attesting text, attributed user, contextual definition, bibliography, review and approval. It describes the project as historical lexicography rather than a comprehensive morphological or syntactic encyclopedia. Those distinctions inform our target; the engineering contract below is our own proposal.

| Requirement | New staging behavior | Still needs evidence |
| --- | --- | --- |
| Distinct meanings | Separate stable sense IDs; shared roots do not merge records | Expert sense boundaries and linkage |
| Original forms | Preserve original UTF-8 bytes and diacritics; normalization is an index only | Source-specific export fidelity |
| Exact usage | Check original UTF-16 occurrence spans; retain full supplied citation | Whether the citation actually supports that sense |
| Bibliography | Require reference, locator and attribution for lookup eligibility | Bibliographic verification against the edition |
| Historical time | Preserve date label, calendar, precision, bounds and dating basis; unknown remains unknown | Expert dating and attribution assessment |
| Variety | Require explicit language and variety; no historical-to-MSA/Levantine fallback | Modern and dialect sources plus evaluated mappings |
| Review | Require reviewer and review reference in metadata | Independent qualified review; metadata alone is insufficient |
| Ambiguity | Return paginated candidates, with vowel compatibility and unresolved selection | Contextual sense disambiguation and calibration |
| Scale | Stream into an indexed on-disk store; do not load a full dictionary into RAM | Real export throughput and realistic query distributions |

Matching the source's *coverage*, *correctness* and *editorial care* is a research goal, not a pass/fail flag earned by filling these fields. The code deliberately returns `dohaParityEstablished: false`. A dictionary used to populate Lexama cannot also serve as an independent held-out test of what Lexama learned from that dictionary.

Keep the existing morphology and learner systems separate: dictionary evidence supplies candidate meanings and citations, a morphological analyzer supplies possible structures, and Nabu's learner model evaluates user knowledge from appropriate observations. An old attestation does not prove modern frequency, Lebanese meaning, a productive inflection rule or learner mastery.

## Run the staging tools

Apply this add-on to the Lexama 0.2 Nabu directory. No extra Python dependency is introduced.

```sh
python3 -m unittest -v labs.lexical_ingestion.test_ingest
python3 -m labs.lexical_ingestion ingest permission-manifest.json mapped-export.jsonl lexical-v1.sqlite3 --purpose nabu-retrieval
python3 -m labs.lexical_ingestion audit lexical-v1.sqlite3
python3 -m labs.lexical_ingestion lookup lexical-v1.sqlite3 --language ar --variety historical-arabic --pos verb --lemma 'كتب'
```

The supplied `doha-pending-manifest.json` intentionally refuses ingestion. It is an access-request record, not permission. Do not change its status merely to make a command succeed. Record an actual grant and its permitted uses when obtained. The importer cannot verify legal rights on its own.

Each JSONL line represents one sense and requires `id`, `sourceEntryId`, `lemma`, `language`, `variety`, `pos`, and `definition`. Optional source fields are preserved. `review` and `attestations` are checked separately; see `contract-example-SYNTHETIC.json` and the tests for the full field layout. The synthetic example is not a linguistic resource or a Doha quotation.

Default bounds are 1,000,000 records, 2 MiB per line and 4 GiB per file. Exceeding them fails the whole import. Keep each source version separate. The catalog is not loaded by the running Nabu reader; production integration remains a later step after permission, mapping, linguistic review and acceptance tests.

## Verification

`tests.log` records the isolated unit tests. `tests.xml` and `pytest.log` also include the existing Lexama integration tests. `synthetic-scale.json` records a local 300,000-row synthetic import and lookup measurement. Its records deliberately reuse a test citation with distinct IDs; it measures ingestion machinery, not realistic semantic diversity, real Doha data, linguistic quality or human learning. The temporary synthetic dataset is removed after measurement.

The project-access request is drafted in `ACCESS-REQUEST-DRAFT.md`. It has not been sent. Permission and an actual agreed data format remain the blockers to a Doha import.
