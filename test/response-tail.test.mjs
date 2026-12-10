import test from 'node:test';
import assert from 'node:assert/strict';
import { loadUserscript } from './load-userscript.mjs';

// Synthetic long-answer boundaries, not captured private conversations.
for (const kind of ['paragraph', 'code']) {
    test(`a streamed ${kind} tail beyond 20,000 characters refreshes cached Markdown`, t => {
        const prefix = 'A long response remains meaningful throughout. '.repeat(550);
        const body = kind === 'code' ? `<pre><code>${prefix}INITIAL_TAIL</code></pre>` : `<p>${prefix}INITIAL_TAIL</p>`;
        const { dom, document, api } = loadUserscript(`<!doctype html><main jsname="coFSxe">
            <article class="CKgc1d" data-ved="long-tail">
            <div class="ilZyRc R7mRQb"><div>Explain a long example.</div></div>
            <section data-xid="VpUvz">${body}</section></article></main>`,
        'https://www.google.com/search?udm=50&q=long&mtid=tail-thread');
        t.after(() => dom.window.close());
        api.captureMountedTurns();
        assert.equal(api.getCachedTurns().length, 1);
        assert.ok(api.getCachedTurns()[0].bodyMarkdown.includes('INITIAL_TAIL'));
        const conversions = api.debugStats.markdownConversions;
        document.querySelector(kind === 'code' ? 'code' : 'p').textContent = `${prefix}UPDATED_TAIL`;
        api.captureMountedTurns();
        assert.equal(api.getCachedTurns().length, 1, 'streaming updates the existing turn');
        assert.ok(api.getCachedTurns()[0].bodyMarkdown.includes('UPDATED_TAIL'), 'the changed tail must be exported');
        assert.ok(!api.getCachedTurns()[0].bodyMarkdown.includes('INITIAL_TAIL'), 'the old tail must be replaced');
        assert.equal(api.debugStats.markdownConversions, conversions + 1);
        api.captureMountedTurns();
        assert.equal(api.debugStats.markdownConversions, conversions + 1, 'an unchanged long answer still reuses its Markdown');
    });
}

for (const kind of ['link destination', 'code language']) {
    test(`a delayed ${kind} update refreshes Markdown even when the response prose is unchanged`, t => {
        const body = kind === 'link destination'
            ? '<p>A detailed answer includes a <a href="https://example.org/old">supporting reference</a> for context.</p>'
            : '<div class="aiModeUiCodeBlock__Container"><div class="a2TNg"><span class="GlO4G">python</span></div><pre><code>print("A sufficiently long code example")</code></pre></div>';
        const { dom, document, api } = loadUserscript(`<!doctype html><main jsname="coFSxe">
            <article class="CKgc1d" data-ved="render-refresh">
            <div class="ilZyRc R7mRQb"><div>Explain this example.</div></div>
            <section data-xid="VpUvz">${body}</section></article></main>`);
        t.after(() => dom.window.close());
        api.captureMountedTurns();
        const before = api.getCachedTurns()[0].bodyMarkdown;
        const conversions = api.debugStats.markdownConversions;
        if (kind === 'link destination') document.querySelector('a').href = 'https://example.org/new';
        else document.querySelector('.GlO4G').textContent = 'javascript';
        api.captureMountedTurns();
        assert.equal(api.getCachedTurns().length, 1);
        const after = api.getCachedTurns()[0].bodyMarkdown;
        assert.notEqual(after, before);
        assert.ok(after.includes(kind === 'link destination' ? 'https://example.org/new' : '```javascript'));
        assert.ok(!after.includes(kind === 'link destination' ? 'https://example.org/old' : '```python'));
        assert.equal(api.debugStats.markdownConversions, conversions + 1);
        api.captureMountedTurns();
        assert.equal(api.debugStats.markdownConversions, conversions + 1);
    });
}

test('the normal observer refreshes a changed response link without a manual capture', async t => {
    const { dom, document, api } = loadUserscript(`<!doctype html><main jsname="coFSxe">
        <article class="CKgc1d" data-ved="observed-link"><div class="ilZyRc R7mRQb"><div>Explain this reference.</div></div>
        <section data-xid="VpUvz"><p>A detailed response cites a <a href="https://example.org/before">supporting reference</a>.</p></section></article></main>`);
    t.after(() => dom.window.close());
    api.resetRouteState(api.deriveRouteKey());
    api.reconcileRoute();
    assert.ok(api.getCachedTurns()[0].bodyMarkdown.includes('https://example.org/before'));
    document.querySelector('a').href = 'https://example.org/after';
    const deadline = Date.now() + 2200;
    while (!api.getCachedTurns()[0]?.bodyMarkdown.includes('https://example.org/after') && Date.now() < deadline)
        await new Promise(resolve => setTimeout(resolve, 20));
    assert.equal(api.getCachedTurns().length, 1);
    assert.ok(api.getCachedTurns()[0].bodyMarkdown.includes('https://example.org/after'));
    assert.ok(!api.getCachedTurns()[0].bodyMarkdown.includes('https://example.org/before'));
});
