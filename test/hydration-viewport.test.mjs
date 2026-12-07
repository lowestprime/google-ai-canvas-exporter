import test from 'node:test';
import assert from 'node:assert/strict';
import { loadUserscript } from './load-userscript.mjs';

// Synthetic viewport geometry. No browser or live Google session is exercised.
const url = 'https://www.google.com/search?udm=50&mtid=viewport-thread';
const turn = (id, prompt) => `<article class="CKgc1d" data-ved="${id}"><div class="ilZyRc R7mRQb"><div>${prompt}</div></div><div data-xid="VpUvz"><p>A complete substantive answer for ${prompt}.</p></div></article>`;
const first = turn('viewport-first', 'First viewport prompt');
const middle = turn('viewport-middle', 'Middle viewport prompt');
const last = turn('viewport-last', 'Last viewport prompt');
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));

function fixture(t) {
    const ctx = loadUserscript(`<!doctype html><html><body><div id="outer" style="overflow-y:auto"><main jsname="coFSxe">${first}</main></div></body></html>`, url);
    let outerTop = 300;
    const outer = ctx.document.getElementById('outer');
    Object.defineProperties(outer, {
        clientHeight: { value: 400 },
        scrollHeight: { value: 1000 },
        scrollTop: { get: () => outerTop, set: value => { outerTop = value; } }
    });
    ctx.api.resetRouteState(ctx.api.deriveRouteKey());
    t.after(async () => {
        ctx.window.history.replaceState({}, '', '/search?q=viewport-cleanup');
        ctx.api.reconcileRoute();
        await delay(20);
        ctx.dom.window.close();
    });
    return { ...ctx, outerTop: () => outerTop };
}

function installNestedViewport(ctx, { replaceHost = true } = {}) {
    const oldHost = ctx.document.querySelector('main');
    const host = replaceHost ? ctx.document.createElement('main') : oldHost;
    host.setAttribute('jsname', 'coFSxe');
    host.innerHTML = `<div class="inner-viewport" style="overflow-y:auto">${last}</div>`;
    if (replaceHost) oldHost.replaceWith(host);
    const viewport = host.firstElementChild;
    let top = 1600;
    let writes = 0;
    Object.defineProperties(viewport, {
        clientHeight: { value: 400 },
        scrollHeight: { value: 2000 },
        scrollTop: {
            get: () => top,
            set: value => {
                top = value;
                writes++;
                viewport.innerHTML = value < 800 ? middle : last;
            }
        }
    });
    return { viewport, top: () => top, writes: () => writes };
}

for (const replaceHost of [true, false]) {
    test(`hydration rebinds a new descendant viewport ${replaceHost ? 'after host replacement' : 'within the same host'}`, { timeout: 5000 }, async t => {
        const ctx = fixture(t);
        let nested;
        const result = await ctx.api.hydrateConversation(() => {
            if (!nested) nested = installNestedViewport(ctx, { replaceHost });
        });
        assert.equal(result.partial, false, 'a bounded viewport migration should complete');
        assert.deepEqual(Array.from(ctx.api.getCachedTurns(), item => item.prompt), [
            'First viewport prompt', 'Middle viewport prompt', 'Last viewport prompt'
        ], 'the new viewport must be traversed in conversation order');
        assert.ok(nested.writes() >= 2, 'the new viewport must actually be traversed and restored');
        assert.equal(nested.top(), 1600, 'restore the new viewport to its pre-sweep position');
        assert.equal(ctx.outerTop(), 300, 'restore the still-connected outer viewport too');
    });
}

test('repeated viewport replacements terminate with partial status and restore connected positions', { timeout: 5000 }, async t => {
    const ctx = fixture(t);
    let nested;
    let progressCalls = 0;
    const result = await ctx.api.hydrateConversation(() => {
        progressCalls++;
        nested = installNestedViewport(ctx);
    });
    assert.equal(result.partial, true, 'an endlessly replaced viewport must not be declared complete');
    assert.ok(progressCalls <= 16, 'rebind attempts must be bounded rather than running the whole time/step budget');
    assert.equal(ctx.outerTop(), 300);
    assert.equal(nested.top(), 1600, 'do not leave the final connected viewport at the sweep origin');
});
