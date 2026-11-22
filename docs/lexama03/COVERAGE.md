# Lexama 0.3 — real dictionary coverage

Counts describe imported records, including inflected forms. They are not independently verified word counts or accuracy scores.

| Language | Lexical entries | Sense records | Example | Returned senses | Warm p95 (ms) |
|---|---:|---:|---|---:|---:|
| English | 1,497,820 | 1,793,704 | book | 32 | 0.688 |
| Arabic | 41,400 | 66,122 | كتاب | 9 | 0.754 |
| Chinese | 195,071 | 259,117 | 学生 | 2 | 0.650 |
| French | 404,019 | 460,717 | livre | 8 | 0.707 |
| Russian | 443,167 | 493,150 | книга | 1 | 0.463 |
| Spanish | 813,984 | 879,022 | libro | 2 | 0.397 |
| German | 371,774 | 634,167 | Buch | 6 | 0.430 |
| Italian | 623,985 | 720,020 | libro | 3 | 0.353 |
| Japanese | 145,546 | 183,503 | 猫 | 3 | 0.417 |
| Korean | 57,764 | 75,862 | 학교 | 1 | 0.596 |
| Portuguese | 446,948 | 527,695 | livro | 3 | 0.428 |
| Turkish | 46,205 | 60,713 | kitap | 1 | 0.480 |

Warm Python dictionary lookup; 100 repeats of one real word per language. Excludes HTTP/rendering. First accesses include shard verification, sometimes shared between examples.
