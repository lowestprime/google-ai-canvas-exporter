import test from 'node:test';
import assert from 'node:assert/strict';
import { loadUserscript, readRepoFile } from './load-userscript.mjs';

// Synthetic DOM fixtures, including production initialization; these are not live Google tests.
const first = readRepoFile('test/fixtures/virtual-turn-1.html');
const second = readRepoFile('test/fixtures/virtual-turn-2.html');
const third = second.replaceAll('virtual-2', 'virtual-3').replaceAll('Second virtual', 'Third virtual');
const page = (turns = first) => `<!doctype html><html><head></head><body><main jsname="coFSxe">${turns}</main></body></html>`;
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
async function until(check, message, timeout = 2000) {
    const deadline = Date.now() + timeout;
    while (!check() && Date.now() < deadline) await delay(20);
    assert.ok(check(), message);
}
function fixture(t, html = page(), options = {}) {
    const ctx = loadUserscript(html, 'https://www.google.com/search?udm=50&q=fixture', options);
    t.after(() => ctx.dom.window.close());
    return ctx;
}

test('reconcile restores a removed FAB and its style with a complete cached conversation', t => {
    const { api, document } = fixture(t);
    api.resetRouteState(api.deriveRouteKey());
    api.captureMountedTurns();
    api.reconcileTargetState();
    document.querySelector('.gce-fab').remove();
    document.getElementById('gce-styles').remove();
    api.reconcileTargetState();
    assert.equal(document.querySelectorAll('.gce-fab').length, 1);
    assert.ok(document.getElementById('gce-styles'));
    assert.equal(api.getUIState().badge, '1');
});

test('production watchdog preserves history and the same FAB across an already-populated same-route replacement host', async t => {
    const { document } = fixture(t, page(), { testMode: false });
    await until(() => document.querySelector('.gce-fab'), 'initial complete conversation should activate');
    const originalFAB = document.querySelector('.gce-fab');
    const replacement = document.createElement('main');
    replacement.setAttribute('jsname', 'coFSxe');
    replacement.innerHTML = second;
    document.querySelector('main').replaceWith(replacement);
    await delay(650); // Pass the host-disconnect watchdog tick before checking recovery.
    await until(() => document.querySelector('.gce-fab'), 'reopened conversation must recover without another mutation');
    assert.equal(document.querySelectorAll('.gce-fab').length, 1);
    assert.equal(document.querySelector('.gce-fab-badge').textContent, '2');
    assert.equal(document.querySelector('.gce-fab'), originalFAB);
    // A distinct third turn verifies observer rebinding, rather than reintroducing a cached first turn.
    replacement.insertAdjacentHTML('beforeend', third);
    await until(() => document.querySelector('.gce-fab-badge')?.textContent === '3', 'replacement host must remain observed');
});

test('a different mtid tears down prior history before a replacement conversation host activates', async t => {
    const { document, window } = fixture(t, page(), { testMode: false });
    await until(() => document.querySelector('.gce-fab'), 'initial complete conversation should activate');
    const originalFAB = document.querySelector('.gce-fab');
    window.history.pushState({}, '', '/search?udm=50&q=other&mtid=other-thread');
    await until(() => !document.querySelector('.gce-fab'), 'a real thread boundary must remove the earlier export UI');
    const replacement = document.createElement('main');
    replacement.setAttribute('jsname', 'coFSxe');
    replacement.innerHTML = second;
    document.querySelector('main').replaceWith(replacement);
    await until(() => document.querySelector('.gce-fab'), 'the new thread should activate from its own content');
    assert.equal(document.querySelector('.gce-fab-badge').textContent, '1');
    assert.notEqual(document.querySelector('.gce-fab'), originalFAB);
});

test('production watchdog repairs a detached FAB and removed style while the host stays mounted', async t => {
    const { document } = fixture(t, page(), { testMode: false });
    await until(() => document.querySelector('.gce-fab'), 'initial FAB should appear');
    document.querySelector('.gce-fab').remove();
    document.getElementById('gce-styles').remove();
    await until(() => document.querySelector('.gce-fab') && document.getElementById('gce-styles'), 'detached UI should be recreated');
    assert.equal(document.querySelectorAll('.gce-fab').length, 1);
});

