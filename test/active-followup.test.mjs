import test from 'node:test';
import assert from 'node:assert/strict';
import { loadUserscript } from './load-userscript.mjs';

// Synthetic regressions for report #678273. These are not live Google captures.
const firstDate = '2026-12-06T18:00:00-08:00';
const nextDate = '2026-12-06T18:05:00-08:00';
const strongURL = 'https://www.google.com/search?udm=50&q=first&mtid=thread-a&mstk=token-a';
const weakURL = 'https://www.google.com/search?udm=50&q=first&mstk=token-a';
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
const turn = (id, prompt, date = firstDate) => `<article class="CKgc1d" ${id ? `data-ved="${id}"` : ''}><div class="ilZyRc R7mRQb"><div>${prompt}</div></div><time datetime="${date}">${date}</time><section data-xid="VpUvz"><p>Detailed answer to ${prompt} with sufficient text for extraction.</p></section></article>`;
const first = turn('active-first', 'First active prompt.');
const second = turn('active-second', 'Second active prompt.', nextDate);
const third = turn('active-third', 'Third active prompt.', nextDate);

async function until(check, label, timeout = 2400) {
    const deadline = Date.now() + timeout;
    while (!check() && Date.now() < deadline) await delay(20);
    assert.ok(check(), label);
}
function fixture(t, { content = first, url = strongURL, production = false, documentHTML } = {}) {
    const result = loadUserscript(documentHTML || `<!doctype html><body><main jsname="coFSxe">${content}</main></body>`, url, { testMode: !production });
    t.after(async () => {
        result.window.history.replaceState({}, '', '/search?q=fixture-cleanup');
        result.api?.reconcileRoute();
        await delay(50);
        result.dom.window.close();
    });
    if (result.api) result.api.resetRouteState(result.api.deriveRouteKey());
    return result;
}
async function production(t, options = {}) {
    const result = fixture(t, { ...options, production: true });
    await until(() => result.document.querySelector('.gce-fab'), 'initial real conversation fixture should activate');
    return result;
}
function watchFAB(t, { window, document }) {
    const fab = document.querySelector('.gce-fab');
    let removed = 0;
    const observer = new window.MutationObserver(records => {
        for (const record of records) for (const node of record.removedNodes)
            if (node === fab || node.contains?.(fab)) removed++;
    });
    observer.observe(document.body, { childList: true, subtree: true });
    t.after(() => observer.disconnect());
    return { fab, removed: () => removed };
}
function prompts(api) { return Array.from(api.getCachedTurns(), item => item.prompt); }

// Stable thread identity and weak-identity continuity are tested separately.
test('stable mtid takes precedence over rotating mstk and follow-up q parameters', t => {
    const { api, window } = fixture(t);
    const key = api.deriveRouteKey();
    window.history.replaceState({}, '', '/search?udm=50&q=follow-up&mtid=thread-a&mstk=token-b');
    assert.equal(api.deriveRouteKey(), key);
});

test('same-thread follow-up URL rewrite preserves earlier turns and the existing FAB node', async t => {
    const ctx = await production(t);
    const watched = watchFAB(t, ctx);
    ctx.window.history.replaceState({}, '', '/search?udm=50&q=second&mtid=thread-a&mstk=token-b');
    ctx.document.querySelector('main').insertAdjacentHTML('beforeend', second);
    await delay(750);
    assert.equal(ctx.document.querySelector('.gce-fab-badge')?.textContent, '2');
    assert.equal(ctx.document.querySelector('.gce-fab'), watched.fab);
    assert.equal(watched.removed(), 0, 'same-thread refreshes must not remove/recreate the FAB');
    assert.equal(ctx.document.querySelector('#gce-recovery'), null);
});

test('a same-query replaceState promotion to mtid preserves connected owned evidence', async t => {
    const ctx = await production(t, { url: 'https://www.google.com/search?udm=50&q=first' });
    const watched = watchFAB(t, ctx);
    ctx.window.history.replaceState({}, '', '/search?udm=50&q=first&mtid=thread-a&mstk=token-a');
    await delay(700);
    assert.equal(ctx.document.querySelector('.gce-fab'), watched.fab);
    assert.equal(watched.removed(), 0);
    assert.equal(ctx.document.querySelector('.gce-fab-badge')?.textContent, '1');
});

