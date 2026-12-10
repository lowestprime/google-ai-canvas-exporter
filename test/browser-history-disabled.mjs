/**
 * Controlled Chromium regression fixtures for conversations without stable thread IDs.
 * Production userscript is injected verbatim; all HTTP/WebSocket traffic stays local or blocked.
 * A CDP isolated-world case checks missed page-history hooks, not any actual userscript manager.
 */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const source = readFileSync(process.env.GCE_USERSCRIPT_FILE || resolve(root, 'userscript/Google_AI_Canvas_Exporter.user.js'), 'utf8');
const require = createRequire(import.meta.url);
const prompt = n => `History-off question ${n}: keep 2026-12-07 at 10:00 in the text.`;
const answer = n => `Substantive answer ${n} with enough detail to identify this conversation turn.`;
const routeURL = n => `https://www.google.com/search?udm=50&q=${encodeURIComponent(prompt(n))}&mstk=history-turn-${n}`;
const turn = (n, { identity = `data-ved="history-${n}"`, user = prompt(n), date = '' } = {}) =>
    `<article class="CKgc1d" ${identity}><div class="ilZyRc R7mRQb"><div>${user}</div></div>${date ? `<time datetime="${date}">${date}</time>` : ''}<section data-xid="VpUvz"><p>${answer(n)}</p></section></article>`;
