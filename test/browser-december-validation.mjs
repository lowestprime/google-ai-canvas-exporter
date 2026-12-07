/**
 * Controlled Chromium fixture verification, not a live Google/userscript-manager test.
 * Uses the unmodified production script and public panel controls. A fresh context
 * intercepts every page request; fixture bytes are local and no Google request is sent.
 * Run: node test/browser-december-validation.mjs > chromium-fixtures.json
 * Playwright: local dev install, or CODEX_PRIMARY_RUNTIME_NODE_MODULES/playwright.
 * Browser: CHROMIUM_EXECUTABLE, system Chromium, or Playwright-managed Chromium.
 */
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const source = readFileSync(resolve(root, 'userscript/Google_AI_Canvas_Exporter.user.js'), 'utf8');
const firstDate = '2026-12-04T19:05:00-08:00';
const secondDate = '2026-12-05T08:10:00-08:00';
const refreshedDate = '2026-12-05T11:12:00-08:00';
const fixtureURL = 'https://www.google.com/search?udm=50&q=gce-december-fixture';
const authoredPrompt = 'Compare December 4 and December 5 at 9:30 AM.';
const localizedPrompt = 'Expliquez les dates du 4 et 5 décembre.';
const replacementPrompt = 'A reopened conversation without another reply.';
const initialTurns = `
  <article class="CKgc1d" data-ved="fixture-english">
    <div class="ilZyRc R7mRQb"><div><span class="iMqumd">You said:</span><span>${authoredPrompt}</span>
      <span class="L6HOGc"><time id="first-turn-date" datetime="${firstDate}">Friday, December 4, 2026</time></span>
      <button aria-label="Copy ${authoredPrompt}">Copy</button><span role="button">Edit</span>
      <span aria-hidden="true">Hidden prompt control</span></div></div>
    <section data-xid="VpUvz"><p>A substantive answer preserves the historical date
      <time datetime="1969-07-20">July 20, 1969</time> as authored content.</p>
      <pre><code>const authoredDate = 'December 4, 2026';</code></pre></section>
  </article>
  <article class="CKgc1d" data-ved="fixture-french">
    <div class="ilZyRc R7mRQb"><div>${localizedPrompt}</div><button aria-label="Copier">Copier</button></div>
    <span class="kwdzO"><time datetime="${secondDate}">Saturday, December 5, 2026</time></span>
    <section data-xid="VpUvz"><p>Voici une réponse assez longue pour vérifier une conversation française.</p></section>
  </article>`;
