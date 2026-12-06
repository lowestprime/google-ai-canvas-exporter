# Google AI Canvas Exporter v5.0.12 — repair and release validation

**Validation:** **114/114 Node/JSDOM tests**, **3/3 historical capture checks**, and **38/38 controlled Chromium assertions** passed. The tested userscript SHA-256 is `859f1227667b1798aa5daf0fd9179df1b8b76af1de5811c43e0c0f57df8bf543`. Authenticated Google AI Mode and actual Chrome/Firefox userscript-manager verification remain **not performed**.

**Prepared:** December 6, 2026 (America/Los_Angeles). **Patch base:** `f60bfdca7bb7e3b4e2dc3e871cfb3ba73b3a8af7`. The earlier 88-test run and source hash belong to the initial local-only checkpoint described below; they are not final results for the expanded release revision.

## 1. Repository and report evidence

At the initial December 6 inspection, [repository](https://github.com/lowestprime/google-ai-canvas-exporter) main was the requested September 28 commit, version 5.0.11. Both other v5.0.11 development branches had the same userscript blob (`947e895269a8f38c4b312162100260d57c312e93`), and read-only API checks found no open PRs, tags or GitHub releases. Those observations describe that checkpoint, not remote state after publication work begins.

The user initially requested local repair without remote modification. After the initial repair/test deliverable, the user explicitly authorized publication and a Greasy Fork response. Publication is tracked through [PR #5](https://github.com/lowestprime/google-ai-canvas-exporter/pull/5), GitHub Releases and the Greasy Fork version history/discussion.

The public [discussion](https://greasyfork.org/en/scripts/572688-google-ai-canvas-exporter/discussions/339322) was read in a browser after direct retrieval failed:

| Report | Evidence |
|---|---|
| [December 4, 6:59 a.m. PST](https://greasyfork.org/en/scripts/572688-google-ai-canvas-exporter/discussions/339322#comment-678040) | Intermittent dates; export button missing after reopening existing conversations but appearing with new conversations/replies; AI history disabled; optional debug flag requested. |
| [December 5, 2:52 p.m. PST](https://greasyfork.org/en/scripts/572688-google-ai-canvas-exporter/discussions/339322#comment-678186) | Reporter identifies removed prompt heading role and suggests cloning prompt text. |
| [December 5, 3:22 p.m. PST](https://greasyfork.org/en/scripts/572688-google-ai-canvas-exporter/discussions/339322#comment-678187) | Reporter observes duplicate timestamps after that workaround. |

These comments contain no December DOM capture or explicit installed-version/browser-manager identifier. Public-report browser access is source retrieval, not live Google verification. The intermittent date problem predates the newest missing-button report; one common cause is not established.

## 2. Diagnosed defects and implemented changes

### Prompt extraction and duplicate timestamps

The baseline classic path looks for `[role="heading"]`, then an English Copy label. Its mixed path directly reads text. Legacy extraction already removes timestamp elements, but the other branches do not share that cleaning. A broad clone restores prompt text while also copying date metadata that Markdown renders separately.

`readPromptText()` now sanitizes cloned nodes through shared selectors. Heading, mixed, container-fallback and legacy branches use it. The modern fallback works without heading roles or an English copy label. Hidden preferred fragments cannot override visible prompt text. Buttons, metadata, hidden UI and nested response/turn containers are removed from clones; the live DOM is unchanged. Date-looking authored text is not removed with a regex.

Follow-up release tests reject generic control labels such as `Copy prompt`, `Copy text`, `Copy message`, `Copy to clipboard`, `Copy link` and `Copy response` when no real prompt text exists. Informative legacy labels remain a fallback, and a literal visible prompt such as `prompt` is preserved.

### Turn dates, cache refresh and anonymous identity

`extractTurnDate(segmentRoot, promptElement)` searches bounded prompt wrappers and the owning segment, stopping before a shared host or another prompt. It prefers nested machine `datetime` values over enclosing display labels. Response prose, code, source asides and canvas content are excluded from metadata lookup. Display-only labels remain unchanged; missing dates and timezones are never invented.

Snapshots include prompt/date metadata in cache invalidation. Metadata changes and removal update the same turn. Anonymous turns retain in-memory node identity and content aliases through remounts and streamed responses. The follow-up identity reservation pass keeps separate simultaneously mounted turns distinct even when their text and timestamps are equal or their dates are missing. An earlier duplicate inserted before an existing node cannot steal its identity; recycled nodes leave earlier genuine turns discoverable. All aliases clear with the route cache.

### Reopening, observers and route isolation

`ensureFAB()` checks whether its button is connected and restores missing styles. The 500 ms watchdog immediately recaptures an already-populated replacement conversation host and rebinds observation without waiting for another reply.

Discovery recognizes standalone prompt/response roots, child removals and targeted metadata changes. Deferred work carries route/generation guards; obsolete work and disconnected queued roots are ignored. Persisted `pageshow` events reconcile BFCache returns. Ordinary Search and empty AI Mode remain inactive.

Weak node ownership prevents unchanged old-route text or canvas source from entering a new route's export. New nodes, substantive rewrites and returns to the original owning route remain eligible. Timestamp-only changes cannot falsely establish a new conversation. Same-route virtualization retains valid detached turns.

### Explicit recovery for uncertain navigation

Some navigation sequences expose complete messages before Google updates URL/sidebar identity. Those messages can then have uncertain ownership even though they are the conversation the user intends to export. When normal export is unavailable for this reason, a separate **Review visible conversation** control offers an in-page, read-only Markdown preview.

The preview includes only currently loaded, visible text messages. It excludes earlier unmounted cached history and canvases. **Cancel** leaves uncertain ownership unchanged. **Use these messages** rechecks the route, preview content and relevant DOM identities before enabling the reviewed messages and opening the normal export panel. Changed content, replaced nodes or navigation invalidate stale confirmation. The review does not transfer old cached history or canvas ownership; hidden/unreviewed roots must not be adopted by confirmation.

The recovery action does not upload content or persist a new setting. It is separate from source-free diagnostics: the review intentionally shows the user's own messages locally so the user can assess them. Fourteen navigation/recovery tests cover these scope guards, observer races, and the later-visible review action.

### Optional diagnostics

The script ships with `const DEBUG = false;`. Prior title/host/content-length logging is replaced with fixed opt-in event counters. Enabling it exposes a frozen `__GCE_DEBUG__.report()` function and one fixed banner.

The report includes version, fixed event counters, and flags/counts for route eligibility, connected host/observer/FAB, cached and dated turns, canvases, pending roots and hydration. It excludes conversation text, DOM, titles, URLs, thread identifiers, timestamps, source hashes and exception strings. Reports are defensive copies. Counters describe observations, not unique turns. Diagnostics add no network requests, storage, grants or production dependencies; existing export preferences remain separate.

## 3. Validation results and boundaries

### Initial local-only checkpoint — December 6, 2026

Main was rechecked at **1:03 a.m. PST**. The corrected-source SHA-256 at this checkpoint was `57c484f1564d47152df680ba1840fffc093fb68257d59ccc6566ffc7e022a737`. No remote write/publication was performed during that initial task.

| Check | Initial result | Meaning |
|---|---|---|
| Unmodified v5.0.11 suite | 40/40 passed | Baseline functionality/test environment |
| Initial 25 extraction/date cases on original v5.0.11 | 7 passed / 18 failed | Reproduced original extraction/date gaps |
| Initial 10 lifecycle cases on original v5.0.11 | 2 passed / 8 failed | Reproduced UI, replacement-host, discovery and metadata defects |
| Initial repaired extraction/date suite | 25/25 passed | Shared cleanup, locality, toggles, metadata and anonymous remount coverage |
| Initial repaired lifecycle suite | 18/18 passed | Reopening, stale work, virtualization and text/canvas ownership |
| Initial privacy suite | 5/5 passed | Default-off behavior, restricted output and covered I/O paths |
| Retained existing suite | 40/40 passed | Original Markdown, canvas, preferences, hydration and route coverage |
| Initial combined Node/JSDOM run | **88/88 passed; 0 failed; 0 skipped** | Initial repair revision only |
| Historical Markdown validator | **3/3 passed** | Two five-turn captures; one mixed capture with two prompts, two responses and one canvas |
| Initial syntax/whitespace/patch reconstruction | Passed | Parsed and reconstructed the initial changed files byte-for-byte |
| Local Chromium fixture attempt | **BLOCKED; 0 assertions** | Missing browser; standard official download returned HTTP 403 |

All 88 tests were JSDOM tests, including production-initialization/timer/observer cases. The archived pages were historical captures, not December captures. Zero network counters from the blocked browser launch are not evidence that browser isolation executed successfully.

### Current expanded release revision

The release adds 12 anonymous-identity/generic-Copy cases and 14 navigation/recovery-review cases, including subsequent review fixes. Do not reuse the initial count or hash for this revision.

| Check | Current result |
|---|---|
| Final combined Node/JSDOM suite | **114/114 passed; 0 failed; 0 skipped** |
| Final archive validator, syntax and whitespace checks | **3/3 archived cases passed; syntax and whitespace passed** |
| Final patch reconstruction | Recorded in release-kit `patch-verification.json` |
| Pinned test dependency/lock installation | Passed locally; independent clean `npm ci --ignore-scripts` installed Playwright 1.62.1 |
| CI workflow YAML/permissions/shell checks | Passed locally |
| GitHub Actions run URL and commit | [Passing PR run](https://github.com/lowestprime/google-ai-canvas-exporter/actions/runs/47639661974), source commit `1471e7c07e433b1a90903f7369a8c54887595eff` |
| Controlled Chromium fixture assertions/browser version | **38/38 passed**; Chromium **151.0.7922.34**, Node **v24.22.3**, Playwright **1.62.1** |
| Final tested userscript SHA-256 | `859f1227667b1798aa5daf0fd9179df1b8b76af1de5811c43e0c0f57df8bf543` |
| Authenticated Google AI Mode and actual Chrome/userscript manager | **NOT PERFORMED** |
| Actual Firefox userscript manager | **NOT PERFORMED** |

The [validation workflow](../.github/workflows/validate.yml) uses Node 24, locked test dependencies and an explicit Chromium install. It keeps TAP, historical-fixture, browser-install and JSON results as artifacts even when checks fail. The browser runner records its actual source hash/browser version and executes production initialization on locally fulfilled synthetic pages in a fresh context. Context requests are locally fulfilled or aborted; no Google account is used. This is controlled **fixture-browser verification**, not live Google or userscript-manager testing. See [CI instructions](ci_validation.md).

The retained semantic-route test supplies replacement content before expecting normal export on a new route. Unchanged old-route content cannot silently become exportable merely because the URL changes. Version assertions reflect v5.0.12; existing behavior remains covered alongside added boundaries.

## 4. Install and reproduce

Keep a backup of the installed version and one enabled copy of the corrected userscript with the same name/namespace. Install the verified v5.0.12 release file or replace the installed script with that complete file, then reload Google AI Mode. DEBUG defaults off.

To review the complete patch against the original base:

```bash
git clone https://github.com/lowestprime/google-ai-canvas-exporter.git google-ai-canvas-exporter-review
cd google-ai-canvas-exporter-review
git switch --detach f60bfdca7bb7e3b4e2dc3e871cfb3ba73b3a8af7
git apply --check ../Google_AI_Canvas_Exporter_v5.0.12.patch
git apply ../Google_AI_Canvas_Exporter_v5.0.12.patch
npm ci --ignore-scripts
npm test
npm run test:fixtures
node --check userscript/Google_AI_Canvas_Exporter.user.js
git diff --check
```

The patch references the repository's original fixtures and adds no production dependency. Playwright is now an exact development dependency in the lockfile; no separate unpinned npm install is needed:

```bash
npx --no-install playwright install --with-deps chromium
npm run --silent test:chromium > chromium-fixtures.json
```

Alternatively set `CHROMIUM_EXECUTABLE` to a compatible installed executable. A browser setup/download failure is not a passing browser test. The controlled runner does not sign into Google and does not replace the live checklist.

## 5. Remaining live checks

Use Chrome/Chromium with the normal userscript manager and separately Firefox. Record browser, manager and installed-script versions and whether AI history is disabled. Use a non-sensitive conversation.

1. Reload an existing history-off conversation with one corrected script enabled. Confirm exactly one normal export button appears after content mounts, without sending a reply.
2. Navigate among conversations and use Back/Forward, new conversations and browser restart. Verify previews belong to the displayed thread. If **Review visible conversation** appears, verify its limited preview, Cancel, and explicit confirmation; change content or navigate while it is open to check stale confirmation rejection. Never confirm a preview belonging to a different thread.
3. Export headingless/multiline prompts and prompts with authored dates/times. Check full prompt text, no copied controls, and a non-English UI where available. Verify generic copy labels alone do not fabricate prompts.
4. Toggle Turn dates. Each metadata date must match its own turn; only metadata disappears when disabled. Prompt/response/code dates remain. Missing metadata stays missing.
5. Let a reply finish streaming, refresh preview, and scroll virtualized history. Verify updated metadata does not duplicate a turn and separately mounted identical turns remain separate. Check ordering and hydration completion/partial status.
6. Exercise available inline, side-panel and legacy canvases. Check selections, downloaded behavior and route isolation. Recovery review must not adopt old canvas source; current verified canvases follow normal export checks. Authored CDN dependencies may still require network access.
7. Open ordinary Search and empty AI Mode. Confirm no export/recovery button, panel or styles. Return to a real thread and verify recovery.
8. For diagnostics, set DEBUG true, reload, reproduce, then run `JSON.stringify(__GCE_DEBUG__.report(), null, 2)` in the userscript's top-page console context. Select that context if the manager isolates globals. Inspect and share only the JSON; set DEBUG false and reload afterward. Full DOM or conversation exports are unnecessary for this report.

## 6. Remaining limits

- Current December Google DOM and actual manager injection have not been exercised. Passing fixtures do not prove every current Google layout works.
- No missing prompt, response, date or timezone is reconstructed. Date-only/relative labels retain the supplied wording.
- Genuine route-identity ambiguity requires reviewing the currently loaded messages or reloading; no timer silently transfers unchanged content. The review cannot recover unmounted history by itself or establish that the user chose the correct conversation.
- Simultaneously mounted identical anonymous turns are preserved. Completely unmounted, sequential turns with identical content and no distinguishing metadata can still be indistinguishable from a remount. Recycled nodes with the same prompt can also resemble streaming updates.
- Generic English Copy labels are rejected, while informative legacy labels remain supported. A Google layout that exposes no real prompt content or informative label cannot supply that missing prompt.
- Playwright is test-only. The distributed script retains `@grant none`, its existing source-origin/nonce checks, preference behavior and authored canvas dependencies.

## 7. Retained release evidence

The release kit contains the corrected userscript, complete patch against the pinned base, this report, SHA-256 manifest, regression tests, final local TAP/archive logs, and the downloaded GitHub Actions evidence ZIP. The CI archive is identified by SHA-256 `978a7ff339c5ee5e5fd624ef2984dc1fed5613376b516eb2ec5adbef0e411a3b`.

[`validation_v5.0.12_chromium.json`](validation_v5.0.12_chromium.json) retains the browser JSON from the passing CI job: 38 named assertions, actual browser/source versions, zero page/console errors, one locally fulfilled synthetic navigation, and zero requests continued to the network. It explicitly records that no user session, live Google, or userscript manager was exercised. The production script was injected after the fixture loaded, so this is not a document-start injection test.

The initial 88-test kit remains a historical checkpoint. Final source, patch and test artifacts use the expanded release results above; a setup failure or older source hash must not be substituted for them.
