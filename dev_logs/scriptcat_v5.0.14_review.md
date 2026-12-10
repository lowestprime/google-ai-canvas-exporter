# ScriptCat and navigation review for v5.0.14

Review date: December 10, 2026. This is an independent source and fixture audit for the [December 7 report](https://greasyfork.org/en/scripts/572688-google-ai-canvas-exporter/discussions/339322#comment-678384). It is not a test of the reporter's installed browser or userscript manager.

## Finding

The released exporter has reproducible navigation-classification defects when a conversation has no stable URL/sidebar thread ID. Its behavior depends on whether a URL update arrives through its `replaceState` wrapper, its `pushState` wrapper, or polling, and whether discovery has already cached a newly appended turn. These failures occur in a controlled DOM without installing ScriptCat.

The reported ScriptCat version's official source does **not** support an assumption that `@grant none` normally puts this exporter behind ScriptCat's GM proxy sandbox. The pinned source skips that proxy for `none` and defaults injection to the page's main world. An explicit content-world override, a previously retained native history method, or late hook installation can still prevent the exporter from observing a page call through its wrapper. None of those mechanisms has been established as the reporter's actual sequence.

## Pinned primary sources

All ScriptCat source links below were retrieved from the official `scriptscat/scriptcat` repository at tag `v1.5.0-beta.5`, rather than inferred from current development code.

| Primary source | Verified behavior and implication |
| --- | --- |
| [Manifest](https://github.com/scriptscat/scriptcat/blob/v1.5.0-beta.5/src/manifest.json) | `version` is exactly `1.5.0.1600`; the manifest uses MV3 and declares the `userScripts` permission. This identifies the source version corresponding to the reporter's build number. Manifest blob SHA: `f899adc0d5fa1ddf290de508956ccac46493c76c`. |
| [ExecScript](https://github.com/scriptscat/scriptcat/blob/v1.5.0-beta.5/src/app/service/content/exec_script.ts) | When the grant set contains `none`, the constructor supplies named `GM`/`GM_info` metadata and does not call `createContext`. Execution selects `global` when there is no sandbox context; other grants use `createProxyContext`. Source blob SHA: `6c5b9373028de2c627ba1f4e813d10672a4b6edc`. |
| [Execution tests](https://github.com/scriptscat/scriptcat/blob/v1.5.0-beta.5/src/app/service/content/exec_script.test.ts) | The `none` test explicitly expects no sandbox context and the execution receiver to equal `global`. This is a manager unit test, not a browser installation test. |
| [Script compilation and metadata predicates](https://github.com/scriptscat/scriptcat/blob/v1.5.0-beta.5/src/app/service/content/utils.ts) | The compiler wraps source in an async function called with the selected execution receiver, inside a scope containing the named metadata or proxy. `isInjectIntoContent` is true only when the effective `inject-into` metadata value is `content`. |
| [User-script registration](https://github.com/scriptscat/scriptcat/blob/v1.5.0-beta.5/src/app/service/service_worker/utils.ts) | `getUserScriptRegister` defaults `world` to `MAIN`; the content-injection predicate changes it to `USER_SCRIPT`. The `document-start` metadata maps to the browser's `document_start` registration value. |
| [Runtime registration](https://github.com/scriptscat/scriptcat/blob/v1.5.0-beta.5/src/app/service/service_worker/runtime.ts) | ScriptCat registers its page execution environment in `MAIN` and its content execution environment in `USER_SCRIPT`. The distinction is explicit in the manager, independent of its optional GM proxy. |
| [GM metadata construction](https://github.com/scriptscat/scriptcat/blob/v1.5.0-beta.5/src/app/service/content/gm_api/gm_info.ts) | The manager provides its handler/version and a sandbox-mode field in `GM_info`. The full object also contains script metadata and other fields; it should not be dumped into the exporter's privacy-preserving report. |
| [Official ScriptCat metadata documentation](https://docs.scriptcat.org/en/docs/dev/meta/) | Documentation says page injection is the default, content injection cannot access the page's JavaScript window directly, and `document-start` does not guarantee execution before page code. It describes `none` as avoiding the sandbox. Source code above resolves the more precise distinction between injection world and proxy context. |
| [Maintainer clarification, November 9](https://github.com/scriptscat/scriptcat/issues/1833#issuecomment-6730654144), and [November 16 follow-up](https://github.com/scriptscat/scriptcat/issues/1833#issuecomment-6905699406) | ScriptCat maintainer CodFrm confirms default page/main-world injection, distinguishes the optional proxy used with GM grants, and says ordinary document-start scheduling is not guaranteed to precede inline page scripts. The discussion concerns other privileged scripts, not this exporter or the December report. |
| [Chrome userScripts API](https://developer.chrome.com/docs/extensions/reference/api/userScripts) | Chrome documents isolated and main execution worlds. Modifying an isolated world's JavaScript environment does not change the page's environment. This supports a missed-hook fixture, but does not prove which world the reporter used. |

The [released exporter](https://github.com/lowestprime/google-ai-canvas-exporter/blob/994d49728d5c894e6e2283cc621ae8d2bebce6ee/userscript/Google_AI_Canvas_Exporter.user.js) declares `@grant none` and `@run-at document-start`, with no `@inject-into content`. No additional grant or manager-specific execution directive is justified by the evidence in this review.

## Verified exporter defects

Baseline source is v5.0.13 at commit `994d49728d5c894e6e2283cc621ae8d2bebce6ee`, SHA-256 `ec5e486a5c0574b52f3ee446b2a8c807feb9db008e3c3fb4e6f75ee46e44ea14`.

1. `reconcileRoute` permits weak-identity proof only when `navigationKind === 'replaceState'`. A follow-up with the same DOM evidence therefore loses its old cache when observed through `pushState` or polling. A history API method describes an operation on the browser's history stack; it does not by itself establish whether a Google conversation changed.
2. `ownedContinuation(..., true)` looks for a previously owned prefix followed by a not-yet-owned trailing turn. If normal discovery has already captured the trailing turn, every root is owned and that condition fails. The order of a DOM mutation and URL update changes the result even when their final visible conversation is identical.
3. The history wrappers are installed in `initializeTopPage`, which waits for `DOMContentLoaded` while the document is loading. This leaves a concrete window in which page code can retain the original methods. Calls through those retained references bypass later wrappers. Installing an early observer can reduce this window; correct polling remains necessary because early execution cannot be assumed or guaranteed.
4. A weak-route reset quarantines retained old roots and clears the cache/UI. The next newly accepted turn can then become the only exportable entry. This explains the controlled one-turn outcome. It is consistent with the report, but does not identify every mechanism in the reporter's page.
5. The baseline also fails to treat a changed unique host session marker as a boundary when the weak URL is unchanged. `sameObservedIdentity` ignores `session`, and `conflictsStableIdentity` compares the previous session only against a new URL `mtid`. A separate production JSDOM fixture replaced the contents of one host from session A with two turns to session B with one turn: one root remained mounted, but three turns stayed cached and no reset occurred. This is a reproduced false-merge boundary case, not an observation from the reporter's page. Its aggregate record is `same-url-session-baseline.json` in the evidence directory.

## Independent baseline reproduction

Six scenarios ran on Node `v24.22.3` with JSDOM, the exact released source, and production initialization. The only source substitution enabled the existing `DEBUG` constant. Execution used the shape of ScriptCat beta.5's `none` compiler wrapper with synthetic named metadata. There was no installed extension, browser engine, live Google page, account data, or network request.

Each fixture began with one supported prompt/response root. A second root was appended while the URL's query and turn token changed. The poll-only cases retained native history methods before executing the userscript. The already-captured case waited 500 ms after appending and verified that the cache contained two turns before changing the URL. Results were read 1,100 ms after the URL update. All six fixtures reported no errors.

| Controlled scenario | Turns before URL update | Final cached turns | Route resets | Original FAB retained | Recovery control |
| --- | ---: | ---: | ---: | --- | --- |
| Wrapped `replaceState`, immediate append | 1 | 2 | 0 | Yes | No |
| Wrapped `pushState`, immediate append | 1 | 1 | 1 | No | No |
| Retained native `replaceState`, polling only | 1 | 1 | 1 | No | No |
| Retained native `pushState`, polling only | 1 | 1 | 1 | No | No |
| Wrapped `replaceState`, append already captured | 2 | 0 | 1 | No | Yes |
| Stable `mtid` control, retained native `replaceState` | 1 | 2 | 0 | Yes | No |

The timestamped aggregate result was saved as `scriptcat-route-boundary-baseline.json` in the v5.0.14 evidence directory. The committed runner `dev_logs/audit_scriptcat_navigation_v5.0.14.mjs` reproduced the same outcomes in `scriptcat-route-boundary-baseline-replay.json`: two of six continuation checks pass on v5.0.13. Both records pin the source hash and explicitly set `managerExecuted: false` and `liveGoogle: false`. These are historical baseline observations, not v5.0.14 acceptance-test totals or performance measurements.

Run the audit from the repository root after installing locked development dependencies:

```sh
node dev_logs/audit_scriptcat_navigation_v5.0.14.mjs path/to/pinned-baseline.user.js baseline-audit.json
node dev_logs/audit_scriptcat_navigation_v5.0.14.mjs userscript/Google_AI_Canvas_Exporter.user.js candidate-audit.json
```

The first command deliberately exits 1 for the released failing baseline. The audit prints aggregate JSON and writes it when an output path is supplied; all six stable-continuation checks must pass for exit 0. The broader regression suites remain the release gate.

## Historical review checkpoint: source 6167e951

**Historical verdict: no remaining blocking finding in the reviewed scope at this checkpoint.** Both independent audits passed on the then-frozen v5.0.14 userscript, SHA-256 `6167e9516ec19000a0c1fc14c9a1ce20aa222b405543bfcd5f9ceeab3d00fb37`, at `2026-12-10T21:08:53Z`–`21:08:54Z` (December 10, America/Los_Angeles).

| Independent audit | Checkpoint result | Preserved checkpoint evidence |
| --- | --- | --- |
| Navigation method/timing and stable-ID control | **6/6 passed**, zero errors; all continuation cases retain two turns, the original FAB and zero route resets | `navigation-audit-6167e951-checkpoint.json` in the evidence directory |
| Confirmed isolation, streaming, date, canvas, hook and review cases | **8/8 passed**, zero errors | `boundary-audit-6167e951-checkpoint.json` in the evidence directory |

The second audit confirms that the newly isolated conversation contains only its accepted roots; completed response streaming does not discard the first turn; remounting a same-content stable-ID turn with a corrected date does not duplicate it; an old canvas cannot revive through a late source update after New thread, while a new canvas node remains accepted; and failed history-hook assignment leaves discovery and polling operational. The existing visible-message confirmation flow still works.

These fourteen checks are **controlled JSDOM audits**, separate from the full Node suite and controlled Chromium suite. They do not establish installation or execution in ScriptCat, a live Google export, or a replay of the reporter's Chromium 150 environment. The manager-source review supports compatibility reasoning, not a manager-bug claim. The broader release validation record supplies full-suite, browser, archive and publication results. Earlier checkpoints below remain preserved as investigation history.

## Superseding final review: source 515f4f55

**Verdict: the reviewed fixes remain accepted on the superseding v5.0.14 source.** The production file now has SHA-256 `515f4f55810941ee87d99325f1a22df6289c61a891dff286f0a0d5d1cabacf34`. A full-suite compatibility check after the 6167e951 checkpoint found that an in-place prompt correction with an unchanged answer could create a second cached turn. The narrow correction is included in this superseding source; the earlier checkpoint and its audit results remain preserved above.

Static inspection confirms that this compatibility rule applies to the **same physical DOM node with an unchanged nonempty stable identifier and unchanged nonempty response fingerprint**. That case retains the known turn ID; a changed prompt together with a changed response still allocates a separate turn. Batch identity reservation uses the same rule. The route frontier's original prompt identity remains unchanged, so a corrected prompt does not become proof for merging an unrelated conversation. No navigation, diagnostic payload, permission or network behavior was added by this compatibility correction.

The integration owner reran both committed independent audit runners. This review independently inspected their current source hashes, all per-scenario outcomes and error arrays, and verified that the on-disk userscript matches the hash above:

| Audit on the superseding source | Result | Recorded UTC completion | Current aggregate evidence |
| --- | --- | --- | --- |
| Navigation method and timing audit | **6/6 passed**, zero errors | `2026-12-10T21:12:46.839Z` | [validation_v5.0.14_navigation_audit.json](validation_v5.0.14_navigation_audit.json) |
| Confirmed boundary and compatibility audit | **8/8 passed**, zero errors | `2026-12-10T21:12:50.657Z` | [validation_v5.0.14_boundary_audit.json](validation_v5.0.14_boundary_audit.json) |

These files supersede the 6167e951 checkpoint as the current aggregate audit evidence. The fourteen checks remain controlled JSDOM cases, with the existing debug flag enabled for observations; they are not actual ScriptCat execution, a live Google replay, or additions to the full Node/Chromium suite totals. The final full-suite, archive, controlled-browser and publication gates are tracked by the integration owner in the release validation record. This document's accepted review verdict is bounded to the source review and fourteen audited scenarios, not an assertion that unrecorded release gates have passed.

## Candidate review checkpoint

The independent audits passed on the implementation checkpoint with source SHA-256 `c80e51be06bd993df1b705650c7217b8e3a113860de7f644ad3850671dcc39cf` at `2026-12-10T21:06:56Z`. The version metadata still read 5.0.13 at this checkpoint; it is not the final release hash.

- The original navigation audit improved from **2/6** on the released baseline to **6/6**, with two turns retained, no route reset, and the original FAB retained in every continuation case.
- `dev_logs/audit_confirmed_boundaries_v5.0.14.mjs` passed **8/8** separately: untrusted leading roots and changed baseline prompts cannot transfer old history; a positive session change isolates the cache; completed streaming preserves continuity; a corrected-date remount remains one turn; explicit New thread blocks late old canvas updates while accepting a newly owned canvas node; non-writable history methods preserve discovery and polling; early hooks and explicit visible-message review remain functional.
- All fourteen synthetic scenarios had zero recorded errors. They are separate audit scenarios, not additions to the Node test-suite total or browser-test count.
- Static review of the added debug report found only fixed event names, counts, and booleans. Internal prompt hashes and markup signatures are not emitted. No new runtime grant, storage transport, or network request was introduced by the reviewed changes.

The two aggregate records are `scriptcat-route-boundary-final-candidate.json` and `confirmed-boundaries-final-candidate.json` in the evidence directory. Their filenames describe this implementation checkpoint; each JSON pins its actual source hash. At this earlier checkpoint, final version metadata and broader release gates were still outstanding. The final independent results are recorded above; full-suite, controlled Chromium and publication results belong in the release validation record. Reproduce the two audits with:

```sh
node dev_logs/audit_scriptcat_navigation_v5.0.14.mjs userscript/Google_AI_Canvas_Exporter.user.js navigation-audit.json
node dev_logs/audit_confirmed_boundaries_v5.0.14.mjs userscript/Google_AI_Canvas_Exporter.user.js boundary-audit.json
```

## Required repair and test boundaries

- Make continuity depend on supported conversation evidence, stable identifiers when available, and explicit navigation intent; do not make `replaceState` the sole acceptable observation mechanism. Test wrapped calls, retained native calls, polling, and main-world updates while the exporter runs in a separate fixture world.
- Preserve a baseline frontier or equivalent evidence that still distinguishes earlier anchors from later appended turns after ordinary capture has already run. Exercise URL-first and DOM-first ordering, zero-delay updates, discovery-delayed updates, two turns and sixteen turns, and repeated prompt text.
- A positive continuation needs a trustworthy earlier anchor. An unrelated replacement root, rewritten prompt/response, or identical text in a different conversation cannot inherit detached history merely because the URL has no `mtid`. Test the no-overlap replacement case explicitly.
- Back/forward traversal, a scoped new-conversation action, a thread selection, conflicting stable identities, ordinary Search, and empty AI home must cancel provisional continuity and invalidate stale hydration. Give these boundaries precedence over a stale or unchanged URL. Existing tests that use `pushState` as a substitute for explicit navigation should gain real boundary evidence rather than simply disappear.
- A composer submission signal must be scoped to the supported composer and must represent submission, not any keypress. Exclude IME composition and newline gestures. Bound its lifetime, tie it to the conversation epoch and intended next update, and consume it once. An unused submission signal must never authorize a later unrelated replacement host.
- A response may still receive text, citations, or formatting near a follow-up. Preserve conservative behavior when no trustworthy anchor survives, and test that it reports incomplete/ambiguous state clearly. Do not treat any changed old prompt/response as positive continuity evidence.
- Hook installation must preserve native return values, thrown exceptions, receiver binding, and other wrappers. Earlier installation does not remove the need for polling fallback, and a hook assignment failure must not prevent ordinary supported DOM discovery.
- Keep independent tests for anonymous siblings, repeated DOM identifiers, recycled roots, virtualized/unmounted history, timestamps, and canvas ownership. A successful route classification does not establish that segment identification is complete.

## Diagnostic interpretation and recommendations

The reporter's five `route.reset` events establish that the reset path ran five times. Nine observer binds establish repeated bindings. `prompt.container = 3705` counts extraction-path executions; it is not a unique-prompt count, a DOM-node count, or a measured processing duration. A final `turns = 1` establishes one cached turn at the report instant. None of these counters reveals the navigation method, URL shape, reason for rejecting a turn, or a manager execution world.

Useful additions remain fixed, bounded counters and booleans: observed wrapper/poll/popstate events; accepted continuity versus explicit boundary versus ambiguous reset; whether stable identity or a pending continuation exists; current mounted-root, accepted-turn and rejected-owner counts; and whether the currently installed history properties still equal the exporter's wrappers. The last check cannot detect a caller's retained native reference and must not be labeled proof that every navigation was intercepted.

Do not log full `GM_info`, arbitrary browser metadata, prompts, responses, DOM, URL parameters, thread IDs, content hashes, or storage. Do not upload diagnostics automatically. A manager name/build in a user-provided report is useful context; it is not causal evidence by itself.

## Live and manager verification limits

The prior v5.0.13 live structural inspection covered six history-bearing conversations with stable `mtid` values. It did not execute this userscript or inspect active, history-disabled follow-ups. The previous controlled Chromium runs injected the source directly and therefore did not test ScriptCat installation, settings, injection scheduling, or Chrome 150 behavior.

A later read-only observation of Google's separate temporary-thread entry showed an outer Google page with an embedded `veil.goog` frame. No prompt was submitted and no history setting was changed. That observation is not a reproduction of disabling account conversation history and does not establish the reporter's DOM or frame origin. The currently declared exporter matches do not cover arbitrary `veil.goog` documents. Do not broaden matches or the canvas message bridge to that origin without targeted support work and tests.

For this release, report fixture execution, live structural inspection, and real userscript-manager execution as separate levels. Actual ScriptCat Beta 1.5.0.1600 execution on Chromium 150.0.7871.250 remains unverified unless a later release record explicitly supplies that test. The source audit and baseline reproduction support a robust exporter repair; they do not establish a ScriptCat or Chromium defect.
