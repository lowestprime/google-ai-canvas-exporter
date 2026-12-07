import test from 'node:test';
import assert from 'node:assert/strict';
import { loadUserscript, readRepoFile } from './load-userscript.mjs';

// Production initialization on synthetic DOM. These are not live Google tests.
const first = readRepoFile('test/fixtures/virtual-turn-1.html');
const second = readRepoFile('test/fixtures/virtual-turn-2.html');
const url = 'https://www.google.com/search?udm=50&q=fixture';
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
async function until(check, message, timeout = 2200) {
    const deadline = Date.now() + timeout;
    while (!check() && Date.now() < deadline) await delay(20);
    assert.ok(check(), message);
}
function production(t, html = first) {
    const ctx = loadUserscript(`<!doctype html><html><head></head><body><main jsname="coFSxe">${html}</main></body></html>`, url, { testMode: false });
    t.after(async () => {
        ctx.window.history.replaceState({}, '', '/search?q=fixture-finished');
        await delay(40); // Let production abort any active hydration before closing jsdom.
        ctx.dom.window.close();
    });
    assert.equal(ctx.window.__GCE_TEST_API__, undefined);
    return ctx;
}
async function ambiguousNavigation(t) {
    const ctx = production(t);
    await until(() => ctx.document.querySelector('.gce-fab'), 'initial conversation should activate');
    ctx.document.querySelector('main').innerHTML = second;
    await until(() => ctx.document.querySelector('.gce-fab-badge')?.textContent === '2', 'new DOM should be captured before the delayed route signal');
    ctx.window.history.pushState({}, '', '/search?udm=50&q=delayed-thread');
    await until(() => ctx.document.querySelector('#gce-recovery'), 'ambiguous ownership needs an accessible review control');
    return ctx;
}
function openReview(document) {
    document.querySelector('#gce-recovery').click();
    assert.ok(document.querySelector('#gce-recovery-overlay'));
    return document.querySelector('#gce-review-preview').value;
}

test('DOM captured before its route signal has a visible local review and recovers without reload', async t => {
    const { document } = await ambiguousNavigation(t);
    assert.equal(document.querySelector('.gce-fab'), null, 'quarantined evidence must not enable ordinary export');
    const preview = openReview(document);
    assert.match(preview, /Second virtual prompt/);
    assert.doesNotMatch(preview, /First virtual prompt/, 'unmounted cached history must not enter the review');
    assert.match(document.querySelector('#gce-review-description').textContent, /currently loaded/i);
    assert.match(document.querySelector('#gce-review-description').textContent, /earlier messages.*not included/i);
    document.querySelector('#gce-review-confirm').click();
    await until(() => document.querySelector('.gce-fab'), 'confirmed unchanged visible messages should enable export');
    assert.equal(document.querySelector('#gce-recovery'), null);
    await until(() => document.querySelector('#gce-md-preview')?.value.includes('Second virtual prompt'), 'confirmation should finish the ordinary export preview');
    assert.match(document.querySelector('#gce-md-preview').value, /Second virtual prompt/);
    assert.doesNotMatch(document.querySelector('#gce-md-preview').value, /First virtual prompt/);
});

test('URL-first navigation never imports retained old DOM and automatically uses replacement content', async t => {
    const { document, window } = production(t);
    await until(() => document.querySelector('.gce-fab'), 'initial conversation should activate');
    window.history.pushState({}, '', '/search?udm=50&q=next-thread');
    await until(() => document.querySelector('#gce-recovery'), 'retained old DOM should offer review, not automatic export');
    assert.equal(document.querySelector('.gce-fab'), null);
    assert.match(openReview(document), /First virtual prompt/);
    document.querySelector('#gce-review-cancel').click();
    assert.equal(document.querySelector('#gce-recovery-overlay'), null);
    assert.equal(document.querySelector('.gce-fab'), null);
    document.querySelector('main').innerHTML = second;
    await until(() => document.querySelector('.gce-fab'), 'clear replacement evidence should activate automatically');
    assert.equal(document.querySelector('#gce-recovery'), null);
    assert.equal(document.querySelectorAll('.gce-fab').length, 1);
});

test('review confirmation rejects changed content without authorizing an unseen export', async t => {
    const { document } = await ambiguousNavigation(t);
    openReview(document);
    document.querySelector('.n6owBd').textContent = 'A changed response that was never shown in the review.';
    document.querySelector('#gce-review-confirm').click();
    assert.equal(document.querySelector('#gce-overlay'), null, 'stale confirmation cannot open the export panel');
    assert.equal(document.querySelector('#gce-recovery-overlay'), null, 'stale review must close or refresh before any approval');
});

test('review confirmation rejects replacement nodes even when their displayed text is identical', async t => {
    const { document } = await ambiguousNavigation(t);
    openReview(document);
    const confirm = document.querySelector('#gce-review-confirm');
    document.querySelector('main').innerHTML = second;
    confirm.click();
    assert.equal(document.querySelector('#gce-overlay'), null);
    assert.equal(document.querySelector('#gce-recovery-overlay'), null);
});

