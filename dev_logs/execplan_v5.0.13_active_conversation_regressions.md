# v5.0.13 active-conversation lifecycle and hydration repair

## Purpose and authorization

Repair the follow-up [December 6 report](https://greasyfork.org/en/scripts/572688-google-ai-canvas-exporter/discussions/339322#comment-678273): the export button can flicker or disappear during an active conversation, hydration can retain only the last turn, reloading restores the conversation, and hydration feels slower. The reporter says timestamps are now correct. The current task authorizes independent investigation, repair, validation, GitHub/Greasy Fork publication, and a discussion reply. The original local-only restriction was superseded by explicit user authorization; it remains relevant only to the historical initial checkpoint.

The intended observable result is that a continuing conversation keeps its export controls and previously captured turns while its state tokens change, history traversal selects the conversation's actual viewport, and genuine navigation still isolates unrelated conversations. Existing prompt/date, canvas, export-option and privacy behavior must remain intact.

## Evidence read

- Repository instructions: `AGENTS.md` and `.agent/PLANS.md`; the historical plan `dev_logs/execplan_v5.0.2_ai_mode_export.md` and v5.0.12 plan/validation record.
- Read-only GitHub branch/release/compare/Actions queries independently confirmed main at `feee6b70135611123fa7566ce4dd9117b2e9c621`. Comparison from that commit to main was identical (zero commits/files). Latest release was [v5.0.12](https://github.com/lowestprime/google-ai-canvas-exporter/releases/tag/v5.0.12), published December 6, 2026 at 10:51:26 UTC. No intervening repository change was found at this checkpoint.
- The released userscript SHA-256 was `859f1227667b1798aa5daf0fd9179df1b8b76af1de5811c43e0c0f57df8bf543`. [Main CI run 47640394260](https://github.com/lowestprime/google-ai-canvas-exporter/actions/runs/47640394260) passed on the same main commit. Its prior release record reported 114 Node/JSDOM tests, three archived cases and 38 controlled Chromium assertions; these are historical v5.0.12 results, not validation of this repair.
- The report was independently read in the public discussion browser: comment 678273 was posted December 6, 2026 at 2:48 p.m. PST (22:48 UTC), edited at 2:49 p.m. PST. Its four reported symptoms match the current task. No new Google DOM capture or recorded Google navigation trace was supplied to establish which concrete transition/layout occurred in the reporter's session. Reading the public discussion is source retrieval, not live Google/userscript-manager validation.
- Source audit covers `deriveRouteKey()`, `reconcileRoute()`, `resetRouteState()`, `claimRouteEvidence()`, discovery/observer binding, `reconcileTargetState()`, review visibility scanning, anonymous turn identity, and `hydrateConversation()`.
- Independently retrieved [Chromium `TaskDetailsUpdated` primary test](https://chromium.googlesource.com/chromium/src/+/4238709bc0e7cdbb53b5bf3d52f72b783fcab841/chrome/browser/contextual_tasks/contextual_tasks_ui_unittest.cc) assigns `mtid` to the thread identifier and `mstk` to the turn identifier, then changes the latter while retaining the former. Four archived Google pages also have a `data-session-thread-id` equal to the saved URL's `mtid`; three contain a matching sidebar thread button. This supports the identity distinction, without claiming an observed replay of this reporter's session. The hash/equality-only capture summary is `dev_logs/validation_v5.0.13_route_identity_evidence.json`.
- Existing tests exercise replacement hosts, stale-route rejection, visible-message review, metadata updates and simple scroll hydration. They did not establish stable conversation continuation across state-token rotation or traversal of a scrollable descendant of the selected conversation host.

## Baseline behavior and reproductions

All reproductions in this section executed the exact released source above in synthetic JSDOM fixtures. The reproducible audit is `dev_logs/audit_v5.0.13_active_conversation.mjs`; its baseline output is `dev_logs/validation_v5.0.13_baseline.json`. They demonstrate code behavior under the stated inputs; they do not prove that the reporter's live page had those inputs.

### State-token change clears a continuing conversation

Start at an AI Mode URL with `mtid=same-thread&mstk=state-one`, capture one complete turn, then change only `mstk` to `state-two` and append a complete follow-up turn. Version 5.0.12 prioritizes `mstk` over `mtid` when building its route key. The route reset clears the cache and removes the button; the unchanged first turn still belongs to the old route in the weak ownership map, so the subsequent capture rejects it. The newly appended turn is accepted. Hydration then returns `{ partial: false, turns: 1 }` and the cache contains only the follow-up.

The observed intermediate fixture state was one cached turn/button, then zero cached turns/no normal button/review available, then one new cached turn/button. This mechanism is consistent with the reported last-turn/reload pattern, but actual Google token updates have not been independently recorded.

### Descendant viewport is never traversed

Place the visible last turn inside a scrollable descendant of `main[jsname="coFSxe"]`. The synthetic viewport has height 400, scroll height 2,000 and position 1,600; setting its position to zero mounts the earlier turn. Version 5.0.12 only searches the host and its ancestors for a scroll container. It selects the non-scrolling document instead, writes the inner viewport position zero times, leaves that position at 1,600, and reports `{ partial: false, turns: 1 }`.

This is a false-completion boundary when the actual conversation viewport is nested. Its relevance to the report remains conditional on the live layout.

### Open-panel reconciliation repeats expensive review work

With 50 unchanged cached turns and no quarantined roots, five calls to `reconcileTargetState()` made no style reads or clones when the panel was closed. With an open synthetic panel, the same calls made 1,500 `getComputedStyle()` calls and 1,000 clone operations. `refreshVisibleReviewAction()` unconditionally rebuilds all review candidates, including full prompt extraction and ancestor visibility checks. Every hydration batch reconciles the UI, so this work repeats during traversal.

These are deterministic operation counts from a synthetic DOM, not browser performance measurements. No live speed improvement or absolute latency claim follows from them.

### Hydration collapses equal anonymous turns

Mount two complete turns with identical prompts/responses and no stable ID or date. On the released source, a fresh `captureMountedTurns()` retains two turns, while a fresh `hydrateConversation()` returns `{ partial: false, turns: 1 }` on the same synthetic page. Hydration calls the snapshot path without the ordinary capture identity reservation context, so the second equal root can reuse the first root's alias.

### Additional audit boundaries

- Successful hydration is reused by route and cached-turn count only, which cannot detect same-count content/geometry changes.
- Programmatic hydration scrolls schedule ordinary discovery work in addition to explicit capture batches.
- A trailing 250 ms discovery debounce can postpone capture while relevant mutations continue without a quiet interval.
- Same-route host detachment currently resets all cached turns. A replacement host must distinguish confirmed continuation from uncertain/new ownership before retaining unmounted history.

The implementation should address reproducible boundaries in scope without weakening stale-route isolation merely to retain a button.

## Target behavior

1. Preserve the active conversation's cache, UI and in-flight work when sufficient continuity evidence establishes that mutable URL/state metadata belongs to the same conversation.
2. Clear or quarantine old evidence on genuine conversation switches, ordinary Search, empty AI Mode and ambiguous identity changes. Keep the explicit visible-message review for unresolved cases.
3. Traverse the viewport that actually contains mounted conversation messages, including nested scrolling, and restore the user's original position on completion, failure or cancellation.
4. Treat hydration completion/cache reuse as conditional on the observed conversation state. Avoid declaring a complete history when traversal was aborted, blocked or invalidated.
5. Keep distinct anonymous turns distinct during hydration, streaming and virtualized remounts; maintain message order and refreshed metadata.
6. Bound observer/review work during streaming and traversal. Optional diagnostics remain off by default and expose counts/flags only, with no conversation text, source, URLs or identifiers.
7. Retain v5.0.12's prompt/date repair and existing inline, side-panel and legacy canvas behavior.

## Implementation plan and ownership

- `userscript/Google_AI_Canvas_Exporter.user.js`: coordinate route/UI continuity and host ownership with hydration/scroll traversal changes; increment to v5.0.13 after the integrated behavior is ready. Route/UI and hydration work have separate owners, and neither may assume unreviewed stale roots belong to a new route.
- `test/`: add independent focused cases for active token changes, append/streaming behavior, genuine route switches, nested viewport traversal, anonymous equal turns, invalidated hydration and performance-related work bounds. Extend controlled Chromium coverage for production initialization when feasible.
- `dev_logs/execplan_v5.0.13_active_conversation_regressions.md`: keep this plan current. Update the required historical plan pointer without altering its earlier evidence.
- `README.md`, `dev_logs/CHANGELOG.md`, and a new `dev_logs/manual_validation_v5.0.13.md`: document the actual integrated behavior, exact tested source/hash and observed outcomes only after those facts are established.
- Preserve the dependency-free userscript, `@grant none`, local export choices and all evidence files. The pinned Playwright package remains a development-only dependency.
- Rollback is the released v5.0.12 source/tag. A patch must be generated against the pinned release base; changing documentation must not silently alter historical test counts or hashes.

## Validation and publication plan

Run the complete Node/JSDOM suite, focused new regressions, historical Markdown validator, syntax check and whitespace check. Compare new tests against the released source where practical to distinguish reproduced defects from new assertions. Retain failures and final results separately.

Run controlled Chromium fixtures through the repository's standard GitHub Actions workflow on the proposed release revision; record its exact commit, browser version, userscript hash, assertion count and intercepted-network result. Those pages use synthetic content in an isolated context. They do not validate Google's current server DOM, authenticated AI Mode, or userscript-manager injection.

Where an authenticated Google/userscript-manager session is unavailable, record that fact and provide concrete manual steps: continue a history-enabled and history-disabled conversation, send several follow-ups, reopen it, navigate between threads, export a long virtualized history, compare first/last turns and dates, verify code/citations/canvases, and repeat in Chrome and Firefox. Source retrieval from Greasy Fork is not a substitute for these checks.

After local checks and required CI pass, publish through the authorized GitHub/Greasy Fork workflow. Verify the remote main/release and site userscript version/hash, then send a fact-grounded report reply that distinguishes fixture evidence from unperformed live validation. No release result is claimed in this plan until verified.

## Progress log

- **December 6, 2026 (America/Los_Angeles), follow-up investigation:** current user authorized the complete repair/publication/reply task. Read-only remote audit found no commits after the published v5.0.12 main. Recreated local checkout after the transient workspace was cleared.
- **Baseline checkpoint:** reproduced state-token cache loss, descendant-scroll false completion and anonymous duplicate collapse during hydration against the exact released source. Counted avoidable open-panel review work. Shared findings with the route/UI, hydration and regression-test owners.
- **Implementation checkpoint:** coordinated source and regression work was ongoing; expanded counts, browser results and release identifiers were not yet available. Historical v5.0.12 counts were not used as v5.0.13 results.

- **Independent integration review:** a v5.0.13 worktree checkpoint repaired the three released-source reproductions. After the review-action guard landed, the identical 50-turn/five-reconciliation fixture changed from 1,500 style reads and 1,000 clone calls to zero of each. These are operation counts, not browser latency. A further changing-host fixture found false completion when the old outer scroll container stayed connected while a new nested viewport appeared; `validation_v5.0.13_host_change_checkpoint.json` records this pre-fix failure, and the hydration/test owners were notified. Final verification had not yet completed at that review checkpoint.

## 157-test local integration checkpoint

- Final userscript SHA-256: `3189190af383e9a985ba856e2493a1ecd26899453a6fcda435f3383c8213084a`; version **5.0.13**.
- Complete Node/JSDOM suite: **157/157 passed**, zero failed/canceled/skipped; 28.022 seconds. The 43 added cases comprise 37 active-conversation cases, three viewport-rebinding cases and three preference-upgrade cases.
- Repeated the source-pinned audit on this exact hash. State-token continuity retains both turns; nested scrolling captures both turns and restores position; changing viewport captures first/middle/last in order and restores both positions; equal anonymous turns remain separate. Normal open-panel review checks make zero style reads/clones in the defined 10/50-turn fixtures.
- The changing-viewport defect discovered during review is repaired with bounded rebinding before capture. Repeated replacements return partial status, and all three dedicated cases pass.
- Saved canvas deselections migrate from the exact current URL's legacy preference key; old settings remain available for rollback. Golden settings were generated through the released v5.0.12 panel, and all three upgrade cases pass. No conversation content is stored by migration.
- Syntax and whitespace checks passed at this checkpoint. The archive log was subsequently read directly and confirms **3/3 archived cases passed**. Chromium CI and publication had not yet been performed at that checkpoint. No live Google or userscript-manager test was performed.

## Follow-up review after the 157-test checkpoint

A new conversation host can appear inside the same scroll viewport after the sweep has reached the bottom. Tracking only the viewport object can then reuse the prior completion evidence and miss a newly mounted middle turn. The audit now reproduces this against released v5.0.12; `validation_v5.0.13_same_viewport_baseline.json` records the two-turn false-completion result. The repair must re-traverse that viewport for the new host and preserve chronological order.

A separate settings boundary concerns conversations first identified by a weak logical route. After stable `mtid` metadata appears, choices must also be recoverable by the stable identity after a page reload. The earlier legacy-upgrade cases did not prove that promotion/reload transition. Implementation and additional tests were in progress at this checkpoint; the later release-candidate section records the expanded gates and final hash. The earlier 157-test hash remains a historical integration checkpoint.

## Final local release-candidate checkpoint

- Source frozen at userscript SHA-256 `ec5e486a5c0574b52f3ee446b2a8c807feb9db008e3c3fb4e6f75ee46e44ea14`, version **5.0.13**.
- Complete Node/JSDOM suite: **162/162 passed**, zero failures/cancellations/skips, **28.309 seconds**. All **3/3 archived cases** passed on this revision. Source syntax and whitespace checks passed. Logs `gce-v5.0.13-release-local.tap` and `gce-v5.0.13-release-archived.log` were read directly.
- `validation_v5.0.13_release_candidate.json` retains the independent final-hash audit. The fifth case now captures first/middle/last after host replacement within the same viewport, performs six scroll writes and restores position 600. The other behavioral and operation-count cases still pass. Earlier JSONs, including the 157-test/hash-`3189190…` audit, remain unchanged as checkpoints.
- Six viewport/host cases verify bounded rebinding, same-viewport host refresh, chronological merging with retained unmounted history and restoration. Five preference cases verify the released-settings upgrade plus choices made before/after stable identity promotion surviving reload. Verified promotion eagerly migrates settings while preserving logical ownership for active work.
- This was the final local validation checkpoint, before controlled Chromium CI and external publication. The subsequent section records actual CI results. No authenticated Google or actual userscript-manager test was performed.

## Controlled Chromium and CI checkpoint — prepublication

- [Push run 47729292637](https://github.com/lowestprime/google-ai-canvas-exporter/actions/runs/47729292637) and [PR run 47729294210](https://github.com/lowestprime/google-ai-canvas-exporter/actions/runs/47729294210) both completed successfully on candidate `0589d0a423a02e8ec710bcf0d1f0d0f39b6a2ef6`, tree `e49df9bbb07618c8e182a408a37da15867cfa601`, in [PR #6](https://github.com/lowestprime/google-ai-canvas-exporter/pull/6). GitHub API results were independently rechecked.
- CI confirms **162/162 Node/JSDOM cases**, zero failed/canceled/skipped, **29.777 seconds**, and **3/3 archived capture cases**.
- Chromium **151.0.7922.34** passes **38/38** December assertions and **17/17** active-conversation assertions. Both browser JSONs identify userscript SHA-256 `ec5e486a5c0574b52f3ee446b2a8c807feb9db008e3c3fb4e6f75ee46e44ea14` and report no page/console errors or network-continued requests. Retained evidence: `chromium_v5.0.13_december.json` and `chromium_v5.0.13_active_followup.json`.
- Artifact `16020258209` was downloaded from the push run and verified with ZIP SHA-256 `745fb05eab9f3dc92d64a80756087d469f099006642ac1f343c81f10ad6a9298`. The archive contains exact TAP, archived-fixture and browser JSON/install logs.
- This update records actual prepublication validation; it does not change production source. The final merge/release, Greasy Fork source check and discussion-reply identifiers belong in the release's attached verification report and checksum manifest. No authenticated Google or actual userscript-manager verification is claimed.