const replacementTurns = `<article class="CKgc1d" data-ved="fixture-reopened">
  <div class="ilZyRc R7mRQb"><div>${replacementPrompt}</div><button aria-label="Copier">Copier</button></div>
  <time datetime="${secondDate}">Saturday, December 5, 2026</time>
  <section data-xid="VpUvz"><p>Only the replacement conversation belongs in this exported Markdown document.</p></section>
</article>`;
const fixtureHTML = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Controlled December fixture</title>
  <link rel="icon" href="data:,"></head><body><main jsname="coFSxe"><div data-xid="aim-mars-turn-root">${initialTurns}</div></main></body></html>`;

const results = {
  verification: 'fixture-browser verification',
  liveGoogleVerification: false,
  userSessionAccessed: false,
  userscriptManagerVerification: false,
  sourcePath: 'userscript/Google_AI_Canvas_Exporter.user.js',
  sourceVersion: source.match(/@version\s+(\S+)/)?.[1] || null,
  sourceSha256: createHash('sha256').update(source).digest('hex'),
  startedAt: new Date().toISOString(),
  browser: { engine: 'Chromium', executable: process.env.CHROMIUM_EXECUTABLE || '/usr/bin/chromium' },
  environment: { node: process.version, timezone: 'America/Los_Angeles', serviceWorkers: 'blocked' },
  network: { policy: 'Every context request is locally fulfilled or aborted; none is continued to the network.', intercepted: [], webSocketsBlocked: 0 },
  assertions: [],
  errors: [],
  consoleErrors: [],
  status: 'running'
};
let browser;
let page;
let activeStep = 'launch fixture browser';
function check(name, callback) {
  activeStep = name;
  try {
    callback();
    results.assertions.push({ name, status: 'passed' });
  } catch (error) {
    results.assertions.push({ name, status: 'failed', message: error.message });
    throw error;
  }
}
async function waitForUI(predicate, arg) {
  await page.waitForFunction(predicate, arg, { timeout: 7000 });
}
async function waitForPreviewReady() {
  await waitForUI(() => document.querySelector('#gce-md-preview')?.value.includes('You said:') &&
    /hydration complete|partial hydration/.test(document.getElementById('gce-preview-meta')?.textContent || ''));
}
async function openPanel() {
  await page.locator('.gce-fab').click();
  await waitForPreviewReady();
  return page.locator('#gce-md-preview').inputValue();
}
async function closePanel() {
  await page.locator('#gce-overlay .gce-x').click();
  await page.locator('#gce-overlay').waitFor({ state: 'detached' });
}

try {
  let playwright;
  try { playwright = require('playwright'); }
  catch (error) {
    if (!process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES) throw error;
    playwright = require(resolve(process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES, 'playwright'));
  }
  const executable = process.env.CHROMIUM_EXECUTABLE ||
    (existsSync('/usr/lib/chromium/chromium') ? '/usr/bin/chromium' : null);
  results.browser.executable = executable || 'Playwright-managed Chromium';
  browser = await playwright.chromium.launch({
    headless: true,
    ...(executable ? { executablePath: executable } : {}),
    args: ['--disable-background-networking']
  });
  results.browser.version = browser.version();
  const context = await browser.newContext({
    viewport: { width: 1365, height: 900 },
    timezoneId: 'America/Los_Angeles', locale: 'en-US',
    serviceWorkers: 'block', acceptDownloads: true
  });
  await context.route('**/*', async route => {
    const request = route.request();
    const localDocument = request.isNavigationRequest() && request.url() === fixtureURL;
    results.network.intercepted.push({ url: request.url(), type: request.resourceType(), action: localDocument ? 'fulfilled-local-fixture' : 'aborted' });
    if (localDocument) await route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: fixtureHTML });
    else await route.abort('blockedbyclient');
  });
  if (context.routeWebSocket) await context.routeWebSocket('**/*', socket => {
    results.network.webSocketsBlocked++;
    socket.close();
  });
  page = await context.newPage();
  page.setDefaultTimeout(7000);
  page.on('pageerror', error => results.errors.push({ kind: 'pageerror', message: error.message }));
  page.on('console', message => {
    if (message.type() === 'error') results.consoleErrors.push(message.text());
  });
  // Inject verbatim after the intercepted fixture loads: production initialization
  // runs normally; test mode and internal APIs are deliberately not enabled.
  await page.goto(fixtureURL, { waitUntil: 'domcontentloaded' });
  await page.addScriptTag({ content: source });
  activeStep = 'production FAB initialization';
  await page.locator('.gce-fab').waitFor({ state: 'visible' });
  const hooks = await page.evaluate(() => ({ testMode: '__GCE_TEST_MODE__' in window, testAPI: '__GCE_TEST_API__' in window }));
  check('production test hooks remain absent', () => assert.deepEqual(hooks, { testMode: false, testAPI: false }));
  const fabCount = await page.locator('.gce-fab').count();
  check('one FAB for two synthetic conversation turns', () => assert.equal(fabCount, 1));
  const badge = await page.locator('.gce-fab-badge').innerText();
  check('badge counts both headingless turns', () => assert.equal(badge, '2'));
  const historyMetadata = await page.locator('[data-thread-id]').count();
  check('initial activation requires no history sidebar metadata', () => assert.equal(historyMetadata, 0));

  activeStep = 'open production export panel';
  let markdown = await openPanel();
  await page.locator('#gce-md-fm').uncheck();
  await waitForUI(() => !document.querySelector('#gce-md-preview').value.startsWith('---'));
  markdown = await page.locator('#gce-md-preview').inputValue();
  check('roleless English prompt extracted exactly', () => assert.ok(markdown.includes(`You said: ${authoredPrompt}\n`)));
  check('roleless localized prompt extracted without English copy label', () => assert.ok(markdown.includes(`You said: ${localizedPrompt}\n`)));
  check('prompt buttons and hidden controls excluded', () => assert.doesNotMatch(markdown, /Copier|Hidden prompt control|You said:.*\bEdit\b/));
  check('first turn metadata occurs exactly once', () => assert.equal(markdown.split(firstDate).length - 1, 1));
  check('second turn metadata occurs exactly once', () => assert.equal(markdown.split(secondDate).length - 1, 1));
  check('authored response time preserved as content', () => assert.match(markdown, /July 20, 1969/));

  activeStep = 'timestamp-only DOM attribute update';
  await page.locator('#first-turn-date').evaluate((element, value) => element.setAttribute('datetime', value), refreshedDate);
  // Poll the panel's explicit refresh button. It reads cached turns without
  // recapturing the DOM, so success requires production mutation discovery.
  const attributeDeadline = Date.now() + 7000;
  do {
    await page.locator('#gce-refresh-preview').click();
    markdown = await page.locator('#gce-md-preview').inputValue();
    if (markdown.includes(refreshedDate)) break;
    await page.waitForTimeout(80);
  } while (Date.now() < attributeDeadline);
  check('datetime-only mutation refreshes the cached timestamp', () => assert.match(markdown, new RegExp(refreshedDate)));
  check('old timestamp replaced without duplicated turn', () => {
    assert.ok(!markdown.includes(firstDate));
    assert.equal((markdown.match(/You said:/g) || []).length, 2);
  });

  activeStep = 'Turn dates checkbox behavior';
  await page.locator('#gce-md-dates').uncheck();
  await waitForUI(({ first, second }) => {
    const md = document.querySelector('#gce-md-preview').value;
    return !md.includes(first) && !md.includes(second);
  }, { first: refreshedDate, second: secondDate });
  markdown = await page.locator('#gce-md-preview').inputValue();
  check('Turn dates off excludes both metadata timestamps', () => {
    assert.ok(!markdown.includes(refreshedDate));
    assert.ok(!markdown.includes(secondDate));
  });
  check('Turn dates off preserves authored prompt dates and times', () => assert.ok(markdown.includes(authoredPrompt)));
  check('Turn dates off preserves authored response and code dates', () => {
    assert.match(markdown, /July 20, 1969/);
    assert.match(markdown, /const authoredDate = 'December 4, 2026';/);
  });

  activeStep = 'production Markdown download';
  const downloadEvent = page.waitForEvent('download');
  await page.locator('#gce-conv-only').click();
  const download = await downloadEvent;
  const stream = await download.createReadStream();
  const buffers = [];
  for await (const chunk of stream) buffers.push(chunk);
  const downloadedMarkdown = Buffer.concat(buffers).toString('utf8');
  check('production Markdown download equals the visible preview', () => assert.equal(downloadedMarkdown, markdown));
  check('download receives a Markdown filename', () => assert.match(download.suggestedFilename(), /\.md$/));

  activeStep = 'different-thread replacement host populated before insertion';
  await page.evaluate(html => {
    window.fixturePreviousFAB = document.querySelector('.gce-fab');
    // This fixture represents a different conversation. Same-thread host remounts
    // retain virtualized history and are covered by browser-active-followup.mjs.
    history.pushState({}, '', '/search?udm=50&q=gce-reopened-fixture&mtid=fixture-reopened-thread&mstk=reopened-token');
    const replacement = document.createElement('main');
    replacement.setAttribute('jsname', 'coFSxe');
    replacement.innerHTML = html;
    document.querySelector('main').replaceWith(replacement);
  }, replacementTurns);
  // No further conversation DOM mutation is made before the watchdog recovers.
  await waitForUI(() => {
    const fab = document.querySelector('.gce-fab');
    return !!fab?.isConnected && fab !== window.fixturePreviousFAB;
  });
  const replacementBadge = await page.locator('.gce-fab-badge').innerText();
  check('already-populated different-thread host activates without another reply', () => assert.equal(replacementBadge, '1'));
  markdown = await openPanel();
  check('replacement conversation is exportable', () => assert.ok(markdown.includes(replacementPrompt)));
  check('actual thread navigation cannot leak prior prompts', () => {
    assert.ok(!markdown.includes(authoredPrompt));
    assert.ok(!markdown.includes(localizedPrompt));
    assert.equal((markdown.match(/You said:/g) || []).length, 1);
  });
  const datesEnabled = await page.locator('#gce-md-dates').isChecked();
  check('Turn dates choice survives panel reconstruction', () => assert.equal(datesEnabled, false));
  await closePanel();

  activeStep = 'detached FAB and style repair';
  await page.evaluate(() => {
    document.querySelector('.gce-fab').remove();
    document.getElementById('gce-styles').remove();
  });
  await waitForUI(() => !!document.querySelector('.gce-fab') && !!document.getElementById('gce-styles'));
  const repairedCount = await page.locator('.gce-fab').count();
  check('watchdog repairs detached button and styles once', () => assert.equal(repairedCount, 1));

  for (const [name, route] of [['ordinary Search', '/search?q=ordinary'], ['empty AI Mode route', '/search?udm=50']]) {
    activeStep = `${name} teardown`;
    await page.evaluate(path => history.pushState({}, '', path), route);
    await waitForUI(() => !document.querySelector('.gce-fab') && !document.getElementById('gce-styles'));
    // Keep a complete fixture mounted to check the route gate, not merely absence of data.
    await page.waitForTimeout(650);
    const ui = await page.locator('.gce-fab, #gce-styles, #gce-overlay').count();
    check(`${name} leaves no exporter UI despite mounted conversation fixture`, () => assert.equal(ui, 0));
  }
  activeStep = 'return to conversation route';
  await page.evaluate(({ url, html }) => {
    history.pushState({}, '', url);
    const host = document.createElement('main');
    host.setAttribute('jsname', 'coFSxe');
    host.innerHTML = html;
    document.querySelector('main').replaceWith(host);
  }, { url: fixtureURL, html: replacementTurns });
  await page.locator('.gce-fab').waitFor({ state: 'visible' });
  markdown = await openPanel();
  check('returning to the thread restores a usable export panel', () => assert.ok(markdown.includes(replacementPrompt)));
  check('restored route retains only the current conversation', () => {
    assert.ok(!markdown.includes(authoredPrompt));
    assert.equal((markdown.match(/You said:/g) || []).length, 1);
  });
  await closePanel();

  activeStep = 'delayed route signal and visible-message recovery';
  const recoveryPrompt = 'A delayed-navigation conversation for explicit review.';
  const recoveryTurns = `<article class="CKgc1d" data-ved="fixture-review-visible">
    <div class="ilZyRc R7mRQb"><div>${recoveryPrompt}</div></div>
    <section data-xid="VpUvz"><p>Only this currently loaded response belongs in the recovery preview.</p></section>
  </article>`;
  const hiddenPrompt = 'Unreviewed hidden prompt sentinel';
  const hiddenTurns = `<div style="display:none"><article class="CKgc1d" data-ved="fixture-review-hidden">
    <div class="ilZyRc R7mRQb"><div>${hiddenPrompt}</div></div>
    <section data-xid="VpUvz"><p>An unreviewed hidden response sentinel with sufficient content for extraction.</p></section>
  </article></div>`;
  await page.evaluate(html => { document.querySelector('main').innerHTML = html; }, recoveryTurns);
  await waitForUI(() => document.querySelector('.gce-fab-badge')?.textContent === '2');
  // The source captured these new nodes before the router identified their thread.
  await page.evaluate(() => history.pushState({}, '', '/search?udm=50&q=gce-recovery-fixture'));
  await page.locator('#gce-recovery').waitFor({ state: 'visible' });
  const recoveryControlText = await page.locator('#gce-recovery').innerText();
  check('ambiguous delayed route offers a visible review control', () => assert.equal(recoveryControlText, 'Review visible conversation'));
  const recoveryFabCount = await page.locator('.gce-fab').count();
  check('delayed route keeps the ordinary export FAB inactive', () => assert.equal(recoveryFabCount, 0));
  await page.locator('#gce-recovery').click();
  let reviewMarkdown = await page.locator('#gce-review-preview').inputValue();
  check('recovery preview contains loaded text and excludes unmounted cached history', () => {
    assert.ok(reviewMarkdown.includes(recoveryPrompt));
    assert.ok(!reviewMarkdown.includes(replacementPrompt));
    assert.equal((reviewMarkdown.match(/You said:/g) || []).length, 1);
  });
  await page.locator('#gce-review-cancel').click();
  await page.locator('#gce-recovery-overlay').waitFor({ state: 'detached' });
  const cancelledFabCount = await page.locator('.gce-fab').count();
  check('cancelling recovery leaves the conversation unapproved', () => assert.equal(cancelledFabCount, 0));

  activeStep = 'pending review rejects hidden-root insertion';
  await page.locator('#gce-recovery').click();
  await page.evaluate(html => {
    window.fixtureStaleReviewConfirm = document.getElementById('gce-review-confirm');
    document.querySelector('main').insertAdjacentHTML('beforeend', html);
  }, hiddenTurns);
  // Include the ordinary debounced discovery pass before using the stale button.
  await page.waitForTimeout(900);
  const pendingUI = await page.locator('.gce-fab, #gce-overlay').count();
  check('observer discovery cannot export hidden content during pending review', () => assert.equal(pendingUI, 0));
  await page.evaluate(() => window.fixtureStaleReviewConfirm.click());
  await page.locator('#gce-recovery-overlay').waitFor({ state: 'detached' });
  const rejectedPanelCount = await page.locator('#gce-overlay').count();
  check('changed mounted roots invalidate the previous confirmation', () => assert.equal(rejectedPanelCount, 0));

  activeStep = 'confirm only the freshly reviewed visible messages';
  await page.locator('#gce-recovery').click();
  reviewMarkdown = await page.locator('#gce-review-preview').inputValue();
  check('fresh review excludes the mounted hidden turn', () => assert.ok(!reviewMarkdown.includes(hiddenPrompt)));
  await page.locator('#gce-review-confirm').click();
  await waitForUI(prompt => document.querySelector('#gce-md-preview')?.value.includes(prompt), recoveryPrompt);
  await waitForPreviewReady();
  await page.waitForTimeout(900);
  await page.locator('#gce-refresh-preview').click();
  markdown = await page.locator('#gce-md-preview').inputValue();
  const confirmedBadge = await page.locator('.gce-fab-badge').innerText();
  check('confirmed recovery exports exactly the reviewed visible turn after hydration', () => {
    assert.ok(markdown.includes(recoveryPrompt));
    assert.ok(!markdown.includes(hiddenPrompt));
    assert.ok(!markdown.includes('unreviewed hidden response sentinel'));
    assert.ok(!markdown.includes(replacementPrompt));
    assert.equal((markdown.match(/You said:/g) || []).length, 1);
    assert.equal(confirmedBadge, '1');
  });
  await closePanel();
  await page.evaluate(() => history.pushState({}, '', '/search?q=ordinary-after-recovery'));
  await waitForUI(() => !document.querySelector('.gce-fab, #gce-recovery, #gce-recovery-overlay, #gce-overlay, #gce-styles'));
  const recoveryTeardownCount = await page.locator('.gce-fab, #gce-recovery, #gce-recovery-overlay, #gce-overlay, #gce-styles').count();
  check('off-target navigation removes export and recovery UI together', () => assert.equal(recoveryTeardownCount, 0));

  check('all intercepted requests were fulfilled locally or aborted', () => {
    assert.ok(results.network.intercepted.length >= 1);
    assert.ok(results.network.intercepted.every(request => ['fulfilled-local-fixture', 'aborted'].includes(request.action)));
  });
  check('no uncaught page errors', () => assert.equal(results.errors.length, 0));
  check('no browser console errors', () => assert.equal(results.consoleErrors.length, 0));
  results.status = 'passed';
} catch (error) {
  results.status = results.browser.version ? 'failed' : 'blocked';
  results.errors.push({ kind: results.browser.version ? 'runner' : 'environment', step: activeStep, name: error.name, message: error.message });
  process.exitCode = 1;
} finally {
  if (browser) await browser.close();
  results.finishedAt = new Date().toISOString();
  results.assertionCount = results.assertions.length;
  results.passedAssertions = results.assertions.filter(item => item.status === 'passed').length;
  results.network.interceptedCount = results.network.intercepted.length;
  results.network.requestsContinuedToNetwork = 0;
  process.stdout.write(JSON.stringify(results, null, 2) + '\n');
}
