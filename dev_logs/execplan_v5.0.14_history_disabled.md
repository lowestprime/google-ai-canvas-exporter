# ExecPlan: v5.0.14 history-disabled conversation regression

## Purpose and observable outcome

Repair the December 7 report that v5.0.13 retains only one of two (also one of sixteen) active conversation turns when Google AI Mode conversation history is disabled. Preserve the existing button, panel, dates, Markdown, canvas export, and real-navigation isolation. Publish a validated userscript, complete patch, reproducible evidence, and an accurate reply to the reporter. The user explicitly authorized GitHub and Greasy Fork publication and the discussion reply.

## Evidence and baseline

- Current remote main and latest release checked December 10, 2026: `994d49728d5c894e6e2283cc621ae8d2bebce6ee`, v5.0.13.
- Released userscript SHA-256: `ec5e486a5c0574b52f3ee446b2a8c807feb9db008e3c3fb4e6f75ee46e44ea14`.
- [December 7 report](https://greasyfork.org/en/scripts/572688-google-ai-canvas-exporter/discussions/339322#comment-678384), independently checked in the public discussion and its emailed notification. Chromium 150.0.7871.250, ScriptCat Beta 1.5.0.1600, history disabled. Reported counters include five route resets and four button creations, but do not identify which navigation operations occurred. Public page time and email delivery time differ by about five minutes; no exact event sequence is inferred from either.
- Repository instructions: `AGENTS.md`, `.agent/PLANS.md`; earlier execution/validation records and existing automated tests remain intact.
- Primary areas: `readRouteIdentity`, `deriveRouteKey`, `ownedContinuation`, pending continuity, `reconcileRoute`, history hooks, observer discovery, cache identity reservation, and default-off diagnostic report.

## Current behavior and working hypotheses

The v5.0.13 weak-identity continuity logic treats `replaceState` specially. With no stable URL/sidebar thread ID, the same DOM append can be classified differently when the URL update arrives through `pushState`, polling, or after the new turn has already been cached. The reported counters are consistent with repeated resets but are not a reproduction. Root-cause claims will be tied to executable before/after cases, and manager-specific explanations will remain qualified unless directly verified.

## Target behavior

1. Retain all captured turns for verified same-conversation follow-ups without requiring saved conversation history or a particular userscript execution world.
2. Keep the button and open panel stable across verified updates and rendering transitions; recognize supported host replacement without inheriting unrelated content.
3. Preserve duplicate prompts as separate turns, refresh streaming responses and date metadata, and never invent absent dates.
4. Keep new conversations, conflicting stable IDs, back/forward navigation, ordinary Search, and empty AI home isolated. Ambiguous content must remain explicit rather than silently merged.
5. Keep optional diagnostics content-free: fixed names, bounded counts, booleans only; no prompts, URLs, identifiers, hashes, storage, or automatic upload.
6. Preserve all existing inline, side, and legacy canvas and preference behavior.

## Implementation and responsibility plan

- Production owner: lifecycle review/repair agent edits only `userscript/Google_AI_Canvas_Exporter.user.js`.
- Regression owner: independent tests reproduce the released failure and add source-pinned Node/JSDOM and production-initialization browser cases.
- Independent investigation: ScriptCat primary source/docs, navigation isolation review, and recommendations without attributing unproven manager bugs.
- Integration owner: root maintains this plan, existing parent plan, README/changelog, test workflow, evidence, review, versioning and publication.
- No new runtime dependency, privileged grant, or network transport is planned. Preserve prior evidence and generated historical files.

## Validation plan

- First pin the released source and reproduce relevant failures, including two and sixteen turns and both DOM-first and URL-first updates.
- Exercise changing query/turn tokens with absent stable IDs, wrapped/unwrapped history calls, response streaming, host/root replacement, repeated prompts, dates, and deliberate navigation separation.
- Run all Node/JSDOM tests, existing archived capture validator, userscript and runner syntax checks, and `git diff --check`.
- Run controlled Chromium with the verbatim production script, actual UI/download actions, isolated synthetic pages, and all outbound fixture requests intercepted or blocked. Run existing December and active-conversation browser suites too.
- Verify privacy instrumentation against sentinel content and capture aggregate operation/timing evidence only where it answers a concrete risk.
- Distinguish controlled fixture execution, live DOM inspection, and real userscript-manager installation. The previous browser cannot install/manage extensions or inject arbitrary code through its read-only page evaluation surface. Do not bypass that boundary or export private conversation HTML. Targeted read-only live observations may still be useful.
- Publish only after passing concrete gates; verify remote commit, CI, Greasy Fork source/version, release assets and posted reply.

## Progress log

- **2026-12-10 (America/Los_Angeles):** Restored a clean checkout from current remote main and created `codex/v5.0.14-history-disabled`. Confirmed the December 7 comment is the latest public reply and the signed-in author session is available. Installed locked test dependencies; started the existing baseline suite. Independent reproduction, production repair, and manager-source review are running in parallel.
- **2026-12-10 (America/Los_Angeles), implementation:** All 162 existing tests passed on released v5.0.13, while the final new history-disabled matrix failed 17/27 and response-refresh matrix failed 5/5. Repaired method-independent retained-node continuation, immutable prompt-frontier evidence, repeated/recycled render identities, explicit navigation and canvas isolation, session conflicts, early guarded hooks and complete response/markup refresh. Added default-off content-free diagnostics without new grants or runtime dependencies.
- **2026-12-10 (America/Los_Angeles), integration:** Independent review identified additional leading-root, streaming, corrected-date and canvas-boundary cases; all were repaired and preserved as tests. The complete suite caught one prompt-only correction compatibility defect, subsequently fixed. A second run exposed a fixed 900 ms completion assertion; changed that test to wait for the observed hydration state with a five-second bound, preserving its original content/completion assertions. Final source `515f4f55810941ee87d99325f1a22df6289c61a891dff286f0a0d5d1cabacf34` passes 195/195 Node tests, 3/3 archived captures, 6/6 independent navigation checks and 8/8 boundary checks. Syntax and diff checks pass.
- **2026-12-10 (America/Los_Angeles), live boundary:** Confirmed the separate Temporary thread view uses an embedded `veil.goog` origin; exited without submitting prompts or changing account settings. It is not the reporter's ordinary history-disabled thread. Live manager installation/execution remains unavailable through the allowed browser surface. The local Chromium binary is absent and the standard Playwright download was blocked; use the repository's existing hosted CI for controlled real-Chromium execution.
- **2026-12-10 (America/Los_Angeles), hosted validation:** Created source commit `b704adc77ce6d452530bf56ab540624685aff9a4` with a Git tree identical to the locally staged tree, then opened PR #7. Push run `48650191148` and PR run `48650302269` passed all gates. Retained all three JSON reports from the push job: 38/38 + 17/17 + 22/22 assertions on Chromium 151.0.7922.34, the frozen userscript hash, no page/console errors and no intercepted requests continued externally. Retained local negative controls and intermediate failures without deleting or compressing originals. Final evidence/documentation integration does not alter production source.

## Results, decisions, and remaining boundaries

Production implementation, local validation and all three hosted Chromium gates are complete. The final evidence/documentation commit will pass CI before merge/publication. Source-matched publication and the posted-reply receipt will be recorded after those actions occur. No controlled result is a claim that the reporter's exact live browser/manager environment has been replayed.
