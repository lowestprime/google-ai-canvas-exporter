import test from 'node:test';
import assert from 'node:assert/strict';
import { loadUserscript, readRepoFile } from './load-userscript.mjs';

// History-disabled behavior is modeled by absent stable IDs, not by any private Google capture.
// These synthetic fixtures exercise the production extraction and lifecycle code.
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
const prompt = n => `History-off question ${n}: keep 2026-12-07 at 10:00 in the text.`;
const answer = n => `Substantive answer ${n} with enough detail to identify this conversation turn.`;
const route = n => `https://www.google.com/search?udm=50&q=${encodeURIComponent(prompt(n))}&mstk=history-turn-${n}`;
const turn = (n, { identity = `data-ved="history-${n}"`, user = prompt(n), body = answer(n), timestamp = '' } = {}) =>
    `<article class="CKgc1d" ${identity}><div class="ilZyRc R7mRQb"><div>${user}</div></div>${timestamp ? `<time datetime="${timestamp}">${timestamp}</time>` : ''}<section data-xid="VpUvz"><p>${body}</p></section></article>`;
const page = content => `<!doctype html><html><head><title>History-disabled fixture</title></head><body><button aria-label="New thread">New thread</button><main jsname="coFSxe">${content}</main></body></html>`;

async function until(check, message, timeout = 2500) {
    const deadline = Date.now() + timeout;
    while (!check() && Date.now() < deadline) await delay(20);
    assert.ok(check(), message);
}
function fixture(t, { content = turn(1), production = false, beforeEvaluate, expectNoStableIdentity = true, url = route(1), documentHTML } = {}) {
    const ctx = loadUserscript(documentHTML || page(content), url, { testMode: !production, beforeEvaluate });
    t.after(async () => {
        ctx.window.history.replaceState({}, '', '/search?q=history-fixture-cleanup');
        ctx.api?.reconcileRoute();
        await delay(40);
        ctx.dom.window.close();
    });
    if (expectNoStableIdentity) assert.equal(ctx.document.querySelector('[data-thread-id], [data-session-thread-id]'), null);
    if (expectNoStableIdentity) assert.equal(new URL(ctx.window.location.href).searchParams.has('mtid'), false);
    if (ctx.api) {
        ctx.api.resetRouteState(ctx.api.deriveRouteKey());
        ctx.api.reconcileRoute();
        ctx.api.captureMountedTurns();
    }
    return ctx;
}
function append(ctx, n, options) { ctx.document.querySelector('main').insertAdjacentHTML('beforeend', turn(n, options)); }
function updateRoute(ctx, n, kind) {
    const method = kind === 'poll' ? 'pushState' : kind;
    // Calling the browser's original prototype models navigation that missed the userscript wrapper.
    ctx.window.History.prototype[method].call(ctx.window.history, {}, '', route(n));
    ctx.api.reconcileRoute(kind);
    ctx.api.captureMountedTurns();
}
function cachedPrompts(ctx) { return Array.from(ctx.api.getCachedTurns(), item => item.prompt); }
function markdown(ctx, turnDates = true) {
    return ctx.api.buildConversationMarkdown({ turns: ctx.api.getCachedTurns(), title: 'History-disabled fixture', frontmatter: false, turnDates });
}
async function production(t, options) {
    const ctx = fixture(t, { ...options, production: true });
    assert.equal(ctx.window.__GCE_TEST_API__, undefined);
    await until(() => ctx.document.querySelector('.gce-fab'), 'initial history-disabled conversation should activate');
    return ctx;
}
async function preview(ctx) {
    ctx.document.querySelector('.gce-fab').click();
    await until(() => /hydration complete|partial hydration/.test(ctx.document.querySelector('#gce-preview-meta')?.textContent || ''), 'preview should finish its bounded hydration');
    return ctx.document.querySelector('#gce-md-preview').value;
}

for (const kind of ['pushState', 'replaceState', 'poll']) {
    for (const capturedBeforeURL of [false, true]) {
        test(`history-disabled ${kind} preserves two turns when the new tail is ${capturedBeforeURL ? 'already captured' : 'not yet captured'} before the URL changes`, t => {
            const ctx = fixture(t);
            append(ctx, 2);
            if (capturedBeforeURL) ctx.api.captureMountedTurns();
            updateRoute(ctx, 2, kind);
            assert.deepEqual(cachedPrompts(ctx), [prompt(1), prompt(2)]);
            assert.equal(ctx.api.getUIState().badge, '2');
            assert.equal(markdown(ctx), markdown(ctx, false), 'authored dates cannot become fabricated turn metadata');
        });
    }
}