test('same-query mstk rotation without strong identity preserves a replaceState continuation', async t => {
    const ctx = await production(t, { url: weakURL });
    const watched = watchFAB(t, ctx);
    ctx.window.history.replaceState({}, '', '/search?udm=50&q=first&mstk=token-b');
    await delay(700);
    assert.equal(ctx.document.querySelector('.gce-fab'), watched.fab);
    assert.equal(watched.removed(), 0);
});

test('weak query-changing continuation requires retained owned prefix and a new trailing turn', async t => {
    const ctx = await production(t, { url: weakURL });
    const watched = watchFAB(t, ctx);
    ctx.document.querySelector('main').insertAdjacentHTML('beforeend', second);
    ctx.window.history.replaceState({}, '', '/search?udm=50&q=second&mstk=token-b');
    await delay(750);
    assert.equal(ctx.document.querySelector('.gce-fab-badge')?.textContent, '2');
    assert.equal(ctx.document.querySelector('.gce-fab'), watched.fab);
    assert.equal(watched.removed(), 0);
});

test('weak query change with only retained stale DOM remains a navigation boundary', async t => {
    const ctx = await production(t, { url: weakURL });
    ctx.window.history.pushState({}, '', '/search?udm=50&q=different-thread&mstk=token-b');
    await delay(700);
    assert.equal(ctx.document.querySelector('.gce-fab'), null);
    assert.equal(ctx.document.querySelector('#gce-overlay'), null);
});

test('pushState to a newly identified thread does not silently use weak-route DOM', async t => {
    const ctx = await production(t, { url: 'https://www.google.com/search?udm=50&q=first' });
    ctx.window.history.pushState({}, '', '/search?udm=50&q=first&mtid=another-thread');
    await delay(700);
    assert.equal(ctx.document.querySelector('.gce-fab'), null);
});

test('conflicting mtid change cannot be masked by the old selected history button', async t => {
    const html = `<!doctype html><body><button data-thread-id="thread-a" aria-selected="true">First thread</button><main jsname="coFSxe">${first}</main></body>`;
    const ctx = await production(t, { documentHTML: html });
    ctx.window.history.pushState({}, '', '/search?udm=50&q=other&mtid=thread-b&mstk=token-b');
    await delay(700);
    assert.equal(ctx.document.querySelector('.gce-fab'), null);
});

test('same-thread complete host replacement retains detached history without a blinking FAB', async t => {
    const ctx = await production(t, { content: first + second });
    const watched = watchFAB(t, ctx);
    const replacement = ctx.document.createElement('main');
    replacement.setAttribute('jsname', 'coFSxe');
    replacement.innerHTML = third;
    ctx.document.querySelector('main').replaceWith(replacement);
    await delay(900);
    assert.equal(ctx.document.querySelector('.gce-fab-badge')?.textContent, '3');
    assert.equal(ctx.document.querySelector('.gce-fab'), watched.fab);
    assert.equal(watched.removed(), 0);
});

test('brief same-thread host absence does not destroy cached conversation state', async t => {
    const ctx = await production(t, { content: first + second });
    const watched = watchFAB(t, ctx);
    const host = ctx.document.querySelector('main');
    host.remove();
    await delay(650); // Cross the production host watchdog tick.
    const replacement = ctx.document.createElement('main');
    replacement.setAttribute('jsname', 'coFSxe');
    replacement.innerHTML = third;
    ctx.document.body.appendChild(replacement);
    await delay(750);
    assert.equal(ctx.document.querySelector('.gce-fab-badge')?.textContent, '3');
    assert.equal(ctx.document.querySelector('.gce-fab'), watched.fab);
    assert.equal(watched.removed(), 0);
});

test('a visible same-thread replacement host wins over a retained hidden host without losing cached turns or the FAB', async t => {
    const ctx = await production(t);
    const watched = watchFAB(t, ctx);
    ctx.document.querySelector('main').hidden = true;
    const replacement = ctx.document.createElement('main');
    replacement.setAttribute('jsname', 'coFSxe');
    replacement.innerHTML = second;
    ctx.document.body.append(replacement);
    await until(() => ctx.document.querySelector('.gce-fab-badge')?.textContent === '2', 'visible replacement host should be captured even while old host remains connected');
    assert.equal(ctx.document.querySelectorAll('main').length, 2);
    assert.equal(ctx.document.querySelector('.gce-fab'), watched.fab);
    assert.equal(watched.removed(), 0);
    const markdown = await completePreview(ctx);
    assert.match(markdown, /First active prompt/);
    assert.match(markdown, /Second active prompt/);
});

