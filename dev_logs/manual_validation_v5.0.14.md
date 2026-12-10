# v5.0.14: history-disabled conversation regression validation

Validation date: December 10, 2026 (America/Los_Angeles). This record distinguishes the released baseline, intermediate repair checks, the final release candidate, controlled browser execution, and live observations. Historical records for earlier releases remain unchanged.

## Report and scope

The [December 7 report, comment 678384](https://greasyfork.org/en/scripts/572688-google-ai-canvas-exporter/discussions/339322#comment-678384), says v5.0.13 still sees one turn in an actual two-turn conversation, also observed with sixteen turns. The reporter uses Chromium 150.0.7871.250, ScriptCat Beta 1.5.0.1600, and disabled conversation history. The report contains five route resets, four button creations, nine observer bindings, and one cached turn at the instant of inspection.

The public comment and emailed notification were independently read. No private conversation, account identifier, email headers, or full DOM capture is included in this release evidence. The report's counters establish observations, not the precise order of Google DOM changes or history API calls. The repair therefore relies on reproducible source-level failures and preserves that distinction in the public reply.

## Baseline and provenance

Current published main at the start of this work was `994d49728d5c894e6e2283cc621ae8d2bebce6ee`, tag v5.0.13. The production file's SHA-256 was:

```text
ec5e486a5c0574b52f3ee446b2a8c807feb9db008e3c3fb4e6f75ee46e44ea14
```

All **162 existing Node/JSDOM tests passed** on that source in 27.889 seconds. This is a historical baseline result and demonstrates the coverage gap; it does not validate the new release.

The new tests replay against that exact source using `GCE_USERSCRIPT_FILE`. The final 27-case history-disabled matrix passed 10 and failed 17 on v5.0.13; its sixteen-follow-up case retained only one turn at every step. The five response-refresh checks all failed on v5.0.13. The earlier 21-case checkpoint (6 passed, 15 failed) remains preserved as historical evidence. Additional boundary cases discovered during independent candidate review are included in the final suite.

An independent six-case production-initialization audit also reproduces the route dependency:

| Baseline scenario | Final cached turns | Route resets | Original button retained |
| --- | ---: | ---: | --- |
| Wrapped `replaceState`, newly appended second turn | 2 | 0 | Yes |
| Wrapped `pushState`, same final conversation | 1 | 1 | No |
| Retained native `replaceState`, detected by polling | 1 | 1 | No |
| Retained native `pushState`, detected by polling | 1 | 1 | No |
| Second turn captured before wrapped `replaceState` | 0, with visible recovery | 1 | No |
| Stable `mtid` control with native `replaceState` | 2 | 0 | Yes |

That audit uses JSDOM with the shape of ScriptCat's documented `@grant none` compiler wrapper. It does **not** install or execute ScriptCat itself. Its source, provenance flags, and reproduction commands are in [the manager/source review](scriptcat_v5.0.14_review.md) and [audit runner](audit_scriptcat_navigation_v5.0.14.mjs).

## Root causes and repair design

### Continuing conversations without saved history

v5.0.13 allowed weak-identity continuation proof only on `replaceState`. The same retained-prefix/new-tail conversation was reset when the URL update arrived through `pushState` or polling. It also required an uncaptured trailing turn; normal discovery could capture that turn first and inadvertently erase the evidence needed to preserve the conversation.

The repair keeps a frontier of previously owned prompt nodes and their prompt identity. Later capture does not consume that frontier. A supported appended turn can establish continuation through wrapped calls or polling, while ordinary response streaming can update the earlier answer. Unknown leading roots and changed earlier prompts do not become proof merely because another old root survives. A moved retained anchor can preserve detached history; a disjoint or merely text-identical cloned host cannot authorize that transfer.

Stable URL/sidebar identities remain useful. A positively changed scoped session marker can also identify a genuine conversation change even when the URL remains unchanged. The session marker is not unconditional authority for importing unrelated content.

### Navigation and old-content isolation

New chat/New thread actions, actual thread selection, supported same-origin search navigation, back/forward traversal, conflicting identities, ordinary Search, and empty AI home retain explicit boundary handling. Old captured history is cleared or quarantined. A late response change cannot silently reclaim an old blocked prompt after an explicit new-conversation action. Existing visible-message review and returning-original-node behavior remain regression gates.

An ambiguous URL-first transition can temporarily enter recovery while waiting for corroborating mounted content. Its bounded pending snapshot can restore the previous conversation only after positive continuity evidence appears. The release does not promise that every ambiguous transition will keep a continuously visible button, or that completely unmounted history can always be attributed automatically.

Independent review also found that an old canvas whose source changed after an explicit new-conversation boundary could reacquire ownership. The repair adds a node-scoped canvas block for explicit boundaries, while preserving newly mounted sources and the existing generic replacement behavior.

### Turn identity and dates

DOM IDs and `data-ved` can describe rendering slots rather than distinct turns. The old stable-ID shortcut could overwrite a previous snapshot when two mounted roots shared an identifier or a root was recycled for another prompt. The repair reserves identities for all mounted roots, keeps matching aliases for remounts, and separates simultaneously mounted equal prompts and identifiers.

A remounted matching turn can refresh a corrected timestamp without duplicating the turn. An in-place prompt correction also refreshes one turn when the same node retains its stable ID and unchanged response; a recycled node with a different prompt and answer remains a separate turn. Missing dates remain absent. Authored date-looking prose stays in the prompt, and date metadata is emitted once when enabled. The script cannot infer a separate historical turn from an entirely indistinguishable recycled slot when Google exposes no independent identity, order, or retained evidence; it does not invent that evidence.

### Streaming and formatted-response refresh

The previous content fingerprint stopped after 20,000 characters, so a long answer or code block could change beyond that point while reusing stale Markdown. The new signature covers the complete response text. A separate snapshot render signature notices markup changes such as link destinations, heading attributes, and code-language labels without changing route-ownership rules. Targeted observer attributes trigger normal refresh, and unchanged content still reuses converted Markdown.

### Manager-compatible navigation and diagnostics

History wrappers are installed earlier and preserve the original receiver, return value, and thrown exception. A non-writable history method does not abort initialization; polling remains available. The repair adds no manager-specific grant or execution directive.

Default-off diagnostics now distinguish observed navigation methods, verified continuations, explicit/identity/unproven boundaries, pending restoration, identity collisions and recycled nodes, and blocked old canvases. State reports stable/weak identity availability, pending transitions, and last-observed mounted/quarantined/rejected segment counts. These are fixed counters, booleans, and counts. Reports contain no prompts, answers, HTML, URLs, timestamps, IDs, content hashes, or exception objects. Reading a report does not increment extraction counters or perform storage/network I/O.

## Automated validation

The final production source has SHA-256:

```text
515f4f55810941ee87d99325f1a22df6289c61a891dff286f0a0d5d1cabacf34
```

The local full suite passes **195/195**, with zero failures, cancellations, skips or todos, in **28.259 seconds**. The three archived captures and fourteen independent audit checks pass on that exact source. The aggregate local evidence is [validation_v5.0.14_local.json](validation_v5.0.14_local.json).

[GitHub Actions run 48650191148](https://github.com/lowestprime/google-ai-canvas-exporter/actions/runs/48650191148) passes the same 195 Node tests (36.396 seconds on the hosted runner), all three archived captures, and **77/77 controlled Chromium assertions**: 38 existing December checks, 17 active-conversation checks and 22 new history-disabled checks. All three browser records identify Chromium **151.0.7922.34** and the exact userscript hash above, with zero page errors, zero console errors and zero intercepted requests continued to the network. The tested source commit is `b704adc77ce6d452530bf56ab540624685aff9a4`; [PR #7](https://github.com/lowestprime/google-ai-canvas-exporter/pull/7) contains the repair. Subsequent release-record updates leave the production source unchanged.

| Layer | Scope | Status at this checkpoint |
| --- | --- | --- |
| Node/JSDOM | Existing extraction, dates, Markdown, lifecycle, hydration, canvases, preferences, privacy and navigation suite; new history-disabled and streaming cases | **195/195 passed** |
| Archived captures | Existing three historical capture checks | **3/3 passed** |
| Existing Chromium fixtures | Production initialization, UI, preview, actual downloads, ordinary Search/empty home, existing December and active-conversation cases | **38/38 + 17/17 passed** |
| History-disabled Chromium fixtures | Two/sixteen turns, wrapped/native calls, DOM-first capture, isolated JavaScript world, duplicate/recycled IDs, dates, protected history method, early history capture and navigation separation | **22/22 passed** |
| Independent navigation audit | Same synthetic final conversation across observation order and history mechanisms | **6/6 passed**, final source hash verified |
| Independent boundary audit | Leading-root/prompt changes, session identity, streaming, date correction, canvas separation, early hooks and visible review | **8/8 passed**, final source hash verified |
| Static checks | Production, all three browser runners, both auditors, and whitespace errors | **Passed** |

The expanded Node suite adds 27 history-disabled cases, five response-refresh cases and one diagnostic privacy case to the existing 162. An older active-follow-up test was corrected to express actual navigation intent by clicking New chat; its independent stale-DOM push negative remains unchanged. The archived mixed-content panel test now waits, with a five-second bound, for the observed hydration state to leave “loading history” instead of assuming a fixed 900 ms delay is sufficient under parallel load. All its completion and content assertions remain intact. Earlier failing integration checkpoints are retained; the first identified a real prompt-correction compatibility defect, and the second identified this fixed-delay test race.

The [retained evidence directory](validation_v5.0.14/) contains before/after logs, both integration failure checkpoints, the superseded audit snapshots, all three browser JSON reports and the CI job log. [CI provenance](validation_v5.0.14/ci-provenance.json) pins the commit, run, job, artifact and source hash. These committed copies remain available after GitHub Actions' fourteen-day artifact retention expires. A narrowly scoped Git whitespace attribute preserves reporter-emitted whitespace in raw evidence logs; source/test whitespace checks remain enabled.

All controlled Chromium pages are synthetic, with HTTP requests fulfilled locally or blocked, WebSockets blocked, and service workers disabled. Production source is used without enabling the internal test API. The isolated-world case exercises an isolated JavaScript execution context sharing a fixture DOM; it is not an actual userscript-manager extension.

The local Chromium launcher points to a missing executable, and the standard Playwright browser download returned HTTP 403. No alternate browser/network path was used to bypass that restriction. GitHub's existing hosted validation workflow runs the actual browser gates in its supported environment. A blocked local browser setup is not a passing browser test.

## Live Google and installation boundary

Earlier read-only structural checks covered six representative signed-in conversations: text, tables/lists, multi-turn rich content, code/citations/dates, embedded canvases, and authored-HTML canvases. Those checks observed supported structures but did not execute the exporter. Their historical results remain in the v5.0.13 record and are not new release passes.

During this task, Google's live temporary-thread entry opened a separate embedded `veil.goog` document. It was exited without submitting a prompt or changing account history settings. That mode is not the same observation as disabling saved conversation history on the reported Google Search thread. The exporter does not claim support for this separate embedded origin; its metadata/frame rules have not been broadened speculatively.

The integrated browser does not expose native desktop control or an allowed extension-installation surface. Its page evaluation is read-only. Prior extension-manager navigation was rejected by browser policy, and private conversation HTML export was rejected by automatic approval review. Neither boundary was bypassed. Actual installation, live export/downloads, live Canvas bridge injection, ScriptCat Beta 1.5.0.1600 on Chromium 150.0.7871.250, and Firefox userscript-manager behavior remain unverified.

The remaining live acceptance procedure is precise: activate only v5.0.14, reload once, use an ordinary history-disabled AI Mode conversation, ask at least two and then sixteen follow-ups without reloading, and verify the first/middle/last prompts and answers in downloaded Markdown. Check one dated/code-containing case, one Canvas case, and a real New thread transition. If Google exposes incomplete history or an ambiguous transition, verify the explicit partial/recovery status instead of interpreting the badge as a complete account-history inventory. No private conversation needs to be shared; optional debug JSON is sufficient for a further diagnosis.

## Reproduce

```bash
npm ci --ignore-scripts
npm test
npm run test:fixtures
node --check userscript/Google_AI_Canvas_Exporter.user.js
git diff --check
npx --no-install playwright install --with-deps chromium
npm run --silent test:chromium > chromium-fixtures.json
npm run --silent test:chromium:active > chromium-active-fixtures.json
npm run --silent test:chromium:history > chromium-history-fixtures.json
node dev_logs/audit_scriptcat_navigation_v5.0.14.mjs
node dev_logs/audit_confirmed_boundaries_v5.0.14.mjs
```

To replay the released failure separately from the working source:

```bash
git show 994d49728d5c894e6e2283cc621ae8d2bebce6ee:userscript/Google_AI_Canvas_Exporter.user.js > /tmp/gce-v5.0.13-baseline.user.js
GCE_USERSCRIPT_FILE=/tmp/gce-v5.0.13-baseline.user.js node --test test/history-disabled.test.mjs test/response-tail.test.mjs
node dev_logs/audit_scriptcat_navigation_v5.0.14.mjs /tmp/gce-v5.0.13-baseline.user.js
```

The baseline commands intentionally fail their new acceptance checks. They are negative controls, not a broken v5.0.14 release gate.