test('review confirmation is invalid after a route change, including a detached old button', async t => {
    const { document, window } = await ambiguousNavigation(t);
    openReview(document);
    const confirm = document.querySelector('#gce-review-confirm');
    window.history.pushState({}, '', '/search?q=ordinary');
    confirm.click();
    await delay(80);
    assert.equal(document.querySelector('#gce-overlay'), null);
    assert.equal(document.querySelector('#gce-recovery-overlay'), null);
    assert.equal(document.querySelector('#gce-recovery'), null);
    assert.equal(document.querySelector('#gce-styles'), null);
    confirm.click();
    assert.equal(document.querySelector('#gce-overlay'), null);
});

test('same-query replaceState thread promotion preserves verified content and the original FAB', async t => {
    const { document, window } = production(t);
    await until(() => document.querySelector('.gce-fab'), 'initial conversation should activate');
    const originalFAB = document.querySelector('.gce-fab');
    for (const next of ['/search?udm=50&q=fixture&mtid=saved-thread', '/search?udm=50&q=fixture&mtid=saved-thread&mstk=resolved-state']) {
        window.history.replaceState({}, '', next);
        await delay(600);
        assert.equal(document.querySelector('.gce-fab'), originalFAB);
        assert.equal(document.querySelector('.gce-fab-badge').textContent, '1');
        assert.equal(document.querySelector('#gce-recovery'), null);
    }
});

test('an explicit pushState identity promotion still quarantines retained weak-route DOM', async t => {
    const { document, window } = production(t);
    await until(() => document.querySelector('.gce-fab'), 'initial conversation should activate');
    window.history.pushState({}, '', '/search?udm=50&q=fixture&mtid=different-thread');
    await until(() => document.querySelector('#gce-recovery'), 'ambiguous navigation must offer local review');
    assert.equal(document.querySelector('.gce-fab'), null);
    assert.match(openReview(document), /First virtual prompt/);
    document.querySelector('#gce-review-cancel').click();
    assert.equal(document.querySelector('.gce-fab'), null);
});

test('Back and Forward recover their original nodes and reject the other retained conversation', async t => {
    const { document, window } = production(t);
    await until(() => document.querySelector('.gce-fab'), 'initial conversation should activate');
    const host = document.querySelector('main');
    const original = host.firstElementChild;
    const originalFAB = document.querySelector('.gce-fab');
    window.history.pushState({}, '', '/search?udm=50&q=second-thread');
    host.innerHTML = second;
    const next = host.firstElementChild;
    await until(() => document.querySelector('.gce-fab') && document.querySelector('.gce-fab') !== originalFAB,
        'second route should activate with its own FAB');
    window.history.back();
    await until(() => new URL(window.location.href).searchParams.get('q') === 'fixture', 'Back should restore first URL');
    await until(() => document.querySelector('#gce-recovery'), 'retained second-thread DOM must not be autoexported after Back');
    host.replaceChildren(original);
    await until(() => document.querySelector('.gce-fab'), 'original first-thread node should be recognized');
    assert.equal(document.querySelector('#gce-recovery'), null);
    window.history.forward();
    await until(() => new URL(window.location.href).searchParams.get('q') === 'second-thread', 'Forward should restore second URL');
    await until(() => document.querySelector('#gce-recovery'), 'retained first-thread DOM must not be autoexported after Forward');
    host.replaceChildren(next);
    await until(() => document.querySelector('.gce-fab'), 'original second-thread node should be recognized');
    assert.equal(document.querySelector('#gce-recovery'), null);
});

test('recovery controls are removed from ordinary Search and empty AI Mode, and recover when removed', async t => {
    const { document, window } = await ambiguousNavigation(t);
    document.querySelector('#gce-recovery').remove();
    await until(() => document.querySelector('#gce-recovery'), 'removed recovery control should reconnect');
    assert.equal(document.querySelectorAll('#gce-recovery').length, 1);
    for (const next of ['/search?q=ordinary', '/search?udm=50']) {
        window.history.pushState({}, '', next);
        await delay(100);
        assert.equal(document.querySelector('#gce-recovery'), null);
        assert.equal(document.querySelector('#gce-recovery-overlay'), null);
        assert.equal(document.querySelector('.gce-fab'), null);
        assert.equal(document.querySelector('#gce-styles'), null);
    }
});

test('hidden or unmounted old messages cannot produce a recovery review', async t => {
    const { document, window } = production(t);
    await until(() => document.querySelector('.gce-fab'), 'initial conversation should activate');
    document.querySelector('main').hidden = true;
    window.history.pushState({}, '', '/search?udm=50&q=hidden-thread');
    await delay(450);
    assert.equal(document.querySelector('#gce-recovery'), null);
    assert.equal(document.querySelector('.gce-fab'), null);
    document.querySelector('main').replaceChildren();
    document.querySelector('main').hidden = false;
    await delay(350);
    assert.equal(document.querySelector('#gce-recovery'), null);
});

