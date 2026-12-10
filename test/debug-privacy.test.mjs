import test from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM, VirtualConsole } from 'jsdom';
import { readRepoFile } from './load-userscript.mjs';

const source = readRepoFile('userscript/Google_AI_Canvas_Exporter.user.js');
const secrets = {
    prompt: 'PRIVATE_PROMPT_f9f2c1', response: 'PRIVATE_RESPONSE_7a60e3',
    title: 'PRIVATE_TITLE_a32e77', thread: 'PRIVATE_THREAD_b78d35',
    query: 'PRIVATE_QUERY_5231a2', html: 'PRIVATE_CANVAS_HTML_402b19',
    timestamp: '2026-12-05T11:42:17-08:00'
};
const privateURL = `https://www.google.com/search?udm=50&q=${secrets.query}`;
const privateHTML = `<!doctype html><html><head><title>${secrets.title}</title></head><body>
    <button data-thread-id="${secrets.thread}" aria-current="page">${secrets.title}</button>
    <main jsname="coFSxe"><article class="CKgc1d" data-ved="${secrets.thread}">
    <div class="ilZyRc R7mRQb"><div>${secrets.prompt}</div></div>
    <time class="kwdzO" datetime="${secrets.timestamp}">Sensitive displayed timestamp</time>
    <section data-xid="VpUvz"><p>${secrets.response} with sufficient additional detail for extraction.</p></section>
    </article></main></body></html>`;
const eventNames = new Set([
    'frame.shim', 'frame.blob', 'frame.forwarded', 'top.ready',
    'canvas.legacy-source', 'canvas.inline', 'canvas.modern', 'canvas.legacy',
    'bridge.rejected', 'bridge.shim', 'bridge.blob', 'bridge.preload', 'export.html',
    'prompt.heading', 'prompt.mixed', 'prompt.container', 'prompt.copy-label', 'prompt.legacy', 'prompt.empty',
    'date.datetime', 'date.label', 'date.missing', 'route.reset', 'discovery.run',
    'observer.bind', 'ui.created', 'ui.restored', 'ui.ready', 'ui.waiting', 'ui.off-target',
    'history.unavailable', 'route.observe.push', 'route.observe.replace', 'route.observe.poll', 'route.observe.history',
    'route.continue.stable', 'route.continue.metadata', 'route.continue.append', 'route.continue.navigation',
    'route.boundary.intent', 'route.boundary.history', 'route.boundary.identity', 'route.boundary.unproven',
    'route.boundary.off-target', 'route.pending', 'route.restore', 'cache.recycled', 'cache.collision',
    'canvas.navigation-blocked'
]);
const stateTypes = {
    aiMode: 'boolean', routeCandidate: 'boolean', hostConnected: 'boolean',
    observerConnected: 'boolean', fabConnected: 'boolean', turns: 'number',
    datedTurns: 'number', canvases: 'number', pendingRoots: 'number', hydrating: 'boolean',
    strongIdentity: 'boolean', weakIdentity: 'boolean', pendingContinuity: 'boolean', navigationPending: 'boolean',
    lastMountedSegments: 'number', lastQuarantinedSegments: 'number', lastRejectedSegments: 'number'
};

function debugFixture(t, { debug = false, testMode = false, html = privateHTML, url = privateURL } = {}) {
    const logs = [];
    const io = { fetch: 0, xhr: 0, beacon: 0, socket: 0, storageReads: 0, storageWrites: 0 };
    const console = new VirtualConsole();
    for (const level of ['log', 'info', 'warn', 'error', 'debug', 'dir', 'table', 'trace'])
        console.on(level, (...args) => logs.push({ level, args }));
    const dom = new JSDOM(html, { url, runScripts: 'outside-only', pretendToBeVisual: true, virtualConsole: console });
    t.after(() => dom.window.close());
    const { window } = dom;
    window.fetch = (...args) => { io.fetch++; return Promise.reject(new Error('Unexpected fixture fetch')); };
    window.XMLHttpRequest = function () { io.xhr++; throw new Error('Unexpected fixture XHR'); };
    Object.defineProperty(window.navigator, 'sendBeacon', { configurable: true, value: () => { io.beacon++; return false; } });
    for (const key of ['WebSocket', 'EventSource'])
        window[key] = function () { io.socket++; throw new Error('Unexpected fixture socket'); };
    for (const key of ['localStorage', 'sessionStorage']) {
        Object.defineProperty(window, key, {
            configurable: true,
            value: {
                getItem() { io.storageReads++; return null; },
                setItem() { io.storageWrites++; },
                removeItem() { io.storageWrites++; },
                clear() { io.storageWrites++; }
            }
        });
    }
    if (testMode) window.__GCE_TEST_MODE__ = true;
    assert.equal((source.match(/const DEBUG = false;/g) || []).length, 1, 'source ships with diagnostics disabled');
    window.eval(debug ? source.replace('const DEBUG = false;', 'const DEBUG = true;') : source);
    return { dom, window, document: window.document, api: window.__GCE_TEST_API__, logs, io };
}

