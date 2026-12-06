import test from 'node:test';
import assert from 'node:assert/strict';
import { loadUserscript } from './load-userscript.mjs';

const answer = '<section data-xid="VpUvz"><p>A complete answer with sufficient explanatory detail.</p></section>';
const turn = (prompt = 'Repeat this question.', time = '') => `<article class="CKgc1d"><div class="ilZyRc R7mRQb"><div role="heading">${prompt}</div></div>${time ? `<time datetime="${time}">${time}</time>` : ''}${answer}</article>`;
function fixture(t, content) {
    const loaded = loadUserscript(`<!doctype html><body><main jsname="coFSxe">${content}</main></body>`);
    t.after(() => loaded.dom.window.close());
    return loaded;
}

for (const timestamp of ['', '2026-12-05T11:00:00-08:00']) {
    test(`distinct simultaneous anonymous turns stay separate with ${timestamp ? 'equal' : 'missing'} dates`, t => {
        const { api } = fixture(t, turn('Repeat this question.', timestamp) + turn('Repeat this question.', timestamp));
        api.captureMountedTurns();
        const turns = api.getCachedTurns();
        assert.equal(turns.length, 2);
        assert.notEqual(turns[0].id, turns[1].id);
        api.captureMountedTurns();
        assert.equal(api.getCachedTurns().length, 2, 'repeated scans must not duplicate either turn');
    });
}

test('a new anonymous duplicate before an existing node does not take its cached identity', t => {
    const { api, document } = fixture(t, turn());
    api.captureMountedTurns();
    const existingId = api.getCachedTurns()[0].id;
    const original = document.querySelector('.CKgc1d');
    original.before(original.cloneNode(true));
    api.captureMountedTurns({ reindex: true });
    const turns = api.getCachedTurns();
    assert.equal(turns.length, 2);
    assert.equal(turns[1].id, existingId, 'the original mounted node keeps its identity');
    assert.notEqual(turns[0].id, existingId);
});

test('simultaneous anonymous duplicates remain distinct through remount and individual date updates', t => {
    const { api, document } = fixture(t, turn() + turn());
    api.captureMountedTurns();
    for (const node of [...document.querySelectorAll('.CKgc1d')]) node.replaceWith(node.cloneNode(true));
    api.captureMountedTurns();
    assert.equal(api.getCachedTurns().length, 2);
    document.querySelectorAll('.ilZyRc')[1].insertAdjacentHTML('afterend', '<time datetime="2026-12-05T12:00:00-08:00">Noon</time>');
    api.captureMountedTurns();
    const turns = api.getCachedTurns();
    assert.equal(turns.length, 2);
    assert.equal(turns[0].timestamp, '');
    assert.equal(turns[1].timestamp, '2026-12-05T12:00:00-08:00');
});

test('recycling an anonymous node for another prompt retains the old turn alias for remount', t => {
    const { api, document } = fixture(t, turn('First virtual prompt.'));
    const firstHTML = document.querySelector('.CKgc1d').outerHTML;
    api.captureMountedTurns();
    document.querySelector('[role="heading"]').textContent = 'Second virtual prompt.';
    api.captureMountedTurns();
    document.querySelector('main').innerHTML = firstHTML;
    api.captureMountedTurns();
    assert.equal(api.getCachedTurns().length, 2);
    assert.deepEqual(Array.from(api.getCachedTurns(), value => value.prompt), ['First virtual prompt.', 'Second virtual prompt.']);
});

for (const label of ['Copy prompt', 'Copy text', 'Copy message', 'Copy to clipboard', 'Copy link', 'Copy response']) {
    test(`generic control label "${label}" is not fabricated into a prompt`, t => {
        const { api, document } = fixture(t, `<article class="CKgc1d"><div class="ilZyRc R7mRQb"><span class="L6HOGc">Yesterday</span><button aria-label="${label}">Copy</button></div>${answer}</article>`);
        assert.equal(api.extractUserText(document.querySelector('.CKgc1d')), '');
        api.captureMountedTurns();
        assert.equal(api.hasExportableConversation(), false, 'a generic control does not verify a complete conversation');
    });
}

test('literal prompt text and informative legacy Copy labels remain available', t => {
    const { api, document } = fixture(t, '<div class="ilZyRc R7mRQb"><div>prompt</div><button aria-label="Copy prompt">Copy</button></div>');
    assert.equal(api.extractUserText(document.querySelector('.ilZyRc')), 'prompt');
    document.querySelector('.ilZyRc').innerHTML = '<button aria-label="Copy Explain this complete legacy question">Copy</button>';
    assert.equal(api.extractUserText(document.querySelector('.ilZyRc')), 'Explain this complete legacy question');
});