test('production initializes a delayed reopened conversation without history sidebar metadata', async t => {
    const { document } = fixture(t, page(''), { testMode: false });
    await delay(80);
    assert.equal(document.querySelector('.gce-fab'), null);
    document.querySelector('main').innerHTML = first;
    await until(() => document.querySelector('.gce-fab'), 'delayed history-off conversation must activate');
    assert.equal(document.querySelector('[data-thread-id]'), null);
});

test('a response-root mutation is captured even without a traditional segment wrapper', async t => {
    const { api, document } = fixture(t, page('<div class="ilZyRc R7mRQb"><div role="heading">You said: standalone prompt</div></div>'));
    api.resetRouteState(api.deriveRouteKey());
    api.startObserver(document.querySelector('main'));
    document.querySelector('main').insertAdjacentHTML('beforeend', '<div data-xid="VpUvz"><p>A standalone response with sufficient substantive text.</p></div>');
    await until(() => api.getCachedTurns().length === 1, 'response-root insertion must be captured');
    assert.equal(api.getCachedTurns()[0].prompt, 'standalone prompt');
});

test('removing a prompt label schedules a fresh snapshot instead of leaving stale content', async t => {
    const { api, document } = fixture(t);
    api.resetRouteState(api.deriveRouteKey());
    api.captureMountedTurns();
    api.startObserver(document.querySelector('main'));
    const captures = api.debugStats.turnCaptures;
    document.querySelector('.iMqumd').remove();
    await until(() => api.debugStats.turnCaptures > captures, 'child removals in a known prompt must be observed');
});

test('timestamp-only attribute changes schedule capture', async t => {
    const { api, document } = fixture(t);
    const time = document.createElement('time');
    time.setAttribute('datetime', '2026-12-04T10:00:00Z');
    document.querySelector('.CKgc1d').prepend(time);
    api.resetRouteState(api.deriveRouteKey());
    api.captureMountedTurns();
    api.startObserver(document.querySelector('main'));
    const captures = api.debugStats.turnCaptures;
    time.setAttribute('datetime', '2026-12-05T10:00:00Z');
    await until(() => api.debugStats.turnCaptures > captures, 'datetime changes must schedule capture');
});

test('queued idle work cannot capture turns after a route reset', async t => {
    const { api, document, window } = fixture(t);
    api.resetRouteState(api.deriveRouteKey());
    const idle = [];
    window.requestIdleCallback = callback => { idle.push(callback); return idle.length; };
    api.scheduleDiscovery(document.querySelector('main'));
    await until(() => idle.length === 1, 'discovery should queue one idle callback');
    api.resetRouteState(api.deriveRouteKey());
    idle.shift()();
    assert.equal(api.getCachedTurns().length, 0, 'old generation must not repopulate a cleared route');
    assert.equal(api.debugStats.scheduledWork, 0);
});

test('queued discovery ignores detached canvas roots', async t => {
    const { api, document, window } = fixture(t, page(''));
    api.resetRouteState(api.deriveRouteKey());
    const idle = [];
    window.requestIdleCallback = callback => { idle.push(callback); return idle.length; };
    const template = document.createElement('template');
    template.innerHTML = readRepoFile('test/fixtures/modern-canvas-only.html');
    const canvas = template.content.querySelector('[aria-label="Canvas"]');
    document.body.append(canvas);
    api.scheduleDiscovery(canvas);
    await until(() => idle.length === 1, 'canvas discovery should be queued');
    canvas.remove();
    idle.shift()();
    assert.equal(api.getRegistry().length, 0, 'a detached queued canvas must not leak into the current export');
});

test('production recovery stays inactive after navigating to ordinary Search or empty AI Mode', async t => {
    const { document, window } = fixture(t, page(), { testMode: false });
    await until(() => document.querySelector('.gce-fab'), 'initial FAB should appear');
    for (const route of ['/search?q=ordinary', '/search?udm=50']) {
        window.history.pushState({}, '', route);
        await until(() => !document.querySelector('.gce-fab'), 'off-target navigation must clear UI');
        document.querySelector('main').innerHTML = second;
        await delay(650);
        assert.equal(document.querySelector('.gce-fab'), null);
        assert.equal(document.getElementById('gce-styles'), null);
    }
});

