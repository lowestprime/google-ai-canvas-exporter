# Retained v5.0.14 validation evidence

All scenario content is synthetic or already present in the repository's historical fixtures. No private Google thread, account identifier or email metadata is included.

- `baseline-*`: exact released v5.0.13 source, SHA-256 `ec5e486a5c0574b52f3ee446b2a8c807feb9db008e3c3fb4e6f75ee46e44ea14`. Existing suite: 162/162 passed. New history-disabled matrix: 10 passed, 17 failed. Response-refresh matrix: 0 passed, 5 failed. Failures are intentional negative controls.
- `checkpoint-*`: preserved integration failures, subsequently resolved. The first caught prompt-only correction compatibility; the second caught a fixed-delay hydration assertion under parallel load.
- `*-6167e951-checkpoint.json`: superseded independent audit results. The current independent results on source `515f4f55…` are one directory above.
- `final-local-suite.log`: 195/195 passed on final source. The local Node reporter emitted human-readable text, so this is labeled `.log`, not TAP.
- `final-archived-fixtures.log`: all three archived captures passed on final source.
- `final-static-checks.json`: userscript, browser-runner and auditor syntax, plus source whitespace checks.
- `chromium-*.json`: complete machine-readable production-initialization browser reports, 38 + 17 + 22 assertions. Each pins the final source SHA-256 and states that no live Google account or actual userscript manager was exercised.
- `ci-provenance.json` and `initial-ci-job.log`: source commit, successful hosted workflow, job, artifact and complete job output. The original Actions artifact expires after fourteen days; these committed records remain.

Production source SHA-256: `515f4f55810941ee87d99325f1a22df6289c61a891dff286f0a0d5d1cabacf34`.

Reporter whitespace in `.log`/`.tap` evidence is preserved through a directory-scoped Git whitespace attribute. Production source and test files retain their normal whitespace checks. Evidence is retained uncompressed.

See [the complete validation report](../manual_validation_v5.0.14.md) for interpretation, reproduction commands and remaining live-browser boundaries.