async function until(predicate, timeout = 2000) {
    const end = Date.now() + timeout;
    while (!predicate()) {
        if (Date.now() >= end) assert.fail('Fixture initialization did not complete');
        await new Promise(resolve => setTimeout(resolve, 20));
    }
}

function assertPrivate(report, logs) {
    assert.deepEqual(Object.keys(report).sort(), ['counters', 'enabled', 'state', 'version']);
    assert.equal(report.enabled, true);
    assert.match(report.version, /^\d+\.\d+\.\d+$/);
    assert.deepEqual(Object.keys(report.state).sort(), Object.keys(stateTypes).sort());
    for (const [name, value] of Object.entries(report.state)) {
        assert.equal(typeof value, stateTypes[name]);
        if (typeof value === 'number') assert.ok(Number.isSafeInteger(value) && value >= 0);
    }
    for (const [name, value] of Object.entries(report.counters)) {
        assert.ok(eventNames.has(name), `unexpected diagnostic event: ${name}`);
        assert.ok(Number.isSafeInteger(value) && value >= 0 && value <= 1_000_000_000);
    }
    for (const log of logs) {
        assert.equal(log.level, 'info');
        assert.ok(log.args.every(value => typeof value === 'string'), 'no DOM, Error or arbitrary object is logged');
        assert.match(log.args.join(' '), /^\[GCE\] v\d+\.\d+\.\d+ diagnostics enabled; run __GCE_DEBUG__\.report\(\)$/);
    }
    const serialized = JSON.stringify({ report, logs });
    for (const value of [...Object.values(secrets), privateURL, '<html', '<article', 'Sensitive displayed timestamp'])
        assert.ok(!serialized.includes(value), `diagnostics leaked a sentinel value: ${value}`);
}

function assertNoIO(io) {
    assert.deepEqual(io, { fetch: 0, xhr: 0, beacon: 0, socket: 0, storageReads: 0, storageWrites: 0 });
}

test('diagnostics ship disabled with no production debug/test API or console output', async t => {
    const { window, document, logs, io } = debugFixture(t);
    await until(() => document.querySelector('.gce-fab'));
    assert.equal(window.__GCE_DEBUG__, undefined);
    assert.equal(window.__GCE_TEST_API__, undefined);
    assert.deepEqual(logs, []);
    assertNoIO(io);
});

test('enabled production diagnostics expose only a source-free report and fixed banner', async t => {
    const { window, document, logs, io } = debugFixture(t, { debug: true });
    await until(() => document.querySelector('.gce-fab'));
    assert.equal(window.__GCE_TEST_API__, undefined);
    assert.deepEqual(Object.keys(window.__GCE_DEBUG__), ['report']);
    assert.ok(Object.isFrozen(window.__GCE_DEBUG__));
    const report = window.__GCE_DEBUG__.report();
    assertPrivate(report, logs);
    assert.equal(logs.length, 1, 'no per-prompt or per-canvas logs');
    assert.equal(report.state.turns, 1);
    assert.equal(report.state.datedTurns, 1);
    assert.ok(report.counters['prompt.container'] >= 1);
    assert.ok(report.counters['date.datetime'] >= 1);
    assert.ok(report.counters['observer.bind'] >= 1);
    assert.ok(report.counters['ui.created'] >= 1);
    assertNoIO(io);
});

test('report snapshots are defensive copies and repeated reads have no logging or IO effects', t => {
    const { window, logs, io } = debugFixture(t, { debug: true, testMode: true });
    const report = window.__GCE_DEBUG__.report();
    const before = JSON.stringify(report);
    report.version = secrets.title;
    report.counters['top.ready'] = -999;
    report.counters[secrets.prompt] = secrets.response;
    report.state.turns = -999;
    report.state[secrets.thread] = secrets.html;
    const next = window.__GCE_DEBUG__.report();
    assert.equal(JSON.stringify(next), before);
    assert.notEqual(next.counters, report.counters);
    assert.notEqual(next.state, report.state);
    for (let i = 0; i < 20; i++) assertPrivate(window.__GCE_DEBUG__.report(), logs);
    assert.equal(logs.length, 1);
    assertNoIO(io);
});

