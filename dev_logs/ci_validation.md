# Reproducible fixture validation in GitHub Actions

The `Validate exporter` workflow runs for pushes to `main` and `codex/**`, pull
requests targeting `main`, and manual dispatches. It validates the checked-out
commit; it does not publish a userscript, release, comment, or deployment. Its
only declared repository permission is `contents: read`, and checkout credentials
are not persisted.

## What the workflow verifies

The job uses Ubuntu 24.04, Node.js 24, and the exact Playwright version recorded in
`package.json` and `package-lock.json`. Playwright is a development dependency;
the distributed userscript acquires no production dependency or userscript grant.

1. Install locked dependencies with `npm ci --ignore-scripts`.
2. Check the production userscript and browser runner's JavaScript syntax.
3. Run the Node fixture suite and retain its TAP output.
4. Run the repository's archived-fixture validator.
5. Explicitly install Chromium and its system dependencies using the pinned
   Playwright CLI.
6. Run `test/browser-december-validation.mjs`, `test/browser-active-followup.mjs`, and `test/browser-history-disabled.mjs` against the production userscript.
7. Upload whatever logs were produced, including when a preceding step failed.

The job has a 15-minute limit. A failed test or browser setup fails the job; piping
output to `tee` preserves failure through the Bash `pipefail` setting. The browser
command uses npm's silent option so its output artifact remains valid JSON.

The artifact `exporter-validation-RUN_ID-ATTEMPT` retains logs for 14 days. Its
`chromium-fixtures.json`, `chromium-active-fixtures.json`, and `chromium-history-fixtures.json` record the tested
source version and SHA-256, actual browser version, named assertion results,
intercepted requests, and errors. Use
the recorded source hash and workflow commit when reporting results; do not
attribute a previous run's counts to a newer revision.

## Verification boundary

The Chromium runner creates a fresh browser context and fulfills its synthetic
Google URL from local fixture bytes. All other context network requests are
aborted, and service workers are blocked. It uses the production script, its
actual buttons, Markdown preview, download, mutation observer, and route
lifecycle; it does not enable the internal test API.

This is **fixture-browser verification**, not authenticated Google AI Mode or
userscript-manager verification. No Google account/session is accessed. Script
injection occurs after the local fixture loads, so this does not establish
Tampermonkey/Violentmonkey/Greasemonkey document-start or isolated-world behavior.
Those checks require a separately recorded live session and must be described
separately. A missing browser or failed browser download is a setup failure, not
a passed browser test.

## Run the same checks locally

With Node.js 24 and a supported local environment:

```bash
npm ci --ignore-scripts
node --check userscript/Google_AI_Canvas_Exporter.user.js
node --check test/browser-december-validation.mjs
node --check test/browser-active-followup.mjs
node --check test/browser-history-disabled.mjs
npm test
npm run test:fixtures
npx --no-install playwright install --with-deps chromium
npm run --silent test:chromium > chromium-fixtures.json
npm run --silent test:chromium:active > chromium-active-fixtures.json
npm run --silent test:chromium:history > chromium-history-fixtures.json
```

To use an already-installed Chromium instead, set `CHROMIUM_EXECUTABLE` to its
absolute executable path. The runner otherwise uses working system Chromium or
Playwright's managed browser. Installing browser system dependencies can require
normal system-administrator privileges on a local machine; this workflow uses
GitHub's hosted runner.

## Primary documentation

Implementation references checked December 6, 2026:

- [Playwright continuous integration](https://playwright.dev/docs/ci): explicit
  dependency/browser installation and the GitHub Actions example using
  `actions/checkout@v6`, `actions/setup-node@v6`, and `actions/upload-artifact@v5`.
- [actions/checkout](https://github.com/actions/checkout): read-only repository
  permissions and the `persist-credentials` setting.
- [actions/setup-node](https://github.com/actions/setup-node): explicit Node
  version, npm cache, and recommended `contents: read` permission.
- [actions/upload-artifact](https://github.com/actions/upload-artifact): artifact
  upload and retention configuration.

The selected Playwright version is pinned to the existing verified runner
library, not described as the newest release. Registry metadata was checked
with `npm view playwright@1.62.1 version dist.tarball dist.integrity --json`, and
npm generated the dependency lockfile from the registry response.
