import test from 'node:test';
import assert from 'node:assert/strict';
import { loadUserscript, readRepoFile } from './load-userscript.mjs';

// Golden settings were generated through the released v5.0.12 panel controls.
const legacy = JSON.parse(readRepoFile('test/fixtures/preferences-v5.0.12.json'));
const html = readRepoFile('test/fixtures/modern-canvas-only.html');
const key = 'gce.exportPreferences.v1';
function storage(values = legacy.storage) {
    const data = new Map(Object.entries(values));
    return { getItem: name => data.get(name) ?? null, setItem: (name, value) => data.set(name, value) };
}
function panel(t, store, url = legacy.url) {
    const ctx = loadUserscript(html, url, { storage: store });
    t.after(() => ctx.dom.window.close());
    ctx.api.resetRouteState(ctx.api.deriveRouteKey());
    ctx.api.scanCanvases(ctx.document);
    return { ...ctx, panel: ctx.api.openExportPanel() };
}

test('v5.0.12 canvas deselections and global options survive the stable-thread upgrade', t => {
    const store = storage();
    const ctx = panel(t, store);
    assert.equal(ctx.panel.querySelector('.gce-canvas-cb').checked, false);
    assert.equal(ctx.panel.querySelector('#gce-dark').checked, false);
    const saved = JSON.parse(store.getItem(key));
    const old = JSON.parse(legacy.storage[key]);
    assert.ok(saved.routes.some(route => route.key === old.routes[0].key), 'keep the exact old record for rollback');
    assert.equal(saved.routes.length, 2, 'add one current thread record without duplicating it');
    ctx.panel.querySelector('.gce-x').click();
    ctx.api.openExportPanel();
    assert.equal(JSON.parse(store.getItem(key)).routes.length, 2);
});

test('migrated deselections survive reload with a different turn token in the same thread', t => {
    const store = storage();
    panel(t, store);
    const next = new URL(legacy.url);
    next.searchParams.set('mstk', 'next-preference-turn');
    next.searchParams.set('q', 'next-preference-question');
    const ctx = panel(t, store, next.href);
    assert.equal(ctx.panel.querySelector('.gce-canvas-cb').checked, false);
    assert.equal(ctx.panel.querySelector('#gce-dark').checked, false);
    assert.equal(JSON.parse(store.getItem(key)).routes.length, 2);
});

test('an unrelated thread never inherits the legacy canvas selection', t => {
    const store = storage();
    const next = new URL(legacy.url);
    next.searchParams.set('mtid', 'unrelated-preference-thread');
    next.searchParams.set('mstk', 'unrelated-preference-turn');
    const ctx = panel(t, store, next.href);
    assert.equal(ctx.panel.querySelector('.gce-canvas-cb').checked, true);
    assert.equal(ctx.panel.querySelector('#gce-dark').checked, false, 'global choices still apply globally');
    assert.equal(JSON.parse(store.getItem(key)).routes.length, 1, 'unrelated reads must not fabricate a migration');
});


const mixedHTML = readRepoFile('test/fixtures/modern-canvas-mixed.html');
const weakURL = 'https://www.google.com/search?udm=50&q=preference-promotion';
const stableURL = `${weakURL}&mtid=promoted-preference-thread`;
function promotionFixture(t, store, url = weakURL) {
    const ctx = loadUserscript(mixedHTML, url, { storage: store });
    t.after(async () => {
        ctx.window.history.replaceState({}, '', '/search?q=preference-cleanup');
        ctx.api.reconcileRoute();
        await new Promise(resolve => setTimeout(resolve, 20));
        ctx.dom.window.close();
    });
    ctx.api.resetRouteState(ctx.api.deriveRouteKey());
    ctx.api.reconcileRoute();
    ctx.api.captureMountedTurns();
    ctx.api.scanCanvases(ctx.document);
    assert.equal(ctx.api.getCachedTurns().length, 1, 'promotion proof requires a verified owned prompt and answer');
    assert.equal(ctx.api.getRegistry().length, 1);
    return ctx;
}
function deselectCanvas(ctx, all) {
    const overlay = ctx.api.openExportPanel();
    assert.ok(overlay);
    assert.equal(overlay.querySelector('.gce-canvas-cb').checked, true);
    overlay.querySelector(all ? '.gce-canvas-toggle' : '.gce-canvas-cb').click();
    assert.equal(overlay.querySelector('.gce-canvas-cb').checked, false);
    overlay.querySelector('.gce-x').click();
}
for (const when of ['before', 'after']) {
    test(`canvas deselection made ${when} a verified weak-to-mtid promotion survives reload without changing ownership identity`, async t => {
        const store = storage({});
        const ctx = promotionFixture(t, store);
        const ownershipKey = ctx.api.deriveRouteKey();
        if (when === 'before') deselectCanvas(ctx, true);
        ctx.window.history.replaceState({}, '', stableURL);
        ctx.api.reconcileRoute('replaceState');
        assert.equal(ctx.api.deriveRouteKey(), ownershipKey, 'metadata promotion must retain the existing logical ownership key');
        assert.equal(ctx.api.getCachedTurns().length, 1);
        if (when === 'after') deselectCanvas(ctx, false);

        // Read storage in a fresh page, with no old DOM or in-memory route aliases.
        const reloaded = promotionFixture(t, store, stableURL);
        const reloadedPanel = reloaded.api.openExportPanel();
        assert.equal(reloadedPanel.querySelector('.gce-canvas-cb').checked, false,
            'persist canvas choices under the verified stable thread, including choices made before promotion');
        reloadedPanel.querySelector('.gce-x').click();
        const other = promotionFixture(t, store, `${weakURL}&mtid=unrelated-promoted-thread`);
        const otherPanel = other.api.openExportPanel();
        assert.equal(otherPanel.querySelector('.gce-canvas-cb').checked, true,
            'an unrelated thread with identical canvas content must retain its own default');
        otherPanel.querySelector('.gce-x').click();
    });
}