test('diagnostic event counts cover prompt/date fallbacks and route/UI changes without their content', t => {
    const { window, document, api, logs, io } = debugFixture(t, { debug: true, testMode: true });
    api.resetRouteState(api.deriveRouteKey());
    api.captureMountedTurns();
    api.reconcileTargetState();
    const probe = document.createElement('div');
    for (const html of [
        `<div class="ilZyRc R7mRQb"><div role="heading">${secrets.prompt}</div></div>`,
        `<div class="Ax52xb"><span class="sJvql">${secrets.prompt}</span></div>`,
        `<div class="ilZyRc R7mRQb"><button aria-label="Copy ${secrets.prompt}">Copy</button></div>`,
        `<div class="tonYlb">${secrets.prompt}</div>`,
        '<div class="ilZyRc R7mRQb"><button>Copy</button></div>'
    ]) {
        probe.innerHTML = html;
        api.extractUserText(probe.firstElementChild);
    }
    probe.innerHTML = '<article class="CKgc1d"><span class="L6HOGc">Sensitive displayed timestamp</span></article>';
    api.extractTurnDate(probe.firstElementChild);
    api.extractTurnDate(document.createElement('article'));
    document.querySelector('.gce-fab').remove();
    api.reconcileTargetState();
    window.history.replaceState({}, '', `/search?q=${secrets.query}`);
    api.reconcileTargetState();
    const report = window.__GCE_DEBUG__.report();
    assertPrivate(report, logs);
    for (const event of ['route.reset', 'prompt.container', 'prompt.heading', 'prompt.mixed', 'prompt.copy-label', 'prompt.legacy', 'prompt.empty', 'date.datetime', 'date.label', 'date.missing', 'ui.created', 'ui.restored', 'ui.off-target'])
        assert.ok(report.counters[event] >= 1, `missing event counter: ${event}`);
    assert.equal(logs.length, 1);
    assertNoIO(io);
});

test('HTML export diagnostics do not log or retain canvas title, source URL or HTML', t => {
    const { window, api, logs, io } = debugFixture(t, { debug: true, testMode: true });
    const widgetHTML = `<!doctype html><html><head><title>${secrets.title}</title></head><body><main>${secrets.html}</main><script>window.WidgetHelpers={};</script><script>const WH=window.WidgetHelpers; WH.createApp({title:'${secrets.title}'});</script></body></html>`;
    const output = api.buildExportHTML(widgetHTML, { title: secrets.title, srcURL: privateURL, meta: true, fullVP: true, isDark: true });
    assert.ok(output.includes(secrets.title), 'the content belongs in the requested export');
    const report = window.__GCE_DEBUG__.report();
    assertPrivate(report, logs);
    assert.equal(report.counters['export.html'], 1);
    assert.equal(logs.length, 1);
    assertNoIO(io);
});

test('weak-route diagnostics explain continuity without exposing private identity or mutating reports', t => {
    const html = privateHTML.replace(/<button data-thread-id=[\s\S]*?<\/button>/, '');
    const { window, document, api, logs, io } = debugFixture(t, { debug: true, testMode: true, html });
    api.resetRouteState(api.deriveRouteKey());
    api.reconcileRoute();
    const followup = document.querySelector('article').cloneNode(true);
    followup.setAttribute('data-ved', 'PRIVATE_SECOND_RENDER_SLOT');
    followup.querySelector('.ilZyRc > div').textContent = `${secrets.prompt} follow-up`;
    followup.querySelector('p').textContent = `${secrets.response} follow-up with sufficient detail.`;
    document.querySelector('main').append(followup);
    api.captureMountedTurns(); // The regression also depends on the observer winning this race.
    window.history.pushState({}, '', `/search?udm=50&q=${secrets.query}-next&mstk=PRIVATE_ROTATING_TOKEN`);
    api.reconcileRoute('pushState');
    const report = window.__GCE_DEBUG__.report();
    assertPrivate(report, logs);
    assert.equal(report.state.weakIdentity, true);
    assert.equal(report.state.strongIdentity, false);
    assert.equal(report.state.turns, 2);
    assert.equal(report.state.pendingContinuity, false);
    assert.equal(report.state.lastMountedSegments, 2);
    assert.ok(report.counters['route.observe.push'] >= 1);
    assert.ok(report.counters['route.continue.append'] >= 1);
    const snapshot = JSON.stringify(report);
    assert.equal(JSON.stringify(window.__GCE_DEBUG__.report()), snapshot, 'reading a report cannot increment extraction counters');
    for (const value of ['PRIVATE_SECOND_RENDER_SLOT', 'PRIVATE_ROTATING_TOKEN']) assert.ok(!snapshot.includes(value));
    assertNoIO(io);
});
