# Google AI Canvas Exporter v5.0.13 — active-conversation repair validation

**Validation:** **162/162 Node/JSDOM tests**, **3/3 archived capture checks**, **38/38 December Chromium assertions** and **17/17 active-conversation Chromium assertions passed**. Both browser runners used Chromium **151.0.7922.34** and userscript SHA-256 `ec5e486a5c0574b52f3ee446b2a8c807feb9db008e3c3fb4e6f75ee46e44ea14`, with no page/console errors. This report records the prepublication validation of candidate `0589d0a423a02e8ec710bcf0d1f0d0f39b6a2ef6`; final published-source checks are documented in the release artifacts described below.

**Prepared:** December 6, 2026 (America/Los_Angeles). Machine-generated audit timestamps use UTC and therefore show December 7. **Patch base:** `feee6b70135611123fa7566ce4dd9117b2e9c621`, the published v5.0.12 merge.

Authenticated Google AI Mode, actual userscript-manager injection and Firefox verification remain **not performed**. Reading the public report and running browser fixtures do not establish those results.

## 1. Report, repository and primary evidence

The [new report](https://greasyfork.org/en/scripts/572688-google-ai-canvas-exporter/discussions/339322#comment-678273) was independently read in the browser. It was posted December 6 at **2:48 p.m. PST**, edited at **2:49 p.m. PST**. The reporter describes button flicker/disappearance during active exchanges, only the last turn being hydrated, reloading restoring the expected export, and slower hydration. They report that timestamps are now correct. No new saved Google DOM or navigation recording accompanies the report.

Read-only GitHub checks found main unchanged at the patch base above, with zero intervening commits/files. The latest release was [v5.0.12](https://github.com/lowestprime/google-ai-canvas-exporter/releases/tag/v5.0.12), published December 6 at 10:51:26 UTC. Its userscript SHA-256 was `859f1227667b1798aa5daf0fd9179df1b8b76af1de5811c43e0c0f57df8bf543`; [main CI](https://github.com/lowestprime/google-ai-canvas-exporter/actions/runs/47640394260) passed on that revision. These observations describe the investigation's starting point.

The distinction between thread and turn metadata has primary-source support. Chromium's [`TaskDetailsUpdated` test](https://chromium.googlesource.com/chromium/src/+/4238709bc0e7cdbb53b5bf3d52f72b783fcab841/chrome/browser/contextual_tasks/contextual_tasks_ui_unittest.cc) maps `mtid` to the thread identifier and `mstk` to the turn identifier, then updates the turn while retaining the thread and task. Four archived Google pages independently have `data-session-thread-id` equal to the saved URL's `mtid`; three also include a matching sidebar button. None of those matching buttons has a selection flag recognized by the old selector. The [hash/equality-only evidence record](validation_v5.0.13_route_identity_evidence.json) includes the marker's scoped location and omits conversation text, complete URLs and identifier values.

This evidence supports the repair's identity model. It does not prove the exact DOM/transition sequence in the reporter's current session. Hidden session markers and old sidebar selections can remain mounted during navigation, so neither is accepted without the route/ownership guards.

The current user instruction explicitly authorizes investigation, repair, validation, GitHub/Greasy Fork publication and a reply. The original local-only instruction describes the initial v5.0.12 checkpoint and is no longer the active publication scope.

## 2. Reproduced defects and repaired behavior

The reproducible [audit runner](audit_v5.0.13_active_conversation.mjs) reads either a pinned Git revision or the current userscript. The [released-source results](validation_v5.0.13_baseline.json), [same-viewport baseline](validation_v5.0.13_same_viewport_baseline.json) and [release-candidate results](validation_v5.0.13_release_candidate.json) record the exact source hash, runtime and observations. The [earlier 157-test integration audit](validation_v5.0.13_after.json) remains a separate checkpoint. These are synthetic JSDOM fixtures, not browser or live Google tests.

| Boundary | Released v5.0.12 result | Repaired fixture behavior |
|---|---|---|
| Same `mtid`, changed `mstk`, appended follow-up | Cache cleared; first turn rejected as old-route evidence; button disappeared and returned with only the follow-up; hydration reported one complete turn | Keeps the original button/history and exports both turns |
| Scrollable viewport inside the chosen host | Inner viewport received zero scroll writes; only the visible last turn was exported while completion was reported | Traverses the inner viewport, retains first/last turns and restores its position |
| Viewport changes during the sweep while the old outer container remains connected | New inner viewport received zero writes; first/last remained while a middle turn was missed | Rebinds to the new viewport, captures first/middle/last in order and restores both connected positions |
| Host changes at the bottom while the scroll viewport remains the same | Completion reported with first/last only; middle turn missed | Restarts that viewport; captures first/middle/last in order, then restores position 600 |
| Two equal anonymous turns first encountered through hydration | Ordinary capture retained two; hydration collapsed them to one | Both capture paths retain two separate turns |
| Review control checks with no quarantined roots | Repeated full prompt cloning and ancestor style reads on every open-panel reconciliation | Uses a cheap ownership check before the full review path |

### Conversation lifecycle and ownership

The route model distinguishes a persistent thread identity from changing turn/query metadata. A URL `mtid` takes precedence over a stale sidebar selection. Confirmed in-place metadata updates and follow-ups retain the logical conversation key, cached turns, button and ongoing hydration. Where strong identity is absent, continuation requires constrained evidence from the current host and retained content; arbitrary URL changes cannot adopt unchanged old-route messages.

A confirmed same-thread host replacement preserves captured history, immediately captures the replacement and rebinds observers. Brief empty mounting and hidden retained hosts are covered separately from navigation to another conversation. Ordinary Search, empty AI Mode and genuine thread switches remove or isolate the prior export state. Unresolved transitions keep the existing local visible-message review, whose confirmation still checks the route, content and relevant DOM roots.

### Hydration and ordering

Viewport selection walks conversation-turn ancestors as well as host ancestors. It prefers the innermost scrollable candidate covering the greatest number of mounted turns. Each sweep rechecks the selected viewport before capturing a batch. The repair tracks the conversation host independently: a new host inside the same viewport invalidates the previous bottom-of-history result and triggers a new traversal. A new viewport is rewound and traversed before its initially visible last turn can distort ordering. Viewport changes are bounded; repeated replacements return an explicit partial result.

On a restarted sweep, ordering merges the newly traversed sequence with retained cached history, so earlier unmounted turns are preserved while newly discovered middle turns appear in the right place. Snapshots use the same anonymous identity reservations in ordinary capture and hydration. The script refreshes mounted response/date content before considering cached completion. Reuse also requires unchanged conversation revision, scroll root and viewport extent. Streaming, unmounted content, navigation and safety limits are not memoized as successful completion. Saved positions are restored for connected viewports in the continuing conversation; canceled old work does not move a newly selected conversation.

### Work reduction

Five open-panel reconciliations with 50 unchanged turns and no quarantined roots caused **1,500 `getComputedStyle()` calls and 1,000 `cloneNode()` calls** in v5.0.12. The same integration audit measured **zero of either operation** after the ownership precheck. A ten-turn fixture changed from 300 style reads/200 clones to zero. The closed-panel fixture was already zero and remains zero.

These numbers measure one defined DOM operation path. They are not total execution time, a live-browser speed comparison, or a promise that every Google page hydrates faster. Discovery schedules one pending batch instead of restarting its delay with every incoming mutation. Hydration avoids redundant ordinary scroll discovery, keeps mutation waits bounded, and uses explicit partial outcomes when content does not settle.

### Compatibility and diagnostics

Headingless/localized prompts, authored dates inside prompt text, one metadata date per turn, citations, code fences, canvas extraction and general export options remain covered. The userscript stays dependency-free with its existing grants. No diagnostic content storage or upload is added.

Five preference cases cover upgrade and identity promotion. Three use golden settings generated through the exact released v5.0.12 panel controls: deselections/global options survive migration, a later turn-token change and reload retain the selection, and an unrelated thread does not inherit the canvas choice. Two further cases make a deselection before or after a verified weak-to-`mtid` promotion, then reload a fresh page. Verified promotion eagerly migrates settings to the stable preference identity while retaining the logical ownership identity used by the active conversation. Old records remain available for rollback; only settings and hashed keys are stored, with no conversation content.

## 3. Validation results and limits

| Check | Current result |
|---|---|
| Source-pinned behavioral and operation-count audit | **Passed on the final local hash**; all five behavioral boundaries repaired, normal open-panel review work reduced to zero measured style reads/clones |
| Viewport/host-replacement cases | **6/6 passed**, included in the complete suite: three viewport-migration cases and three same-viewport host-refresh/order cases |
| Complete Node/JSDOM suite | **162/162 passed locally and in CI**; 0 failed/canceled/skipped. Local: 28.309 seconds; CI: 29.777 seconds |
| Historical capture validator | **3/3 passed locally and in CI**: two five-turn captures and one two-prompt/two-response/one-canvas capture |
| Syntax and whitespace | **Passed** on the final source and local working tree |
| Canvas preference upgrade compatibility | **5/5 passed**, included in the 162-test total |
| Local Chromium launch/install | **Blocked before browser validation**: system wrapper lacked its browser; standard Playwright install was blocked by network access. Zero local browser assertions claimed. |
| Controlled Chromium: original December runner | **38/38 passed**, Chromium **151.0.7922.34**; [retained JSON](chromium_v5.0.13_december.json) |
| Controlled Chromium: new active-conversation runner | **17/17 passed**, Chromium **151.0.7922.34**; [retained JSON](chromium_v5.0.13_active_followup.json) |
| Final tested userscript SHA-256 | `ec5e486a5c0574b52f3ee446b2a8c807feb9db008e3c3fb4e6f75ee46e44ea14` |
| Authenticated live Google + Chrome/userscript manager | **Not performed** |
| Firefox/userscript manager | **Not performed** |
| Final release/Greasy Fork published-source verification | Recorded separately in the release verification report and checksum manifest; see Section 7 |

The final 162-test suite retains the previous 114 cases and adds 37 active-conversation cases, three viewport-migration cases, three same-viewport host-refresh cases and five preference cases. The earlier 157-test/hash-`3189190…` result remains a historical integration checkpoint, not the final source result. The original v5.0.12 record remains [separate](manual_validation_v5.0.12.md), including its 88-test initial checkpoint, final 114-test suite, 38 Chromium assertions and actual source hash. The in-progress host-change failure is retained in [its checkpoint record](validation_v5.0.13_host_change_checkpoint.json); later passing results do not rewrite that finding. The separate same-viewport/changed-host failure is preserved in [its released-source baseline](validation_v5.0.13_same_viewport_baseline.json).

### Recorded GitHub Actions evidence

Both the [push run](https://github.com/lowestprime/google-ai-canvas-exporter/actions/runs/47729292637) and [PR run](https://github.com/lowestprime/google-ai-canvas-exporter/actions/runs/47729294210) completed successfully for [PR #6](https://github.com/lowestprime/google-ai-canvas-exporter/pull/6), candidate commit `0589d0a423a02e8ec710bcf0d1f0d0f39b6a2ef6` and tree `e49df9bbb07618c8e182a408a37da15867cfa601`. Their completed/success states and tested commit were independently rechecked through the GitHub API.

The push-run artifact, ID `16020258209`, was downloaded as `github-actions-47729292637.zip`; its verified SHA-256 is `745fb05eab9f3dc92d64a80756087d469f099006642ac1f343c81f10ad6a9298`. Its TAP log confirms 162 passes, zero failures/cancellations/skips and 29.777 seconds; its archive log confirms all three capture cases. Both retained browser JSONs identify the exact userscript hash above. They record zero uncaught page errors, zero console errors and zero requests continued to the network. The December runner fulfilled one synthetic navigation locally; the active-conversation runner fulfilled three. Neither accessed a user session.

The two runner results total 55 named assertions, while remaining separate records with different coverage. The December runner covers prompt/date cleanup, downloads, off-target gating and visible-review isolation. The active-conversation runner covers repeated turn-token updates without button removal, retained history, same-thread remounts, genuine thread switches, nested virtualized scrolling/order/restoration and canceling an in-progress download.

Both Chromium runners use production initialization in a new isolated browser context with synthetic Google URLs fulfilled from local fixture bytes. Other requests are intercepted/aborted, and service workers are blocked. They do not use a Google account or an installed userscript manager. Injection after fixture load also does not prove manager-specific document-start or isolated-world behavior. Each retained JSON records the actual browser version, source hash, named assertions and errors; these are the results reported above.

## 4. Reproduce the checks

Use the release source/tag once published, or the exact proposed commit recorded by CI. The locked development dependencies include Playwright; the distributed userscript does not depend on it.

```bash
npm ci --ignore-scripts
node --check userscript/Google_AI_Canvas_Exporter.user.js
npm test
npm run test:fixtures
node dev_logs/audit_v5.0.13_active_conversation.mjs --ref feee6b70135611123fa7566ce4dd9117b2e9c621 --output baseline-audit.json
node dev_logs/audit_v5.0.13_active_conversation.mjs --output repaired-audit.json
npx --no-install playwright install --with-deps chromium
npm run --silent test:chromium > chromium-fixtures.json
npm run --silent test:chromium:active > chromium-active-fixtures.json
git diff --check
```

A browser-install failure is a setup failure, not a browser pass. The [GitHub Actions workflow](../.github/workflows/validate.yml) runs both runners and retains TAP, archive-fixture, installation and browser JSON logs with read-only repository permissions. See [CI instructions](ci_validation.md).

## 5. Remaining live verification

Install one v5.0.13 copy with the existing name/namespace, disable duplicate copies, and reload Google AI Mode once to activate the update. Then exercise the following without reloading between each follow-up.

| Scenario | Manual check |
|---|---|
| Active conversation, history enabled | Send several follow-ups; confirm the existing button stays available and the Markdown contains the first and last prompts/responses in order |
| Active conversation, history disabled | Repeat with no selected history entry; capture any missing-button/last-turn-only behavior without sharing private message text |
| Long conversation | Open/export while near the bottom, verify an earlier distinctive turn and the final turn, then check the scroll position is restored |
| Reopen and switch threads | Reopen an existing conversation; switch to a different conversation, then back; confirm no old-thread messages appear in the other export |
| Streaming and remounting | Open the panel during a reply and after it finishes; check that partial status is honest and reopening refreshes the completed response |
| Dates and Markdown | Compare Turn dates on/off; authored dates in prompts and code must remain, metadata dates must not duplicate, and code/citations must retain formatting |
| Canvas/preferences upgrade | Before upgrading, deselect one canvas in a thread; after upgrade/reload, verify that choice and general export checkboxes are retained; compare inline/side/legacy canvas export |
| Chrome and Firefox managers | Repeat the applicable cases in the actual manager/browser combination; record injection restrictions separately from extraction/hydration results |

No live replay is claimed until these actions actually run in a recorded Google/userscript-manager session.

## 6. Optional source-free diagnostic report

Diagnostics ship disabled. To collect only the exporter's fixed counters and state flags:

1. In the installed userscript, change `const DEBUG = false;` to `const DEBUG = true;`, save and reload.
2. Reproduce the problem, then select the top-page userscript execution context in the developer console if the manager isolates globals.
3. Run `JSON.stringify(__GCE_DEBUG__.report(), null, 2)` and share only its returned JSON if needed.
4. Set `DEBUG` back to `false` and reload when finished.

The report contains version, counts and state flags. It excludes prompts/responses, DOM, titles, URLs, dates, thread identifiers, source hashes and exception strings. It is not automatically uploaded or persisted. A screenshot of a private conversation, copied full page, or complete export is unnecessary for this report.

## 7. Publication verification record

This repository report records prepublication validation of candidate `0589d0a423a02e8ec710bcf0d1f0d0f39b6a2ef6` and the userscript hash above. It does not treat a later documentation-only commit as a different tested userscript.

For the final merge/release commit, release assets and checksums, published Greasy Fork version/source verification and discussion-reply URL, consult the verification report and checksum manifest attached to the v5.0.13 release in [GitHub Releases](https://github.com/lowestprime/google-ai-canvas-exporter/releases). Those artifacts identify the published bytes and external actions separately from this prepublication test record. The implementation and evidence history is maintained in [the v5.0.13 plan](execplan_v5.0.13_active_conversation_regressions.md).