test('removing quarantined messages withdraws recovery without dropping valid virtualized cache', async t => {
    const { document } = await ambiguousNavigation(t);
    document.querySelector('main').replaceChildren();
    await until(() => !document.querySelector('#gce-recovery'), 'empty mount must not leave a stale recovery control');
    assert.equal(document.querySelector('.gce-fab'), null);
    assert.equal(document.querySelector('#gce-styles'), null);
});

const hiddenUnreviewedTurn = '<div style="display:none"><article class="CKgc1d" data-ved="unreviewed-hidden">' +
    '<div class="ilZyRc R7mRQb"><div role="heading">Unreviewed hidden prompt sentinel</div></div>' +
    '<section data-xid="VpUvz"><p>An unreviewed hidden response sentinel with sufficient content for extraction.</p></section>' +
    '</article></div>';

test('review confirmation rejects a newly inserted hidden segment that was absent from its snapshot', async t => {
    const { document } = await ambiguousNavigation(t);
    const preview = openReview(document);
    assert.doesNotMatch(preview, /Unreviewed hidden prompt sentinel/);
    document.querySelector('main').insertAdjacentHTML('beforeend', hiddenUnreviewedTurn);
    document.querySelector('#gce-review-confirm').click();
    assert.equal(document.querySelector('#gce-overlay'), null, 'unreviewed mounted roots invalidate this approval');
    assert.equal(document.querySelector('#gce-recovery-overlay'), null, 'the stale snapshot must close');
});

test('a hidden segment already mounted during review remains excluded after confirming visible messages', async t => {
    const { document } = await ambiguousNavigation(t);
    // Insert and review synchronously, before observer discovery can reclassify the page.
    document.querySelector('main').insertAdjacentHTML('beforeend', hiddenUnreviewedTurn);
    const preview = openReview(document);
    assert.doesNotMatch(preview, /Unreviewed hidden prompt sentinel|unreviewed hidden response sentinel/);
    document.querySelector('#gce-review-confirm').click();
    await until(() => document.querySelector('#gce-md-preview')?.value.includes('Second virtual prompt'), 'confirmed visible messages should remain exportable');
    await delay(800); // Include asynchronous discovery and the panel hydration pass.
    assert.doesNotMatch(document.querySelector('#gce-md-preview').value,
        /Unreviewed hidden prompt sentinel|unreviewed hidden response sentinel/,
        'confirmation must not silently widen from reviewed roots to hidden mounted roots');
    assert.equal(document.querySelector('.gce-fab-badge').textContent, '1');
});

test('observer discovery cannot silently activate a hidden new turn while visible-message review is pending', async t => {
    const { document } = await ambiguousNavigation(t);
    openReview(document);
    const confirm = document.querySelector('#gce-review-confirm');
    document.querySelector('main').insertAdjacentHTML('beforeend', hiddenUnreviewedTurn);
    await delay(700); // Let the normal debounced observer work run before confirmation.
    assert.equal(document.querySelector('.gce-fab'), null,
        'pending review must not be replaced by automatic export of unreviewed hidden content');
    assert.equal(document.querySelector('#gce-overlay'), null);
    confirm.click();
    await delay(80);
    assert.equal(document.querySelector('#gce-overlay'), null,
        'the old confirmation cannot approve a changed set of mounted roots');
});

test('a previously omitted root becoming visible offers explicit review inside the export panel', async t => {
    const { document } = await ambiguousNavigation(t);
    document.querySelector('main').insertAdjacentHTML('beforeend', hiddenUnreviewedTurn);
    openReview(document);
    document.querySelector('#gce-review-confirm').click();
    await until(() => document.querySelector('#gce-md-preview')?.value.includes('Second virtual prompt'), 'initial visible-only export should finish hydration');
    const hiddenRoot = document.querySelector('[data-ved="unreviewed-hidden"]');
    hiddenRoot.parentElement.style.display = '';
    await until(() => document.querySelector('#gce-review-visible'), 'visibility change should offer review for unconfirmed messages');
    assert.doesNotMatch(document.querySelector('#gce-md-preview').value, /Unreviewed hidden prompt sentinel/);
    assert.equal(document.querySelector('.gce-fab-badge').textContent, '1');
    document.querySelector('#gce-review-visible').click();
    const preview = document.querySelector('#gce-review-preview').value;
    assert.match(preview, /Second virtual prompt/);
    assert.match(preview, /Unreviewed hidden prompt sentinel/);
    assert.doesNotMatch(preview, /First virtual prompt/);
    document.querySelector('#gce-review-confirm').click();
    await until(() => document.querySelector('#gce-md-preview')?.value.includes('Unreviewed hidden prompt sentinel'), 'newly reviewed messages should become exportable');
    assert.equal(document.querySelector('.gce-fab-badge').textContent, '2');
    assert.equal(document.querySelector('#gce-review-visible'), null);
});
