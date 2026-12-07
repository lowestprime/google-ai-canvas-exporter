/**
 * Controlled Chromium fixtures for active follow-ups and nested virtualization.
 * Production userscript is injected verbatim; no userscript test APIs are enabled.
 * All HTTP/WebSocket traffic is fulfilled locally or blocked. No live Google session.
 * Optional GCE_USERSCRIPT_FILE points to an immutable baseline for before/after runs.
 */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const sourcePath = process.env.GCE_USERSCRIPT_FILE || resolve(root, 'userscript/Google_AI_Canvas_Exporter.user.js');
const source = readFileSync(sourcePath, 'utf8');
const require = createRequire(import.meta.url);
const firstDate = '2026-12-06T18:00:00-08:00';
const secondDate = '2026-12-06T18:05:00-08:00';
const refreshedDate = '2026-12-06T18:06:00-08:00';
const prompts = ['First active prompt.', 'Second active prompt.', 'Third active prompt.'];
const turn = (id, prompt, date = firstDate) => `<article class="CKgc1d" data-ved="${id}"><div class="ilZyRc R7mRQb"><div>${prompt}</div></div><time datetime="${date}">${date}</time><section data-xid="VpUvz"><p>Detailed answer to ${prompt} with enough content for the conversation exporter.</p></section></article>`;
const turns = prompts.map((prompt, index) => turn(`active-${index}`, prompt, index ? secondDate : firstDate));
const baseURL = 'https://www.google.com/search?udm=50&q=first&mtid=active-thread&mstk=token-a';
const virtualURL = 'https://www.google.com/search?udm=50&q=virtualized&mtid=virtual-thread&mstk=virtual-token';
const cancelURL = 'https://www.google.com/search?udm=50&q=cancel&mtid=cancel-thread&mstk=cancel-token';
const documentHTML = body => `<!doctype html><html><head><meta charset="utf-8"><title>Active follow-up fixture</title><link rel="icon" href="data:,"></head><body>${body}</body></html>`;
const documents = new Map([
    [baseURL, documentHTML(`<main jsname="coFSxe">${turns[0]}</main>`)],
    [virtualURL, documentHTML('<main jsname="coFSxe"><div id="fixture-viewport" style="height:300px;overflow-y:auto;position:relative"><div style="height:1500px;position:relative"><div id="fixture-mounted" style="position:absolute;left:0;right:0"></div></div></div></main>')],
    [cancelURL, documentHTML(`<main jsname="coFSxe">${turns[0]}</main>`)]
]);
const report = {
    verification: 'controlled Chromium fixture verification',
    liveGoogleVerification: false, userscriptManagerVerification: false, userSessionAccessed: false,
    sourceVersion: source.match(/@version\s+(\S+)/)?.[1] || null,
    sourceSha256: createHash('sha256').update(source).digest('hex'),
    startedAt: new Date().toISOString(), browser: {},
    network: { intercepted: [], webSocketsBlocked: 0, requestsContinuedToNetwork: 0 },
    assertions: [], errors: [], consoleErrors: [], status: 'running'
};
let browser;
let page;
let step = 'launch';
const downloads = [];
function check(name, callback) {
    step = name;
    try { callback(); report.assertions.push({ name, status: 'passed' }); }
    catch (error) { report.assertions.push({ name, status: 'failed', message: error.message }); throw error; }
}
async function waitFor(predicate, arg) { await page.waitForFunction(predicate, arg, { timeout: 10000 }); }
async function waitForPreviewReady() {
    await waitFor(() => document.querySelector('#gce-md-preview')?.value.includes('You said:') &&
        /hydration complete|partial hydration/.test(document.getElementById('gce-preview-meta')?.textContent || ''));
}
async function openPanel() {
    await page.locator('.gce-fab').click();
    await page.locator('#gce-overlay').waitFor({ state: 'visible' });
}
async function closePanel() {
    await page.locator('#gce-overlay .gce-x').click();
    await page.locator('#gce-overlay').waitFor({ state: 'detached' });
}
async function loadFixture(url, prepare) {
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    if (prepare) await prepare();
    await page.addScriptTag({ content: source });
    await page.locator('.gce-fab').waitFor({ state: 'visible' });
}
try {
    let playwright;
    try { playwright = require('playwright'); }
    catch (error) {
        if (!process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES) throw error;
        playwright = require(resolve(process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES, 'playwright'));
    }
    const executable = process.env.CHROMIUM_EXECUTABLE || (existsSync('/usr/lib/chromium/chromium') ? '/usr/bin/chromium' : null);
    browser = await playwright.chromium.launch({ headless: true, ...(executable ? { executablePath: executable } : {}), args: ['--disable-background-networking'] });
    report.browser = { engine: 'Chromium', version: browser.version(), executable: executable || 'Playwright-managed Chromium' };
    const context = await browser.newContext({ viewport: { width: 1365, height: 900 }, timezoneId: 'America/Los_Angeles', locale: 'en-US', serviceWorkers: 'block', acceptDownloads: true });
    await context.route('**/*', async route => {
        const request = route.request();
        const html = request.isNavigationRequest() ? documents.get(request.url()) : null;
        report.network.intercepted.push({ url: request.url(), action: html ? 'fulfilled-local-fixture' : 'aborted' });
        if (html) await route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: html });
        else await route.abort('blockedbyclient');
    });
    if (context.routeWebSocket) await context.routeWebSocket('**/*', socket => { report.network.webSocketsBlocked++; socket.close(); });
    page = await context.newPage();
    page.setDefaultTimeout(10000);
    page.on('pageerror', error => report.errors.push({ kind: 'pageerror', message: error.message }));
    page.on('console', message => { if (message.type() === 'error') report.consoleErrors.push(message.text()); });
    page.on('download', download => downloads.push(download));

    step = 'same-thread follow-up while an export panel is open';
    await loadFixture(baseURL);
    const hooks = await page.evaluate(() => ({ testMode: '__GCE_TEST_MODE__' in window, testAPI: '__GCE_TEST_API__' in window }));
    check('the production test hooks remain absent', () => assert.deepEqual(hooks, { testMode: false, testAPI: false }));
    await page.evaluate(() => {
        window.fixtureFAB = document.querySelector('.gce-fab');
        window.fixtureFABRemovals = 0;
        new MutationObserver(records => {
            for (const record of records) for (const node of record.removedNodes)
                if (node === window.fixtureFAB || node.contains?.(window.fixtureFAB)) window.fixtureFABRemovals++;
        }).observe(document.body, { childList: true, subtree: true });
    });
    await openPanel();
    await page.evaluate(html => {
        window.fixturePanel = document.getElementById('gce-overlay');
        history.replaceState({}, '', '/search?udm=50&q=second&mtid=active-thread&mstk=token-b');
        document.querySelector('main').insertAdjacentHTML('beforeend', html);
    }, turns[1]);
    await waitFor(() => document.querySelector('.gce-fab-badge')?.textContent === '2');
    const firstContinuation = await page.evaluate(() => ({ fabSame: document.querySelector('.gce-fab') === window.fixtureFAB, removed: window.fixtureFABRemovals, panelSame: document.getElementById('gce-overlay') === window.fixturePanel, panelConnected: !!window.fixturePanel?.isConnected }));
    check('a q/mstk rewrite with stable mtid preserves the open panel and FAB', () => assert.deepEqual(firstContinuation, { fabSame: true, removed: 0, panelSame: true, panelConnected: true }));
    await page.evaluate(({ html, date }) => {
        history.replaceState({}, '', '/search?udm=50&q=third&mtid=active-thread&mstk=token-c');
        document.querySelectorAll('time')[1].setAttribute('datetime', date);
        document.querySelector('main').insertAdjacentHTML('beforeend', html);
    }, { html: turns[2], date: refreshedDate });
    await waitFor(() => document.querySelector('.gce-fab-badge')?.textContent === '3');
    await page.locator('#gce-refresh-preview').click();
    await waitFor(values => values.every(value => document.querySelector('#gce-md-preview')?.value.includes(value)), prompts);
    await waitForPreviewReady();
    let markdown = await page.locator('#gce-md-preview').inputValue();
    check('follow-ups retain all earlier prompts rather than only the final turn', () => {
        assert.equal((markdown.match(/You said:/g) || []).length, 3);
        for (const prompt of prompts) assert.ok(markdown.includes(prompt));
    });
    check('follow-up metadata refreshes without adding a duplicate turn', () => assert.equal(markdown.split(refreshedDate).length - 1, 1));
    const noBlink = await page.evaluate(() => ({ same: document.querySelector('.gce-fab') === window.fixtureFAB, removals: window.fixtureFABRemovals }));
    check('repeated same-thread state rewrites produce zero FAB removals', () => assert.deepEqual(noBlink, { same: true, removals: 0 }));

    step = 'download all active follow-ups';
    const downloadEvent = page.waitForEvent('download');
    await page.locator('#gce-conv-only').click();
    const download = await downloadEvent;
    const stream = await download.createReadStream();
    const chunks = [];
    for await (const chunk of stream) chunks.push(chunk);
    const exported = Buffer.concat(chunks).toString('utf8');
    check('production download contains all three conversation turns', () => {
        for (const prompt of prompts) assert.ok(exported.includes(prompt));
        assert.equal((exported.match(/You said:/g) || []).length, 3);
    });

    step = 'same-thread host absence and remount';
    await page.evaluate(() => document.querySelector('main').remove());
    await page.waitForTimeout(650);
    await page.evaluate(html => { const host = document.createElement('main'); host.setAttribute('jsname', 'coFSxe'); host.innerHTML = html; document.body.append(host); }, turns[2]);
    await page.waitForTimeout(750);
    const remounted = await page.evaluate(() => ({ count: document.querySelector('.gce-fab-badge')?.textContent, same: document.querySelector('.gce-fab') === window.fixtureFAB, removals: window.fixtureFABRemovals }));
    check('host remount preserves detached earlier turns and the same FAB', () => assert.deepEqual(remounted, { count: '3', same: true, removals: 0 }));
    await openPanel();
    await waitFor(values => values.every(value => document.querySelector('#gce-md-preview')?.value.includes(value)), prompts);
    await waitForPreviewReady();
    await closePanel();

    step = 'different-thread stale DOM isolation';
    await page.evaluate(() => history.pushState({}, '', '/search?udm=50&q=other&mtid=other-thread&mstk=other-token'));
    await waitFor(() => !document.querySelector('.gce-fab'));
    await page.waitForTimeout(500);
    const staleFab = await page.locator('.gce-fab').count();
    check('a genuinely different mtid cannot export retained previous-thread DOM', () => assert.equal(staleFab, 0));
    await page.evaluate(html => { document.querySelector('main').innerHTML = html; }, turn('other-turn', 'An unrelated real conversation.'));
    await page.locator('.gce-fab').waitFor({ state: 'visible' });
    await openPanel();
    await waitFor(() => document.querySelector('#gce-md-preview')?.value.includes('An unrelated real conversation.'));
    await waitForPreviewReady();
    markdown = await page.locator('#gce-md-preview').inputValue();
    check('a real navigation exports only the new thread after replacement evidence arrives', () => {
        for (const prompt of prompts) assert.ok(!markdown.includes(prompt));
        assert.equal((markdown.match(/You said:/g) || []).length, 1);
    });
    await closePanel();

    step = 'nested scroll viewport hydration';
    await loadFixture(virtualURL, () => page.evaluate(htmlTurns => {
        const viewport = document.getElementById('fixture-viewport');
        const mount = document.getElementById('fixture-mounted');
        window.fixtureViewportSeen = [];
        window.fixtureViewportScrolls = 0;
        let current = -1;
        const render = () => {
            window.fixtureViewportScrolls++;
            const index = Math.min(2, Math.floor(viewport.scrollTop / 500));
            mount.style.top = `${viewport.scrollTop}px`;
            if (index === current) return;
            current = index;
            window.fixtureViewportSeen.push(index);
            mount.innerHTML = htmlTurns[index];
        };
        viewport.scrollTop = 1000;
        viewport.addEventListener('scroll', render);
        render();
    }, turns));
    const initialScrollTop = await page.locator('#fixture-viewport').evaluate(node => node.scrollTop);
    await openPanel();
    await waitFor(values => values.every(value => document.querySelector('#gce-md-preview')?.value.includes(value)) && /hydration complete/.test(document.getElementById('gce-preview-meta')?.textContent || ''), prompts);
    const virtualState = await page.evaluate(() => ({ top: document.getElementById('fixture-viewport').scrollTop, seen: [...new Set(window.fixtureViewportSeen)].sort(), scrolls: window.fixtureViewportScrolls, badge: document.querySelector('.gce-fab-badge')?.textContent }));
    check('hydration scrolls the descendant viewport and discovers every virtualized turn', () => {
        assert.deepEqual(virtualState.seen, [0, 1, 2]);
        assert.ok(virtualState.scrolls > 1);
        assert.equal(virtualState.badge, '3');
    });
    check('nested viewport hydration restores the original scroll position', () => assert.equal(virtualState.top, initialScrollTop));
    markdown = await page.locator('#gce-md-preview').inputValue();
    check('virtualized Markdown retains chronological turn order', () => assert.ok(markdown.indexOf(prompts[0]) < markdown.indexOf(prompts[1]) && markdown.indexOf(prompts[1]) < markdown.indexOf(prompts[2])));
    await closePanel();

    step = 'pending export cancellation';
    await loadFixture(cancelURL);
    await openPanel();
    const beforeCancellation = downloads.length;
    await page.evaluate(() => {
        document.getElementById('gce-conv-only').click();
        document.querySelector('#gce-overlay .gce-x').click();
    });
    await page.waitForTimeout(900);
    check('closing the panel cancels a pending download', () => assert.equal(downloads.length, beforeCancellation));
    const cancelledPanels = await page.locator('#gce-overlay').count();
    check('cancelled hydration cannot reopen the export panel', () => assert.equal(cancelledPanels, 0));
    check('every intercepted request stayed local or was blocked', () => assert.ok(report.network.intercepted.length >= 3 && report.network.intercepted.every(item => ['fulfilled-local-fixture', 'aborted'].includes(item.action))));
    check('production fixture run has no uncaught page errors', () => assert.equal(report.errors.length, 0));
    check('production fixture run has no browser console errors', () => assert.equal(report.consoleErrors.length, 0));
    report.status = 'passed';
} catch (error) {
    report.status = browser ? 'failed' : 'blocked';
    report.errors.push({ kind: browser ? 'runner' : 'environment', step, name: error.name, message: error.message });
    process.exitCode = 1;
} finally {
    if (browser) await browser.close();
    report.finishedAt = new Date().toISOString();
    report.assertionCount = report.assertions.length;
    report.passedAssertions = report.assertions.filter(item => item.status === 'passed').length;
    process.stdout.write(JSON.stringify(report, null, 2) + '\n');
}