test('a real mtid navigation with hidden retained old host exports only the new visible host', async t => {
    const ctx = await production(t);
    const originalFAB = ctx.document.querySelector('.gce-fab');
    ctx.document.querySelector('main').hidden = true;
    const replacement = ctx.document.createElement('main');
    replacement.setAttribute('jsname', 'coFSxe');
    replacement.innerHTML = second;
    ctx.document.body.append(replacement);
    ctx.window.history.pushState({}, '', '/search?udm=50&q=second&mtid=thread-b&mstk=token-b');
    await until(() => ctx.document.querySelector('.gce-fab') && ctx.document.querySelector('.gce-fab') !== originalFAB, 'new visible host should activate independently');
    const markdown = await completePreview(ctx);
    assert.equal(ctx.document.querySelector('.gce-fab-badge').textContent, '1');
    assert.match(markdown, /Second active prompt/);
    assert.doesNotMatch(markdown, /First active prompt/);
});

async function completePreview(ctx) {
    ctx.document.querySelector('.gce-fab').click();
    await until(() => /hydration complete|partial hydration/.test(ctx.document.querySelector('#gce-preview-meta')?.textContent || ''),
        'the production preview should finish its bounded hydration', 3500);
    return ctx.document.querySelector('#gce-md-preview').value;
}

test('URL-first weak continuation restores history only after the same host gains a new trailing turn', async t => {
    const ctx = await production(t, { url: weakURL });
    ctx.window.history.replaceState({}, '', '/search?udm=50&q=second&mstk=token-b');
    await delay(80); // Deliberately give the route wrapper the first event.
    ctx.document.querySelector('main').insertAdjacentHTML('beforeend', second);
    await until(() => ctx.document.querySelector('.gce-fab-badge')?.textContent === '2', 'retained prefix plus a trailing turn should restore continuity');
    const markdown = await completePreview(ctx);
    assert.match(markdown, /First active prompt/);
    assert.match(markdown, /Second active prompt/);
    assert.equal(ctx.document.querySelector('#gce-recovery'), null);
});

test('URL-first weak navigation cannot restore detached history from a replacement host', async t => {
    const ctx = await production(t, { url: weakURL });
    ctx.window.history.replaceState({}, '', '/search?udm=50&q=second&mstk=token-b');
    await delay(80);
    const replacement = ctx.document.createElement('main');
    replacement.setAttribute('jsname', 'coFSxe');
    replacement.innerHTML = second;
    ctx.document.querySelector('main').replaceWith(replacement);
    await until(() => ctx.document.querySelector('.gce-fab'), 'the replacement host should supply only its own evidence');
    assert.equal(ctx.document.querySelector('.gce-fab-badge').textContent, '1');
    const markdown = await completePreview(ctx);
    assert.match(markdown, /Second active prompt/);
    assert.doesNotMatch(markdown, /First active prompt/);
});

test('explicit New chat navigation stays a boundary even with a retained prefix and new trailing turn', async t => {
    const ctx = await production(t, { url: weakURL });
    const newChat = ctx.document.createElement('button');
    newChat.setAttribute('aria-label', 'New chat');
    newChat.textContent = 'New chat';
    ctx.document.body.prepend(newChat);
    newChat.click();
    ctx.window.history.pushState({}, '', '/search?udm=50&q=second&mstk=token-b');
    await delay(80);
    ctx.document.querySelector('main').insertAdjacentHTML('beforeend', second);
    await until(() => ctx.document.querySelector('.gce-fab'), 'new-route content should activate independently');
    assert.equal(ctx.document.querySelector('.gce-fab-badge').textContent, '1');
    const markdown = await completePreview(ctx);
    assert.match(markdown, /Second active prompt/);
    assert.doesNotMatch(markdown, /First active prompt/);
});

test('rewriting an owned prompt and answer cannot prove continuation and carry detached prior history', async t => {
    const ctx = await production(t, { url: weakURL, content: first + second });
    const host = ctx.document.querySelector('main');
    host.querySelector('[data-ved="active-first"]').remove();
    await delay(350);
    assert.equal(ctx.document.querySelector('.gce-fab-badge').textContent, '2');
    host.querySelector('.ilZyRc.R7mRQb div').textContent = 'Unrelated replacement prompt.';
    host.querySelector('[data-xid="VpUvz"] p').firstChild.data = 'Unrelated replacement answer with substantive new conversation content.';
    host.insertAdjacentHTML('beforeend', third);
    ctx.window.history.replaceState({}, '', '/search?udm=50&q=unrelated&mstk=token-b');
    await delay(700);
    assert.equal(ctx.document.querySelector('.gce-fab-badge')?.textContent, '2');
    const markdown = await completePreview(ctx);
    assert.match(markdown, /Unrelated replacement prompt/);
    assert.match(markdown, /Third active prompt/);
    assert.doesNotMatch(markdown, /First active prompt|Second active prompt/);
});