test('same-route virtualized child replacement preserves detached turns across an empty mount', async t => {
    const { api, document } = fixture(t);
    api.resetRouteState(api.deriveRouteKey());
    api.captureMountedTurns();
    api.reconcileRoute();
    const host = document.querySelector('main');
    host.replaceChildren();
    await delay(350);
    assert.deepEqual(Array.from(api.getCachedTurns(), turn => turn.prompt), ['First virtual prompt']);
    host.innerHTML = second;
    await until(() => api.getCachedTurns().length === 2, 'virtualized replacement must retain the earlier turn');
    host.innerHTML = first;
    await delay(350);
    assert.deepEqual(Array.from(api.getCachedTurns(), turn => turn.prompt), ['First virtual prompt', 'Second virtual prompt']);
});

test('URL-first thread navigation does not recapture old turns before a delayed same-host replacement', async t => {
    const { api, document, window } = fixture(t);
    api.resetRouteState(api.deriveRouteKey());
    api.captureMountedTurns();
    api.reconcileRoute();
    window.history.pushState({}, '', '/search?udm=50&q=next-thread');
    api.reconcileRoute();
    await delay(350);
    assert.equal(api.getCachedTurns().length, 0, 'previous-route DOM must not become evidence for the new thread');
    document.querySelector('main').innerHTML = second;
    await until(() => api.getCachedTurns().length === 1, 'new thread should become exportable after its DOM arrives');
    assert.deepEqual(Array.from(api.getCachedTurns(), turn => turn.prompt), ['Second virtual prompt']);
});

test('route ownership releases an in-place turn rewrite but not a timestamp-only refresh', async t => {
    const { api, document, window } = fixture(t);
    const turn = document.querySelector('.CKgc1d');
    const time = document.createElement('time');
    time.dateTime = '2026-12-04T10:00:00Z';
    turn.prepend(time);
    api.resetRouteState(api.deriveRouteKey());
    api.captureMountedTurns();
    window.history.pushState({}, '', '/search?udm=50&q=rewritten-thread');
    api.reconcileRoute();
    time.dateTime = '2026-12-05T10:00:00Z';
    await delay(350);
    assert.equal(api.getCachedTurns().length, 0, 'date updates alone cannot claim an old turn for a new route');
    turn.querySelector('[role="heading"]').textContent = 'You said: Rewritten prompt';
    turn.querySelector('.n6owBd').textContent = 'A rewritten response in a reused wrapper and stable ID.';
    await until(() => api.getCachedTurns().length === 1, 'changed substantive content should release the reused node');
    assert.equal(api.getCachedTurns()[0].prompt, 'Rewritten prompt');
    assert.equal(api.getCachedTurns()[0].id, 'dom:virtual-1');
});

test('a new turn node mounted before the URL signal remains eligible despite a reused stable ID', async t => {
    const { api, document, window } = fixture(t);
    api.resetRouteState(api.deriveRouteKey());
    api.captureMountedTurns();
    const host = document.querySelector('main');
    host.innerHTML = second.replace('virtual-2', 'virtual-1');
    window.history.pushState({}, '', '/search?udm=50&q=dom-first-thread');
    api.reconcileRoute();
    await until(() => api.getCachedTurns().length === 1, 'new DOM nodes must be eligible after the matching route arrives');
    assert.deepEqual(Array.from(api.getCachedTurns(), turn => turn.prompt), ['Second virtual prompt']);
});