test('sixteen history-disabled follow-ups preserve every ordered turn through wrapped and missed route observations', async t => {
    const ctx = fixture(t);
    const counts = [];
    for (let n = 2; n <= 16; n++) {
        append(ctx, n);
        updateRoute(ctx, n, ['pushState', 'poll'][n % 2]);
        counts.push(ctx.api.getCachedTurns().length);
    }
    t.diagnostic(`cached turn counts after 15 follow-ups: ${JSON.stringify(counts)}`);
    const result = await ctx.api.hydrateConversation();
    assert.equal(result.partial, false);
    assert.equal(result.turns, 16);
    assert.deepEqual(cachedPrompts(ctx), Array.from({ length: 16 }, (_, n) => prompt(n + 1)));
    assert.equal(new Set(ctx.api.getCachedTurns().map(item => item.id)).size, 16);
    assert.ok(ctx.api.getCachedTurns().every(item => item.timestamp === ''), 'missing timestamps stay missing');
    assert.equal(markdown(ctx), markdown(ctx, false));
});

for (const method of ['pushState', 'retained-native']) {
    test(`production initialization retains a URL-first history-disabled follow-up through ${method}`, async t => {
        let retainedPush;
        const ctx = await production(t, { beforeEvaluate: window => { retainedPush = window.history.pushState; } });
        if (method === 'pushState') ctx.window.history.pushState({}, '', route(2));
        else retainedPush.call(ctx.window.history, {}, '', route(2));
        await delay(method === 'pushState' ? 80 : 600); // Let the route hook or watchdog observe the URL first.
        append(ctx, 2);
        await delay(750);
        assert.equal(ctx.document.querySelector('.gce-fab-badge')?.textContent, '2');
        const output = await preview(ctx);
        assert.match(output, /History-off question 1:/);
        assert.match(output, /History-off question 2:/);
        assert.equal((output.match(/You said:/g) || []).length, 2);
    });
}

test('a non-writable history hook does not prevent production initialization or native-navigation discovery', async t => {
    let originalPush;
    const ctx = await production(t, { beforeEvaluate: window => {
        originalPush = window.history.pushState;
        Object.defineProperty(window.history, 'pushState', { value: originalPush, writable: false, configurable: false });
    } });
    assert.equal(ctx.window.history.pushState, originalPush, 'do not overwrite the protected browser method');
    assert.equal(Object.getOwnPropertyDescriptor(ctx.window.history, 'pushState').writable, false);
    append(ctx, 2);
    ctx.window.History.prototype.replaceState.call(ctx.window.history, {}, '', route(2));
    await delay(900);
    assert.equal(ctx.document.querySelector('.gce-fab-badge')?.textContent, '2');
    const output = await preview(ctx);
    assert.match(output, /History-off question 1:/);
    assert.match(output, /History-off question 2:/);
});

test('history wrappers preserve native return values and cross-origin navigation exceptions', async t => {
    const ctx = await production(t);
    const same = new URL(ctx.window.location.href);
    same.searchParams.set('fixture-state', 'changed');
    assert.equal(ctx.window.history.pushState({}, '', same.href), undefined);
    assert.throws(() => ctx.window.history.replaceState({}, '', 'https://example.invalid/not-google'), error => error.name === 'SecurityError');
    assert.equal(ctx.window.location.href, same.href);
    assert.ok(ctx.document.querySelector('.gce-fab'));
});

test('a positive host session change isolates old unmounted turns even when the weak URL stays unchanged', async t => {
    const ctx = await production(t, { content: '<div data-session-thread-id="session-A" hidden></div>' + turn(1) + turn(2), expectNoStableIdentity: false });
    ctx.document.querySelector('article').remove();
    await delay(350);
    assert.equal(ctx.document.querySelector('.gce-fab-badge').textContent, '2');
    ctx.document.querySelector('main').innerHTML = '<div data-session-thread-id="session-B" hidden></div>' + turn(3);
    await delay(900);
    assert.equal(ctx.document.querySelector('.gce-fab-badge')?.textContent, '1');
    const output = await preview(ctx);
    assert.match(output, /History-off question 3:/);
    assert.doesNotMatch(output, /History-off question [12]:/);
});

test('a New thread action keeps an old mounted prefix out of the new history-disabled export', async t => {
    const ctx = await production(t);
    ctx.document.querySelector('button[aria-label="New thread"]').click();
    ctx.window.history.pushState({}, '', route(2));
    append(ctx, 2);
    await delay(750);
    assert.equal(ctx.document.querySelector('.gce-fab-badge')?.textContent, '1');
    const output = await preview(ctx);
    assert.match(output, /History-off question 2:/);
    assert.doesNotMatch(output, /History-off question 1:/);
});

test('a disjoint replacement host on changed query is not proof that earlier history belongs to it', t => {
    const ctx = fixture(t);
    const replacement = ctx.document.createElement('main');
    replacement.setAttribute('jsname', 'coFSxe');
    replacement.innerHTML = turn(2);
    ctx.document.querySelector('main').replaceWith(replacement);
    updateRoute(ctx, 2, 'pushState');
    assert.deepEqual(cachedPrompts(ctx), [prompt(2)]);
});