test('a hidden host thread marker corroborates matching late mtid promotion after query replacement', async t => {
    const ctx = await production(t, { url: weakURL, content: '<div data-session-thread-id="thread-a" style="display:none"></div>' + first });
    const watched = watchFAB(t, ctx);
    ctx.window.history.replaceState({}, '', '/search?udm=50&q=second&mtid=thread-a&mstk=token-b');
    await delay(700);
    assert.equal(ctx.document.querySelector('.gce-fab'), watched.fab);
    assert.equal(ctx.document.querySelector('.gce-fab-badge').textContent, '1');
    assert.equal(watched.removed(), 0);
});

test('a conflicting late mtid cannot inherit a hidden host marker even with the same query', async t => {
    const ctx = await production(t, { url: weakURL, content: '<div data-session-thread-id="thread-a" style="display:none"></div>' + first });
    ctx.window.history.replaceState({}, '', '/search?udm=50&q=first&mtid=thread-b&mstk=token-b');
    await delay(700);
    assert.equal(ctx.document.querySelector('.gce-fab'), null);
    assert.ok(ctx.document.querySelector('#gce-recovery'));
});

test('a host marker alone is not authority to merge an otherwise ambiguous changed-query navigation', async t => {
    const ctx = await production(t, { url: weakURL, content: '<div data-session-thread-id="thread-a" style="display:none"></div>' + first });
    ctx.window.history.replaceState({}, '', '/search?udm=50&q=other&mstk=token-b');
    await delay(700);
    assert.equal(ctx.document.querySelector('.gce-fab'), null);
    assert.ok(ctx.document.querySelector('#gce-recovery'));
});

test('an explicit push back to a weak alias cannot re-adopt retained stale DOM through a route-key collision', async t => {
    const ctx = await production(t, { url: weakURL });
    const watched = watchFAB(t, ctx);
    ctx.window.history.replaceState({}, '', '/search?udm=50&q=first&mstk=token-b');
    await delay(80);
    assert.equal(ctx.document.querySelector('.gce-fab'), watched.fab);
    ctx.window.history.pushState({}, '', '/search?udm=50&q=first&mstk=token-a');
    await delay(700);
    assert.equal(ctx.document.querySelector('.gce-fab'), null);
    assert.ok(ctx.document.querySelector('#gce-recovery'));
});

test('smstk-only shared AI Mode URLs activate from real turns and preserve same-token updates', async t => {
    const ctx = await production(t, { url: 'https://www.google.com/search?udm=50&smstk=shared-turn-a' });
    const watched = watchFAB(t, ctx);
    ctx.window.history.replaceState({}, '', '/search?udm=50&smstk=shared-turn-a&source=fixture');
    await delay(300);
    assert.equal(ctx.document.querySelector('.gce-fab'), watched.fab);
    assert.equal(ctx.document.querySelector('.gce-fab-badge').textContent, '1');
    ctx.window.history.pushState({}, '', '/search?udm=50&smstk=shared-turn-b');
    await delay(600);
    assert.equal(ctx.document.querySelector('.gce-fab'), null, 'a different shared token on explicit navigation cannot inherit old DOM');
});

test('an smstk-only shared URL with no actual conversation stays inactive', async t => {
    const ctx = fixture(t, { url: 'https://www.google.com/search?udm=50&smstk=shared-turn-a', content: '', production: true });
    await delay(350);
    assert.equal(ctx.document.querySelector('.gce-fab'), null);
    assert.equal(ctx.document.querySelector('#gce-overlay'), null);
});

// Hydration fixtures execute the real extraction API with synthetic geometry.
test('initial hydration preserves distinct simultaneous identical anonymous segments', async t => {
    const repeated = turn('', 'Repeated anonymous prompt.');
    const { api } = fixture(t, { content: repeated + repeated });
    const result = await api.hydrateConversation();
    assert.equal(result.partial, false);
    assert.equal(result.turns, 2);
    assert.equal(new Set(api.getCachedTurns().map(item => item.id)).size, 2);
});

