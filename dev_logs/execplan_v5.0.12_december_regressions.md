# v5.0.12 December 4–5 regression repair and publication

## Purpose and current authorization

Restore prompt extraction after removal of the heading role, exclude timestamp chrome from prompts, keep per-turn metadata local and refreshable, recover export UI after conversations remount, and provide optional diagnostics without conversation content. Deliver the corrected userscript, patch, reproducible tests and evidence-bounded results.

The initial request authorized local investigation and repair only. After reviewing that checkpoint, the user explicitly authorized publication and a Greasy Fork response. The active plan now includes a release branch/PR, validation in GitHub Actions, and publication after the required checks pass. The expanded test suite and controlled Chromium CI pass; prior local-only restrictions are historical context, not the current authorization state. Publication proceeds through PR #5 and the site release forms.

## Evidence read

- At the initial December 6 inspection, main was `f60bfdca7bb7e3b4e2dc3e871cfb3ba73b3a8af7` (September 28), version 5.0.11. Read-only branch/PR checks found no newer main or open PR at that checkpoint.
- Greasy Fork discussion 339322 comments 678040, 678186 and 678187 were retrieved in a public browser after direct web retrieval failed. The December comments describe symptoms but provide no saved live DOM or explicit installed version.
- Production prompt/date extraction, segment snapshots, observer/discovery lifecycle, UI initialization, existing fixtures, repository instructions and previous execution plans were inspected.

## Baseline defects

Heading removal makes the classic prompt branch depend on an English Copy label or legacy wrapper. Cloning all prompt text without filtering date UI duplicates timestamps. Heading/mixed branches do not share legacy timestamp filtering. Date extraction can select broad wrapper text ahead of nested datetime, while cache fingerprints omit prompt/date metadata. Detached FAB references prevent reinsertion; replacement hosts can be observed after their content insertion without immediate capture. Deferred work can outlive its route.

Follow-up review exposed two additional boundaries: equal anonymous turns could collapse when simultaneously mounted, and generic Copy-control labels could be mistaken for missing prompt content. Conservative route ownership also needed a usable recovery path for DOM captured before Google's delayed URL/sidebar identity signal.

## Implemented behavior

- Shared clone-only prompt cleanup; headingless/localized extraction; hidden preferred-fragment rejection; generic Copy-label rejection with informative legacy fallback preserved.
- Bounded owning-turn metadata lookup; nested datetime preference; exact display-label fallback; no invented dates/timezones; prompt/date cache invalidation.
- Anonymous identity reservations and multiple content aliases preserve separate simultaneous duplicates and their remount/metadata updates.
- Immediate host-replacement recapture, detached-UI repair, metadata observation, generation/route checks and independent text/canvas ownership.
- A visible recovery review for uncertain navigation ownership. Only currently loaded messages are previewed. Confirmation must match the same route, message roots and Markdown; it transfers neither unmounted cached history nor old canvas-source ownership.
- Diagnostics disabled by default, exposing fixed counters and state flags/counts without source, URLs, identifiers or exception text.
- Pinned development-only Playwright and a read-only GitHub Actions workflow; no new production dependency or userscript grant.

## Validation and release plan

Retain baseline and initial-checkpoint evidence. Run the complete expanded Node/JSDOM suite, historical Markdown validator, syntax/whitespace checks, and patch reconstruction against the pinned base. Trigger controlled Chromium fixture validation on the release branch in GitHub Actions, record its actual browser version/source hash/assertions, and resolve any failures before merge/release. No fixture result may be presented as authenticated Google or userscript-manager verification. Live Google/Chrome/Firefox checks remain separately recorded and unperformed until an actual session is exercised.

## Progress history

- **December 6, 2026, initial local-only checkpoint:** cloned and inspected main, repository instructions and report; reproduced baseline defects; preserved the existing 40-test suite.
- Added 25 extraction/date cases: original source passed 7 and failed 18. Added 18 lifecycle cases and five privacy cases. At this checkpoint the combined JSDOM suite passed **88/88**, with zero skips; three historical Markdown-validation cases passed.
- The initial local Chromium attempt was **blocked before launch, zero assertions**: the executable was absent and the standard official download returned HTTP 403. Public-report browser access was not Google AI Mode testing. Authenticated Chrome/Firefox checks were not performed.
- Initial main recheck at **1:03 a.m. PST** still showed the pinned base. The first patch reconstructed its changed files byte-for-byte. No remote writes were performed during that initial local-only task. Initial corrected-source SHA-256: `57c484f1564d47152df680ba1840fffc093fb68257d59ccc6566ffc7e022a737`.
- **Subsequent publication-authorized work, December 6:** integrated 12 further anonymous-identity/generic-Copy cases and the recovery-review/navigation cases. These expand the tested surface beyond the 88-test checkpoint; final combined counts remain pending.
- Added `.github/workflows/validate.yml`, `dev_logs/ci_validation.md`, and exact `playwright@1.62.1` development/lock entries. Registry installation, independent clean `npm ci --ignore-scripts`, YAML/security configuration checks and workflow shell syntax passed locally. Remote Chromium CI and publication results remain pending.

## Current completion fields

- Final combined Node/JSDOM suite: **114/114 passed; 0 failed; 0 skipped**.
- Final archive/syntax: **3/3 archived cases passed; syntax and whitespace passed**. Patch reconstruction: see release-kit `patch-verification.json`.
- GitHub Actions and controlled Chromium: [passing run](https://github.com/lowestprime/google-ai-canvas-exporter/actions/runs/47639661974), **38/38 assertions**, Chromium **151.0.7922.34**; source commit `1471e7c07e433b1a90903f7369a8c54887595eff`.
- Final tested userscript SHA-256: `859f1227667b1798aa5daf0fd9179df1b8b76af1de5811c43e0c0f57df8bf543`.
- Release integration: [PR #5](https://github.com/lowestprime/google-ai-canvas-exporter/pull/5); final publication is recorded in GitHub Releases and the Greasy Fork version history/discussion.
- Authenticated Google AI Mode / userscript-manager verification: **NOT PERFORMED**.

- Expanded release gate: all **114/114** Node/JSDOM tests and **3/3** archived cases passed. The 14 recovery tests include stale confirmation, hidden-root insertion/presence, observer races and later-visible review. Source syntax and whitespace checks passed; remote Chromium CI follows.

- GitHub Actions completed successfully: 114/114 Node/JSDOM tests, 3/3 archived cases, 38/38 production-initialization Chromium fixture assertions. Retained exact browser JSON and downloaded artifact; no live Google session or actual userscript manager was accessed.