test('moving an unchanged owned prefix into a replacement host preserves detached history on a weak follow-up', t => {
    const ctx = fixture(t, { content: turn(1) + turn(2) });
    ctx.document.querySelector('article').remove();
    ctx.api.captureMountedTurns();
    const oldHost = ctx.document.querySelector('main');
    const replacement = ctx.document.createElement('main');
    replacement.setAttribute('jsname', 'coFSxe');
    replacement.append(oldHost.querySelector('article'));
    replacement.insertAdjacentHTML('beforeend', turn(3));
    oldHost.replaceWith(replacement);
    updateRoute(ctx, 3, 'pushState');
    assert.deepEqual(cachedPrompts(ctx), [prompt(1), prompt(2), prompt(3)]);
});

test('a cloned matching prefix cannot transfer unmounted cache across ambiguous weak-route navigation', t => {
    const ctx = fixture(t, { content: turn(1) + turn(2) });
    ctx.document.querySelector('article').remove();
    ctx.api.captureMountedTurns();
    const replacement = ctx.document.createElement('main');
    replacement.setAttribute('jsname', 'coFSxe');
    replacement.innerHTML = turn(2) + turn(3);
    ctx.document.querySelector('main').replaceWith(replacement);
    updateRoute(ctx, 3, 'pushState');
    assert.deepEqual(cachedPrompts(ctx), [prompt(2), prompt(3)]);
    assert.doesNotMatch(markdown(ctx), /History-off question 1:/);
});

test('timestamp changes alone cannot authorize unrelated weak-route navigation', t => {
    const ctx = fixture(t, { content: turn(1, { timestamp: '2026-12-07T10:00:00Z' }) });
    ctx.document.querySelector('time').setAttribute('datetime', '2026-12-07T10:05:00Z');
    updateRoute(ctx, 2, 'pushState');
    assert.deepEqual(cachedPrompts(ctx), []);
    assert.equal(ctx.api.getUIState().fab, false);
});

for (const identity of ['data-ved="shared-render-slot"', 'id="shared-render-slot"']) {
    test(`simultaneous equal prompts with repeated ${identity.split('=')[0]} keep their separate answers`, t => {
        const user = 'Repeat this question at 10:00 on 2026-12-07.';
        const ctx = fixture(t, { content: turn(1, { identity, user }) + turn(2, { identity, user }) });
        assert.equal(ctx.api.getCachedTurns().length, 2);
        assert.equal(new Set(ctx.api.getCachedTurns().map(item => item.id)).size, 2);
        const output = markdown(ctx);
        assert.match(output, /Substantive answer 1/);
        assert.match(output, /Substantive answer 2/);
        assert.equal((output.match(/You said:/g) || []).length, 2);
        assert.equal(output, markdown(ctx, false));
    });
}

test('a recycled root with the same data-ved retains the previous prompt snapshot and the new turn', t => {
    const ctx = fixture(t, { content: turn(1, { identity: 'data-ved="recycled-slot"' }) });
    const root = ctx.document.querySelector('article');
    root.querySelector('.ilZyRc > div').textContent = prompt(2);
    root.querySelector('[data-xid="VpUvz"] p').textContent = answer(2);
    ctx.api.captureMountedTurns();
    assert.deepEqual(cachedPrompts(ctx), [prompt(1), prompt(2)]);
    assert.equal(new Set(ctx.api.getCachedTurns().map(item => item.id)).size, 2);
});

test('repeated anonymous prompts survive a history-disabled follow-up and late date capture without duplicates', t => {
    const user = 'Repeat this exact question.';
    const ctx = fixture(t, { content: turn(1, { identity: '', user }) });
    append(ctx, 2, { identity: '', user });
    updateRoute(ctx, 2, 'pushState');
    assert.equal(ctx.api.getCachedTurns().length, 2);
    const time = ctx.document.createElement('time');
    time.setAttribute('datetime', '2026-12-07T10:05:00Z');
    ctx.document.querySelectorAll('article')[1].append(time);
    ctx.api.captureMountedTurns();
    assert.equal(ctx.api.getCachedTurns().length, 2);
    assert.equal((markdown(ctx).match(/2026-12-07T10:05:00Z/g) || []).length, 1);
    assert.deepEqual(Array.from(ctx.api.getCachedTurns(), item => item.timestamp), ['', '2026-12-07T10:05:00Z']);
});