const documentHTML = content => `<!doctype html><html><head><meta charset="utf-8"><title>History-disabled fixture</title><link rel="icon" href="data:,"></head><body><button aria-label="New thread">New thread</button><main jsname="coFSxe">${content}</main></body></html>`;
const mainURL = `${routeURL(1)}&fixture=main`;
const isolatedURL = `${routeURL(1)}&fixture=isolated`;
const identityURL = `${routeURL(1)}&fixture=identity`;
const protectedURL = `${routeURL(1)}&fixture=protected`;
const earlyURL = `${routeURL(1)}&fixture=early`;
const repeatedPrompt = 'Repeat this exact question at 10:00 on 2026-12-07.';
const metadataDate = '2026-12-07T10:05:00Z';
const sharedIdentity = 'id="shared-slot" data-ved="shared-slot"';
const documents = new Map([
    [mainURL, documentHTML(turn(1))],
    [isolatedURL, documentHTML(turn(1))],
    [identityURL, documentHTML(turn(1, { identity: sharedIdentity, user: repeatedPrompt }) + turn(2, { identity: sharedIdentity, user: repeatedPrompt, date: metadataDate }))],
    [protectedURL, documentHTML(turn(1))],
    [earlyURL, documentHTML(turn(1)).replace('</head>', '<script>window.fixtureEarlyHistory = history.pushState; window.fixtureCapturedLoading = document.readyState === "loading";</script></head>')]
]);
const report = {
    verification: 'controlled Chromium history-disabled fixtures',
    liveGoogleVerification: false, userscriptManagerVerification: false, scriptCatExtensionVerification: false,
    userSessionAccessed: false, isolatedWorldScope: 'CDP isolated JavaScript world sharing synthetic page DOM; not a manager extension',
    sourceVersion: source.match(/@version\s+(\S+)/)?.[1] || null,
    sourceSha256: createHash('sha256').update(source).digest('hex'),
    startedAt: new Date().toISOString(), browser: {},
    network: { intercepted: [], webSocketsBlocked: 0, requestsContinuedToNetwork: 0 },
    observations: {}, assertions: [], errors: [], consoleErrors: [], status: 'running'
};
let browser;
let context;
let page;
let group = 'launch';
let step = 'launch';
function check(name, callback) {
    step = name;
    try { callback(); report.assertions.push({ group, name, status: 'passed' }); }
    catch (error) { report.assertions.push({ group, name, status: 'failed', message: error.message }); throw error; }
}
async function waitFor(predicate, arg) { await page.waitForFunction(predicate, arg, { timeout: 12000 }); }
async function waitForCount(count) {
    await waitFor(n => document.querySelector('.gce-fab-badge')?.textContent === String(n), count);
}
async function openPanel(count) {
    await page.locator('.gce-fab').click();
    await page.locator('#gce-overlay').waitFor({ state: 'visible' });
    await waitFor(n => (document.querySelector('#gce-md-preview')?.value.match(/You said:/g) || []).length === n &&
        /hydration complete|partial hydration/.test(document.getElementById('gce-preview-meta')?.textContent || ''), count);
    return page.locator('#gce-md-preview').inputValue();
}
async function closePanel() {
    await page.locator('#gce-overlay .gce-x').click();
    await page.locator('#gce-overlay').waitFor({ state: 'detached' });
}
async function downloadMarkdown() {
    const waiting = page.waitForEvent('download');
    await page.locator('#gce-conv-only').click();
    const download = await waiting;
    const stream = await download.createReadStream();
    const chunks = [];
    for await (const chunk of stream) chunks.push(chunk);
    return Buffer.concat(chunks).toString('utf8');
}
async function install(url, { isolated = false, count = 1, lockPush = false } = {}) {
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    // The fixture application retained these before the exporter was initialized.
    await page.evaluate(lockPush => {
        localStorage.removeItem('gce.exportPreferences.v1');
        window.fixtureNativePush = history.pushState;
        window.fixtureNativeReplace = history.replaceState;
        if (lockPush) Object.defineProperty(history, 'pushState', { value: history.pushState, writable: false, configurable: false });
    }, lockPush);
    let isolatedHooks = null;
    if (isolated) {
        const session = await context.newCDPSession(page);
        await session.send('Page.enable');
        const { frameTree } = await session.send('Page.getFrameTree');
        const { executionContextId } = await session.send('Page.createIsolatedWorld', { frameId: frameTree.frame.id, worldName: 'gce-history-fixture' });
        const result = await session.send('Runtime.evaluate', { contextId: executionContextId, expression: source, returnByValue: true });
        if (result.exceptionDetails) throw new Error(`Isolated-world initialization failed: ${result.exceptionDetails.text}`);
        const hooks = await session.send('Runtime.evaluate', {
            contextId: executionContextId,
            expression: "({testMode: '__GCE_TEST_MODE__' in window, testAPI: '__GCE_TEST_API__' in window})", returnByValue: true
        });
        isolatedHooks = hooks.result.value;
        await session.detach();
    } else await page.addScriptTag({ content: source });
    await waitForCount(count);
    return isolatedHooks;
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
    context = await browser.newContext({ viewport: { width: 1365, height: 900 }, timezoneId: 'America/Los_Angeles', locale: 'en-US', serviceWorkers: 'block', acceptDownloads: true });
    await context.route('**/*', async route => {
        const request = route.request();
        const html = request.isNavigationRequest() ? documents.get(request.url()) : null;
        report.network.intercepted.push({ url: request.url(), action: html ? 'fulfilled-local-fixture' : 'aborted' });
        if (html) await route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: html });
        else await route.abort('blockedbyclient');
    });
    await context.routeWebSocket('**/*', socket => { report.network.webSocketsBlocked++; socket.close(); });
    page = await context.newPage();
    page.setDefaultTimeout(12000);
    page.on('pageerror', error => report.errors.push({ kind: 'pageerror', message: error.message }));
    page.on('console', message => { if (message.type() === 'error') report.consoleErrors.push(message.text()); });

    group = 'history-disabled-main-world';
    step = 'initialize weak-identity production fixture';
    await install(mainURL);
    const identity = await page.evaluate(() => ({ stableID: new URL(location.href).searchParams.has('mtid') || !!document.querySelector('[data-thread-id], [data-session-thread-id]'), testMode: '__GCE_TEST_MODE__' in window, testAPI: '__GCE_TEST_API__' in window }));
    check('real conversation evidence activates without stable IDs or test hooks', () => assert.deepEqual(identity, { stableID: false, testMode: false, testAPI: false }));
    await page.evaluate(() => {
        window.fixtureFAB = document.querySelector('.gce-fab');
        window.fixtureFABRemovals = 0;
        new MutationObserver(records => {
            for (const record of records) for (const node of record.removedNodes)
                if (node === window.fixtureFAB || node.contains?.(window.fixtureFAB)) window.fixtureFABRemovals++;
        }).observe(document.body, { childList: true, subtree: true });
    });
    await page.evaluate(({ html, url }) => { document.querySelector('main').insertAdjacentHTML('beforeend', html); history.pushState({}, '', url); }, { html: turn(2), url: routeURL(2) });
    await waitForCount(2);
    let output = await openPanel(2);
    check('two history-disabled turns survive a wrapped pushState follow-up', () => {
        assert.ok(output.includes(prompt(1)) && output.includes(prompt(2)));
        assert.equal((output.match(/You said:/g) || []).length, 2);
    });
    await closePanel();
    const counts = [2];
    for (let n = 3; n <= 16; n++) {
        step = `history-disabled follow-up ${n}`;
        await page.evaluate(html => document.querySelector('main').insertAdjacentHTML('beforeend', html), turn(n));
        if (n % 3 === 0) await waitForCount(n); // Google may mount and the observer may capture before the URL changes.
        const native = n % 2 === 0;
        const replace = n % 3 === 0;
        await page.evaluate(({ url, native, replace }) => {
            const method = replace ? 'replaceState' : 'pushState';
            const retained = replace ? window.fixtureNativeReplace : window.fixtureNativePush;
            (native ? retained : history[method]).call(history, {}, '', url);
        }, { url: routeURL(n), native, replace });
        await page.waitForTimeout(native ? 750 : 400); // Observe the rewrite, not merely an earlier cached badge.
        await waitForCount(n);
        counts.push(Number(await page.locator('.gce-fab-badge').textContent()));
    }
    report.observations.followupCachedCounts = counts;
    check('all sixteen turns survive wrapped, retained-native and already-captured-tail updates', () => assert.deepEqual(counts, Array.from({ length: 15 }, (_, n) => n + 2)));
    const retainedUI = await page.evaluate(() => ({ sameFAB: document.querySelector('.gce-fab') === window.fixtureFAB, removals: window.fixtureFABRemovals }));
    check('proved DOM-first follow-ups keep the original FAB without removal', () => assert.deepEqual(retainedUI, { sameFAB: true, removals: 0 }));
    output = await openPanel(16);
    check('the finished preview contains every ordered prompt exactly once', () => {
        let previous = -1;
        for (let n = 1; n <= 16; n++) {
            assert.equal(output.split(`You said: ${prompt(n)}`).length - 1, 1);
            const position = output.indexOf(`You said: ${prompt(n)}`);
            assert.ok(position > previous);
            previous = position;
        }
    });
    await page.locator('#gce-md-fm').uncheck();
    await page.waitForTimeout(350);
    const withDates = await page.locator('#gce-md-preview').inputValue();
    await page.locator('#gce-md-dates').uncheck();
    await page.waitForTimeout(350);
    const withoutDates = await page.locator('#gce-md-preview').inputValue();
    check('date-looking authored prose is preserved without invented turn timestamps', () => {
        assert.equal(withDates, withoutDates);
        assert.equal(withoutDates.split('2026-12-07 at 10:00').length - 1, 16);
    });
    const exported = await downloadMarkdown();
    check('the actual downloaded Markdown contains all sixteen turns', () => {
        assert.equal((exported.match(/You said:/g) || []).length, 16);
        for (let n = 1; n <= 16; n++) assert.ok(exported.includes(prompt(n)));
    });
    await page.locator('button[aria-label="New thread"]').click();
    await page.evaluate(({ html, url }) => { history.pushState({}, '', url); document.querySelector('main').insertAdjacentHTML('beforeend', html); }, { html: turn(17), url: routeURL(17) });
    await waitForCount(1);
    output = await openPanel(1);
    check('explicit New thread excludes all sixteen retained old turns', () => {
        assert.ok(output.includes(prompt(17)));
        for (let n = 1; n <= 16; n++) assert.ok(!output.includes(`You said: ${prompt(n)}`));
    });
    await closePanel();

    group = 'history-disabled-isolated-world';
    step = 'execute production source in an isolated JavaScript world';
    const isolatedHooks = await install(isolatedURL, { isolated: true });
    check('isolated production execution exposes no internal test API', () => assert.deepEqual(isolatedHooks, { testMode: false, testAPI: false }));
    const untouchedPageHistory = await page.evaluate(() => history.pushState === window.fixtureNativePush && history.replaceState === window.fixtureNativeReplace);
    check('the main-page history functions remain outside the isolated-world wrapper', () => assert.equal(untouchedPageHistory, true));
    await page.evaluate(({ html, url }) => { window.fixtureNativePush.call(history, {}, '', url); document.querySelector('main').insertAdjacentHTML('beforeend', html); }, { html: turn(2), url: routeURL(2) });
    await page.waitForTimeout(750);
    await waitForCount(2);
    output = await openPanel(2);
    check('missed page-world history hooks still preserve both turns', () => {
        assert.ok(output.includes(prompt(1)) && output.includes(prompt(2)));
        assert.equal((output.match(/You said:/g) || []).length, 2);
    });
    const isolatedDownload = await downloadMarkdown();
    check('isolated-world production event handlers download both turns', () => {
        assert.ok(isolatedDownload.includes(prompt(1)) && isolatedDownload.includes(prompt(2)));
        assert.equal((isolatedDownload.match(/You said:/g) || []).length, 2);
    });

    group = 'history-disabled-identity-and-dates';
    step = 'repeated DOM identities and prompts';
    await install(identityURL, { count: 2 });
    output = await openPanel(2);
    check('duplicate rendered IDs and repeated prompts retain separate responses', () => {
        assert.equal(output.split(`You said: ${repeatedPrompt}`).length - 1, 2);
        assert.ok(output.includes(answer(1)) && output.includes(answer(2)));
        assert.equal(output.split(metadataDate).length - 1, 1);
    });
    await closePanel();
    await page.evaluate(({ user, body }) => {
        const root = document.querySelectorAll('article')[1];
        root.querySelector('.ilZyRc > div').textContent = user;
        root.querySelector('[data-xid="VpUvz"] p').textContent = body;
        root.querySelector('time').remove();
    }, { user: prompt(3), body: answer(3) });
    await waitForCount(3);
    output = await openPanel(3);
    check('recycling a root retains its former snapshot and adds the distinct new prompt', () => {
        assert.equal((output.match(/You said:/g) || []).length, 3);
        for (let n = 1; n <= 3; n++) assert.ok(output.includes(answer(n)));
        assert.equal(output.split(metadataDate).length - 1, 1);
    });
    await closePanel();

    group = 'protected-history-method';
    step = 'initialize with a non-writable history method';
    await install(protectedURL, { lockPush: true });
    const protectedState = await page.evaluate(() => ({ same: history.pushState === window.fixtureNativePush, writable: Object.getOwnPropertyDescriptor(history, 'pushState').writable, active: !!document.querySelector('.gce-fab') }));
    check('a protected history method stays intact while production initialization succeeds', () => assert.deepEqual(protectedState, { same: true, writable: false, active: true }));
    const nativeSemantics = await page.evaluate(() => {
        const result = history.replaceState({}, '', `${location.href}&native-contract=1`);
        const before = location.href;
        let exception = '';
        try { history.replaceState({}, '', 'https://example.invalid/not-google'); }
        catch (error) { exception = error.name; }
        return { returnedUndefined: result === undefined, exception, unchangedAfterException: location.href === before };
    });
    check('history instrumentation preserves native return values and exceptions', () => assert.deepEqual(nativeSemantics, { returnedUndefined: true, exception: 'SecurityError', unchangedAfterException: true }));
    await page.evaluate(({ html, url }) => { document.querySelector('main').insertAdjacentHTML('beforeend', html); window.fixtureNativeReplace.call(history, {}, '', url); }, { html: turn(2), url: routeURL(2) });
    await page.waitForTimeout(750);
    await waitForCount(2);
    output = await openPanel(2);
    check('native navigation remains discoverable when a history wrapper could not be installed', () => assert.ok(output.includes(prompt(1)) && output.includes(prompt(2))));
    await closePanel();

    group = 'document-start-application-history';
    step = 'run the production source before fixture page scripts';
    await page.addInitScript({ content: source });
    await page.goto(earlyURL, { waitUntil: 'domcontentloaded' });
    await waitForCount(1);
    const earlyState = await page.evaluate(() => ({ capturedDuringLoading: window.fixtureCapturedLoading, capturedHookIsCurrent: window.fixtureEarlyHistory === history.pushState, testAPI: '__GCE_TEST_API__' in window }));
    report.observations.documentStartHistory = earlyState;
    check('fixture application captures navigation during loading without test hooks', () => {
        assert.equal(earlyState.capturedDuringLoading, true);
        assert.equal(earlyState.testAPI, false);
    });
    await page.evaluate(({ html, url }) => { document.querySelector('main').insertAdjacentHTML('beforeend', html); window.fixtureEarlyHistory.call(history, {}, '', url); }, { html: turn(2), url: routeURL(2) });
    await page.waitForTimeout(750);
    await waitForCount(2);
    output = await openPanel(2);
    check('page navigation captured during loading preserves both history-disabled turns', () => assert.ok(output.includes(prompt(1)) && output.includes(prompt(2))));
    await closePanel();

    group = 'fixture-boundaries';
    check('all intercepted requests stayed local or were blocked', () => assert.ok(report.network.intercepted.filter(item => item.action === 'fulfilled-local-fixture').length === 5 && report.network.intercepted.every(item => ['fulfilled-local-fixture', 'aborted'].includes(item.action))));
    check('production execution has no uncaught page errors', () => assert.equal(report.errors.length, 0));
    check('production execution has no console errors', () => assert.equal(report.consoleErrors.length, 0));
    report.status = 'passed';
} catch (error) {
    report.status = browser ? 'failed' : 'blocked';
    report.errors.push({ kind: browser ? 'runner' : 'environment', group, step, name: error.name, message: error.message });
    process.exitCode = 1;
} finally {
    if (browser) await browser.close();
    report.finishedAt = new Date().toISOString();
    report.assertionCount = report.assertions.length;
    report.passedAssertions = report.assertions.filter(item => item.status === 'passed').length;
    report.groups = [...new Set(report.assertions.map(item => item.group))].map(name => ({
        name, assertions: report.assertions.filter(item => item.group === name).length,
        passed: report.assertions.filter(item => item.group === name && item.status === 'passed').length,
        failed: report.assertions.filter(item => item.group === name && item.status === 'failed').length
    }));
    process.stdout.write(JSON.stringify(report, null, 2) + '\n');
}