test('returning to a previous route can reuse its unchanged original nodes', async t => {
    const { api, document, window } = fixture(t);
    api.resetRouteState(api.deriveRouteKey());
    api.captureMountedTurns();
    const host = document.querySelector('main');
    const original = host.firstElementChild;
    host.innerHTML = second;
    window.history.pushState({}, '', '/search?udm=50&q=other-thread');
    api.reconcileRoute();
    await until(() => api.getCachedTurns().length === 1, 'other thread should activate');
    assert.equal(api.getCachedTurns()[0].prompt, 'Second virtual prompt');
    host.replaceChildren(original);
    window.history.pushState({}, '', '/search?udm=50&q=fixture');
    api.reconcileRoute();
    await until(() => api.getCachedTurns().length === 1, 'returning to the owning route should activate');
    assert.equal(api.getCachedTurns()[0].prompt, 'First virtual prompt');
});

test('route ownership rejects unchanged side-canvas source and accepts its substantive edit', async t => {
    const { api, document, window } = fixture(t, readRepoFile('test/fixtures/modern-canvas-only.html'));
    api.resetRouteState(api.deriveRouteKey());
    api.scanCanvases(document);
    assert.equal(api.getRegistry().length, 1);
    window.history.pushState({}, '', '/search?udm=50&q=next-canvas-thread');
    api.reconcileRoute();
    await delay(350);
    assert.equal(api.getRegistry().length, 0, 'old side-canvas source must not cross routes');
    const source = document.querySelector('[data-xid="mnldjf"]');
    source.textContent = source.textContent.replace('Modern Fixture Dashboard', 'Edited Fixture Dashboard');
    await until(() => api.getRegistry().length === 1, 'substantively changed canvas source should be eligible');
    assert.equal(api.getRegistry()[0].title, 'Edited Fixture Dashboard');
});

test('late inline preload cannot reclaim identical source from a preceding route', t => {
    const { api, document, window } = fixture(t, readRepoFile('test/fixtures/inline-canvas-only.html'));
    const iframe = document.querySelector('.MngkG iframe');
    const source = label => `<!doctype html><html><head><title>${label}</title><style>body{background:#111;color:#eee}</style></head><body><main id="root">Interactive source used only by the synthetic regression fixture.</main><script type="module">const root=document.querySelector('#root');root.textContent='${label}';root.dataset.ready='yes';root.dataset.fixture='local';root.dataset.done='true';</script></body></html>`;
    const firstSource = source('Original inline canvas');
    api.resetRouteState(api.deriveRouteKey());
    assert.ok(api.registerInlineCanvasSource(iframe, firstSource));
    window.history.pushState({}, '', '/search?udm=50&q=new-inline-thread');
    api.resetRouteState(api.deriveRouteKey());
    const message = html => ({ source: iframe.contentWindow, origin: new URL(iframe.src).origin,
        data: { channel: 'gce-inline-canvas-v1', kind: 'preload', html } });
    assert.equal(api.receiveInlineCanvasMessage(message(firstSource)), false);
    assert.equal(api.getRegistry().length, 0);
    assert.equal(api.receiveInlineCanvasMessage(message(source('New inline canvas'))), true);
    assert.equal(api.getRegistry().length, 1);
});

test('rejecting an old inline canvas cannot make its unchanged mixed text turn look newly owned', async t => {
    const { api, document, window } = fixture(t, readRepoFile('test/fixtures/inline-canvas-mixed.html'));
    const iframe = document.querySelector('.MngkG iframe');
    const html = '<!doctype html><html><head><title>Original mixed canvas</title><style>body{background:#111;color:#eee}</style></head><body><main id="root">Local mixed-content regression fixture.</main><script type="module">const root=document.querySelector("#root");root.textContent="Original mixed canvas";root.dataset.ready="yes";root.dataset.fixture="local";root.dataset.done="true";</script></body></html>';
    api.resetRouteState(api.deriveRouteKey());
    assert.ok(api.registerInlineCanvasSource(iframe, html));
    api.captureMountedTurns();
    assert.equal(api.getCachedTurns().length, 3);
    assert.equal(api.getRegistry().length, 1);
    window.history.pushState({}, '', '/search?udm=50&q=next-mixed-thread');
    api.reconcileRoute();
    await delay(350);
    assert.equal(api.getRegistry().length, 0, 'old canvas source is quarantined');
    assert.equal(api.getCachedTurns().length, 0, 'losing cached canvas eligibility is not a substantive DOM change');
    assert.equal(api.getUIState().fab, false);
});
