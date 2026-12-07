import test from 'node:test';
import assert from 'node:assert/strict';
import { loadUserscript } from './load-userscript.mjs';

// Synthetic virtualized geometry; these tests do not exercise live Google.
const url = 'https://www.google.com/search?udm=50&q=host-refresh&mtid=host-refresh-thread';
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
const turn = (id, prompt) => `<article class="CKgc1d" data-ved="${id}"><div class="ilZyRc R7mRQb"><div>${prompt}</div></div><section data-xid="VpUvz"><p>A complete substantive response for ${prompt} with enough detail for extraction.</p></section></article>`;
const first = turn('host-first', 'First host prompt');
const middle = turn('host-middle', 'New middle host prompt');
const last = turn('host-last', 'Last host prompt');
const other = turn('host-other', 'Other thread prompt');

function fixture(t) {
    const ctx = loadUserscript(`<!doctype html><body><div id="viewport" style="overflow-y:auto"><main jsname="coFSxe">${last}</main></div></body>`, url);
    const viewport = ctx.document.getElementById('viewport');
    let host = ctx.document.querySelector('main');
    let top = 600;
    let refreshed = false;
    let otherThread = false;
    const writes = [];
    const mount = () => {
        host.innerHTML = otherThread ? other : top < 250 ? first :
            top < 550 ? (refreshed ? middle : first) : last;
    };
    Object.defineProperties(viewport, {
        clientHeight: { value: 400 },
        scrollHeight: { value: 1000 },
        scrollTop: {
            get: () => top,
            set: value => { top = value; writes.push({ refreshed, top }); mount(); }
        }
    });
    ctx.api.resetRouteState(ctx.api.deriveRouteKey());
    t.after(async () => {
        ctx.window.history.replaceState({}, '', '/search?q=host-refresh-cleanup');
        ctx.api.reconcileRoute();
        await delay(20);
        ctx.dom.window.close();
    });
    return { ...ctx, viewport, top: () => top, writes, replaceHost(otherConversation = false) {
        const next = ctx.document.createElement('main');
        next.setAttribute('jsname', 'coFSxe');
        host.replaceWith(next);
        host = next;
        refreshed = true;
        otherThread = otherConversation;
        mount();
    } };
}

function assertCompleteOrExplicitlyPartial(ctx, result) {
    assert.equal(ctx.top(), 600, 'restore the unchanged viewport to its initial position');
    if (result.partial) {
        assert.match(result.reason || '', /^(viewport|limit|unmounted)$/,
            'an incomplete host refresh needs an explicit bounded-loading reason');
        return;
    }
    assert.deepEqual(Array.from(ctx.api.getCachedTurns(), item => item.prompt), [
        'First host prompt', 'New middle host prompt', 'Last host prompt'
    ], 'a complete result must revisit the replacement host and preserve chronological order');
    assert.ok(ctx.writes.some(write => write.refreshed && write.top >= 250 && write.top < 550),
        'the replacement host must actually expose its middle turn during the sweep');
}

test('a replacement host in the same viewport cannot falsely complete without its middle turn', { timeout: 5000 }, async t => {
    const ctx = fixture(t);
    let replaced = false;
    const result = await ctx.api.hydrateConversation(() => {
        if (!replaced && ctx.top() === 600) {
            replaced = true;
            ctx.replaceHost();
        }
    });
    assert.equal(replaced, true, 'the fixture must replace the host after reaching the bottom');
    assertCompleteOrExplicitlyPartial(ctx, result);
});

test('a host replacement inside the final stable-bottom progress callback cannot be memoized as complete', { timeout: 5000 }, async t => {
    const ctx = fixture(t);
    let bottomReports = 0;
    let replaced = false;
    const result = await ctx.api.hydrateConversation(() => {
        if (!replaced && ctx.top() === 600 && ++bottomReports === 2) {
            replaced = true;
            ctx.replaceHost();
        }
    });
    assert.equal(replaced, true, 'replace the host on the second stable-bottom progress report');
    assertCompleteOrExplicitlyPartial(ctx, result);
    const retry = await ctx.api.hydrateConversation();
    assertCompleteOrExplicitlyPartial(ctx, retry);
});

test('a thread change during same-viewport host replacement cannot import previous cached turns', { timeout: 5000 }, async t => {
    const ctx = fixture(t);
    let changed = false;
    const result = await ctx.api.hydrateConversation(() => {
        if (!changed && ctx.top() === 600) {
            changed = true;
            ctx.replaceHost(true);
            ctx.window.history.pushState({}, '', '/search?udm=50&q=other&mtid=other-host-thread');
            ctx.api.reconcileRoute('pushState');
        }
    });
    assert.equal(changed, true);
    assert.equal(result.partial, true, 'the previous hydration must be cancelled');
    assert.equal(result.reason, 'navigation');
    await delay(400);
    assert.deepEqual(Array.from(ctx.api.getCachedTurns(), item => item.prompt), ['Other thread prompt']);
    assert.equal(ctx.top(), 600, 'cancelled hydration must not reposition the new conversation');
});