test('reopening hydration refreshes timestamp and body even when cached turn count is unchanged', async t => {
    const { api, document } = fixture(t);
    await api.hydrateConversation();
    document.querySelector('time').setAttribute('datetime', nextDate);
    document.querySelector('[data-xid="VpUvz"] p').firstChild.data = 'The streaming answer has materially changed with an additional useful explanation.';
    const result = await api.hydrateConversation();
    assert.equal(result.turns, 1);
    assert.equal(api.getCachedTurns()[0].timestamp, nextDate);
    assert.match(api.getCachedTurns()[0].bodyMarkdown, /materially changed/);
});

test('same-count mounted replacement invalidates the hydration memo and discovers the new turn', async t => {
    const { api, document } = fixture(t);
    await api.hydrateConversation();
    document.querySelector('main').innerHTML = second;
    const result = await api.hydrateConversation();
    assert.equal(result.turns, 2);
    assert.deepEqual(prompts(api), ['First active prompt.', 'Second active prompt.']);
});

function virtualViewport(t, { descendant = false } = {}) {
    const html = descendant
        ? `<!doctype html><body><main jsname="coFSxe"><div id="viewport" style="overflow-y:auto">${second}</div></main></body>`
        : `<!doctype html><body><div id="viewport" style="overflow-y:auto"><main jsname="coFSxe">${second}</main></div></body>`;
    const ctx = fixture(t, { documentHTML: html });
    const viewport = ctx.document.getElementById('viewport');
    const mount = descendant ? viewport : ctx.document.querySelector('main');
    let top = 600;
    let writes = 0;
    let followup = false;
    Object.defineProperties(viewport, {
        clientHeight: { value: 400 },
        scrollHeight: { get: () => followup ? 1200 : 1000 },
        scrollTop: {
            get: () => top,
            set: value => { top = value; writes++; mount.innerHTML = value < 350 ? first : second + (followup ? third : ''); }
        }
    });
    return { ...ctx, viewport, top: () => top, writes: () => writes, addFollowup: () => { followup = true; } };
}

test('hydration discovers a descendant conversation viewport and restores its position', async t => {
    const ctx = virtualViewport(t, { descendant: true });
    const result = await ctx.api.hydrateConversation();
    assert.equal(result.partial, false);
    assert.deepEqual(prompts(ctx.api), ['First active prompt.', 'Second active prompt.']);
    assert.ok(ctx.writes() >= 2, 'the internal conversation viewport must actually be scrolled');
    assert.equal(ctx.top(), 600);
});

test('same-thread URL rewrite and appended follow-up do not cancel an ongoing virtualized hydration', async t => {
    const ctx = virtualViewport(t);
    let changed = false;
    const result = await ctx.api.hydrateConversation(() => {
        if (changed) return;
        changed = true;
        ctx.addFollowup();
        ctx.window.history.replaceState({}, '', '/search?udm=50&q=follow-up&mtid=thread-a&mstk=token-b');
        ctx.api.reconcileRoute();
    });
    assert.equal(result.partial, false);
    assert.deepEqual(prompts(ctx.api), ['First active prompt.', 'Second active prompt.', 'Third active prompt.']);
    assert.equal(ctx.top(), 600);
});

test('a real thread change cancels hydration and cannot approve the previous thread DOM', async t => {
    const ctx = virtualViewport(t);
    let changed = false;
    const result = await ctx.api.hydrateConversation(() => {
        if (changed) return;
        changed = true;
        ctx.window.history.pushState({}, '', '/search?udm=50&q=other&mtid=thread-b&mstk=other-token');
        ctx.api.reconcileRoute();
    });
    assert.equal(result.partial, true);
    assert.equal(ctx.api.getCachedTurns().length, 0);
    assert.equal(ctx.api.getUIState().fab, false);
});

test('characterData-only streaming is not falsely completed before the final observed content', async t => {
    const { api, document } = fixture(t);
    const text = document.querySelector('[data-xid="VpUvz"] p').firstChild;
    let updates = 0;
    const timer = setInterval(() => {
        text.data = `Streaming content revision ${++updates} with enough explanatory detail.`;
        if (updates === 20) clearInterval(timer);
    }, 40);
    t.after(() => clearInterval(timer));
    const result = await api.hydrateConversation();
    if (!result.partial) {
        assert.equal(updates, 20, 'a complete result must cover the active text stream');
        assert.match(api.getCachedTurns()[0].bodyMarkdown, /revision 20/);
    }
});