test('captured response streaming cannot invalidate the retained prompt proof for the next weak follow-up', t => {
    const ctx = fixture(t);
    ctx.document.querySelector('[data-xid="VpUvz"] p').textContent = 'The first response has finished streaming with a complete final explanation.';
    ctx.api.captureMountedTurns();
    append(ctx, 2);
    updateRoute(ctx, 2, 'replaceState');
    assert.deepEqual(cachedPrompts(ctx), [prompt(1), prompt(2)]);
    assert.match(ctx.api.getCachedTurns()[0].bodyMarkdown, /finished streaming/);
});

test('a new leading root before the retained anchor cannot transfer unmounted old history', t => {
    const ctx = fixture(t, { content: turn(1) + turn(2) });
    const host = ctx.document.querySelector('main');
    host.querySelector('article').remove();
    ctx.api.captureMountedTurns();
    host.insertAdjacentHTML('afterbegin', turn(3));
    append(ctx, 4);
    updateRoute(ctx, 4, 'pushState');
    assert.deepEqual(cachedPrompts(ctx), [prompt(3), prompt(4)]);
});

test('a changed baseline prompt before a later owned anchor cannot authorize weak continuation', t => {
    const ctx = fixture(t, { content: turn(1) + turn(2) });
    const changed = ctx.document.querySelector('article');
    changed.querySelector('.ilZyRc > div').textContent = prompt(3);
    changed.querySelector('[data-xid="VpUvz"] p').textContent = answer(3);
    append(ctx, 4);
    updateRoute(ctx, 4, 'pushState');
    assert.deepEqual(cachedPrompts(ctx), [prompt(3), prompt(4)]);
});

test('a stable-ID turn remount with corrected metadata refreshes its date without duplicating the turn', t => {
    const earlier = '2026-12-07T10:00:00Z';
    const corrected = '2026-12-07T11:00:00Z';
    const ctx = fixture(t, { content: turn(1, { timestamp: earlier }), url: route(1) + '&mtid=date-remount-thread', expectNoStableIdentity: false });
    ctx.document.querySelector('main').innerHTML = turn(1, { timestamp: corrected });
    ctx.api.captureMountedTurns();
    assert.equal(ctx.api.getCachedTurns().length, 1);
    assert.equal(ctx.api.getCachedTurns()[0].timestamp, corrected);
    assert.doesNotMatch(markdown(ctx), new RegExp(earlier));
    assert.equal(markdown(ctx).split(corrected).length - 1, 1);
});


test('New thread blocks a retained canvas even if its source streams, then accepts a genuinely new canvas node', async t => {
    const documentHTML = readRepoFile('test/fixtures/modern-canvas-mixed.html').replace('<body>', '<body><button aria-label="New thread">New thread</button>');
    const ctx = await production(t, { documentHTML });
    assert.ok(ctx.document.querySelector('.gce-fab-dot.on'), 'initial mixed conversation should be recognized');
    const oldCanvas = ctx.document.querySelector('section[aria-label="Canvas"]');
    ctx.document.querySelector('button[aria-label="New thread"]').click();
    await until(() => !ctx.document.querySelector('.gce-fab'), 'explicit New thread must withdraw previous conversation and canvas actions');
    const source = oldCanvas.querySelector('[data-xid="mnldjf"] .ZAjsj');
    source.textContent = source.textContent.replace('Mixed Modern Canvas', 'Old canvas still streaming');
    await delay(750);
    assert.equal(ctx.document.querySelector('.gce-fab'), null, 'editing a retained old source is not new-thread ownership');
    const freshCanvas = oldCanvas.cloneNode(true);
    freshCanvas.querySelector('[data-xid="mnldjf"] .ZAjsj').textContent = source.textContent.replace('Old canvas still streaming', 'New-thread canvas');
    ctx.document.body.append(freshCanvas);
    await until(() => ctx.document.querySelector('.gce-fab'), 'a new canvas root should supply independent evidence');
    assert.equal(ctx.document.querySelector('.gce-fab-dot.on'), null, 'old conversation text remains excluded');
    ctx.document.querySelector('.gce-fab').click();
    const titles = Array.from(ctx.document.querySelectorAll('.gce-canvas-card .gce-ct'), item => item.textContent);
    assert.deepEqual(titles, ['New-thread canvas']);
});

test('a proved history-disabled follow-up retains its existing canvas and conversation export', async t => {
    const documentHTML = readRepoFile('test/fixtures/modern-canvas-mixed.html');
    const ctx = await production(t, { documentHTML });
    const originalFAB = ctx.document.querySelector('.gce-fab');
    append(ctx, 2);
    ctx.window.history.pushState({}, '', route(2));
    await delay(750);
    assert.equal(ctx.document.querySelector('.gce-fab'), originalFAB);
    const output = await preview(ctx);
    assert.match(output, /Build a dashboard/);
    assert.match(output, /History-off question 2:/);
    const titles = Array.from(ctx.document.querySelectorAll('.gce-canvas-card .gce-ct'), item => item.textContent);
    assert.deepEqual(titles, ['Mixed Modern Canvas']);
});