test('continuous response streaming advances discovery before the mutation stream stops', async t => {
    const { api, document } = fixture(t);
    api.captureMountedTurns();
    api.reconcileTargetState();
    api.startObserver(document.querySelector('main'));
    const text = document.querySelector('[data-xid="VpUvz"] p').firstChild;
    let updates = 0;
    const timer = setInterval(() => {
        text.data = `Bounded discovery stream revision ${++updates} with enough substantive explanatory detail.`;
        if (updates === 24) clearInterval(timer);
    }, 40);
    t.after(() => clearInterval(timer));
    await until(() => updates >= 13, 'the streaming fixture should reach its midpoint');
    assert.ok(updates < 24, 'the stream must still be active at the observation');
    assert.match(api.getCachedTurns()[0].bodyMarkdown, /Bounded discovery stream revision [1-9]/,
        'discovery cannot postpone all capture until mutations stop');
    await until(() => updates === 24 && /revision 24/.test(api.getCachedTurns()[0].bodyMarkdown), 'final streaming content should also be captured');
});

test('unchanged completed hydration reuses its result without another scroll pass or conversion', async t => {
    const ctx = virtualViewport(t);
    await ctx.api.hydrateConversation();
    const writes = ctx.writes();
    const conversions = ctx.api.debugStats.markdownConversions;
    const progress = [];
    const result = await ctx.api.hydrateConversation(value => progress.push(value));
    assert.equal(result.partial, false);
    assert.equal(ctx.writes(), writes);
    assert.equal(ctx.api.debugStats.markdownConversions, conversions);
    assert.ok(progress.some(value => value.steps === 0));
});

test('a burst of response/metadata updates is coalesced and retains one accurate cached turn', async t => {
    const { api, document } = fixture(t);
    api.captureMountedTurns();
    api.startObserver(api.getConversationHost());
    const before = api.debugStats.scheduledWork;
    for (let index = 0; index < 40; index++) {
        document.querySelector('[data-xid="VpUvz"] p').firstChild.data = `Latest coalesced answer revision ${index} with sufficient detail.`;
        document.querySelector('time').setAttribute('datetime', nextDate);
    }
    await delay(700);
    assert.equal(api.getCachedTurns().length, 1);
    assert.match(api.getCachedTurns()[0].bodyMarkdown, /revision 39/);
    assert.equal(api.getCachedTurns()[0].timestamp, nextDate);
    assert.ok(api.debugStats.scheduledWork - before <= 2, 'a synchronous burst must not schedule one extraction per mutation');
});

for (const cancel of ['panel-close', 'different-thread']) {
    test(`a pending export cannot download after ${cancel}`, async t => {
        const { api, document, window } = fixture(t);
        api.captureMountedTurns();
        api.reconcileTargetState();
        let downloads = 0;
        window.URL.createObjectURL = () => 'blob:https://www.google.com/fixture-download';
        window.URL.revokeObjectURL = () => {};
        window.HTMLAnchorElement.prototype.click = () => { downloads++; };
        const panel = api.openExportPanel();
        panel.querySelector('#gce-conv-only').click();
        if (cancel === 'panel-close') panel.querySelector('.gce-x').click();
        else {
            window.history.pushState({}, '', '/search?udm=50&q=another&mtid=thread-b&mstk=token-b');
            api.reconcileRoute();
        }
        await delay(850);
        assert.equal(downloads, 0);
        assert.equal(document.getElementById('gce-overlay'), null);
    });
}

test('an ordinary open panel avoids per-turn visibility scans when no review is needed', async t => {
    const content = Array.from({ length: 50 }, (_, index) => turn(`perf-${index}`, `Performance fixture prompt ${index}.`)).join('');
    const { api, window } = fixture(t, { content });
    api.captureMountedTurns();
    api.reconcileTargetState();
    api.openExportPanel();
    await api.hydrateConversation();
    let styles = 0;
    let clones = 0;
    const getComputedStyle = window.getComputedStyle;
    const cloneNode = window.Node.prototype.cloneNode;
    window.getComputedStyle = function (...args) { styles++; return getComputedStyle.apply(this, args); };
    window.Node.prototype.cloneNode = function (...args) { clones++; return cloneNode.apply(this, args); };
    try {
        for (let index = 0; index < 5; index++) api.reconcileTargetState();
    } finally {
        window.getComputedStyle = getComputedStyle;
        window.Node.prototype.cloneNode = cloneNode;
    }
    assert.ok(styles <= 20, `ordinary panel refresh performed ${styles} layout-style reads`);
    assert.ok(clones <= 20, `ordinary panel refresh cloned ${clones} prompt nodes`);
});
