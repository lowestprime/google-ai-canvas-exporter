import test from 'node:test';
import assert from 'node:assert/strict';
import { loadUserscript } from './load-userscript.mjs';

// Synthetic fixtures model the reported selector loss and adjacent failure modes.
// They are not captures of Google's December DOM or live-browser verification.
const firstDate = '2026-12-04T19:05:00-08:00';
const secondDate = '2026-12-05T08:10:00-08:00';
const response = '<section data-xid="VpUvz"><p>A sufficiently long answer with useful detail.</p></section>';
const prompt = text => `<div class="ilZyRc R7mRQb"><div role="heading"><span class="iMqumd">You said:</span><span>${text}</span></div></div>`;
const date = value => `<time class="kwdzO" datetime="${value}">Displayed turn time</time>`;
const page = content => `<!doctype html><html><body><main jsname="coFSxe"><div data-xid="aim-mars-turn-root">${content}</div></main></body></html>`;
const turn = (text, metadata = '', attributes = 'data-ved="december-turn"') => `<article class="CKgc1d" ${attributes}>${prompt(text)}${metadata}${response}</article>`;

function fixture(t, html) {
    const loaded = loadUserscript(html);
    t.after(() => loaded.dom.window.close());
    return loaded;
}

for (const [name, html] of [
    ['heading', '<div class="ilZyRc R7mRQb"><div role="heading">'],
    ['headingless classic', '<div class="ilZyRc R7mRQb"><div>'],
    ['mixed', '<div class="Ax52xb"><div class="sJvql">'],
    ['legacy', '<div class="tonYlb"><div>']
]) {
    test(`December prompt cleaning: ${name} strips UI metadata and preserves authored temporal text`, t => {
        const body = `${html}<span class="iMqumd">You said:</span><span>Compare December 4 and December 5 at 9:30 AM.</span>
            <span class="L6HOGc"><time datetime="${firstDate}">TURN DATE</time></span>
            <span class="kwdzO">SECOND TURN DATE</span><span data-xid="DChuCc">THIRD TURN DATE</span>
            <button aria-label="Copy Compare December 4 and December 5 at 9:30 AM.">Copy</button>
            <span role="button">Edit</span><span aria-hidden="true">Hidden UI</span></div></div>`;
        const { api, document } = fixture(t, page(body));
        const target = document.querySelector('.ilZyRc, .Ax52xb, .tonYlb');
        const before = target.outerHTML;
        assert.equal(api.extractUserText(target), 'Compare December 4 and December 5 at 9:30 AM.');
        assert.equal(target.outerHTML, before, 'cleaning must operate on a clone');
    });
}

test('headingless prompt does not need an English copy-button aria-label', t => {
    const { api, document } = fixture(t, page(`<article class="CKgc1d"><div class="ilZyRc R7mRQb"><div>Expliquez les dates du 4 et 5 décembre.</div><button aria-label="Copier">Copier</button></div>${response}</article>`));
    assert.equal(api.extractUserText(document.querySelector('.CKgc1d')), 'Expliquez les dates du 4 et 5 décembre.');
    assert.equal(api.extractConversationTurns().length, 1);
});

test('backward compatibility: classic copy-label fallback still extracts unavailable prompt text', t => {
    const { api, document } = fixture(t, page('<div class="ilZyRc R7mRQb"><button aria-label="Copy A legacy fallback prompt">Copy</button></div>'));
    assert.equal(api.extractUserText(document.querySelector('.ilZyRc')), 'A legacy fallback prompt');
});

test('blank prompt UI and response-only headings do not become user prompts', t => {
    const { api, document } = fixture(t, page(`<article class="CKgc1d"><div class="ilZyRc R7mRQb"><span class="iMqumd">You said:</span><span class="L6HOGc">Yesterday</span><button>Copy</button></div><section data-xid="VpUvz"><h2>A response heading</h2><p>A sufficiently long response body.</p></section></article>`));
    assert.equal(api.extractUserText(document.querySelector('.CKgc1d')), '');
});

test('prompt metadata appears once in Markdown and disappears when Turn dates is off', t => {
    const { api } = fixture(t, page(`<article class="CKgc1d" data-ved="single-date"><div class="ilZyRc R7mRQb"><div role="heading"><span class="iMqumd">You said:</span><span>Explain the regression.</span><span class="L6HOGc">Friday, December 4, 2026</span></div></div>${response}</article>`));
    const turns = api.extractConversationTurns();
    assert.equal(turns.length, 1);
    const options = { turns, title: 'December fixture', frontmatter: false };
    const withDates = api.buildConversationMarkdown({ ...options, turnDates: true });
    const withoutDates = api.buildConversationMarkdown({ ...options, turnDates: false });
    assert.equal((withDates.match(/Friday, December 4, 2026/g) || []).length, 1);
    assert.doesNotMatch(withoutDates, /Friday, December 4, 2026/);
    assert.match(withoutDates, /Explain the regression/);
});

test('nested machine-readable datetime wins over its enclosing display-label wrapper', t => {
    const { api, document } = fixture(t, page(turn('Which date is authoritative?', `<span class="L6HOGc">December 4, 2026 at <time datetime="${firstDate}">7:05 PM</time></span>`)));
    assert.equal(api.extractTurnDate(document.querySelector('.CKgc1d')), firstDate);
    assert.equal(api.extractConversationTurns()[0].timestamp, firstDate);
});

test('display-only metadata is retained as supplied, without inventing a date or timezone', t => {
    const { api } = fixture(t, page(turn('Keep the date label.', '<span data-xid="DChuCc">Yesterday at 7:05 PM</span>')));
    assert.equal(api.extractConversationTurns()[0].timestamp, 'Yesterday at 7:05 PM');
});

test('date siblings outside an extra prompt wrapper stay associated with their own turn', t => {
    const { api } = fixture(t, page(`<article class="CKgc1d" data-ved="wrapper-date"><div class="prompt-shell">${prompt('Prompt with an extra wrapper.')}</div>${date(firstDate)}${response}</article>`));
    assert.equal(api.extractConversationTurns()[0].timestamp, firstDate);
});

test('separate legacy prompt container supplies its own date to the following response segment', t => {
    const { api } = fixture(t, page(`<div class="tonYlb"><div class="prompt-shell">${prompt('Prompt outside the response.')}</div>${date(firstDate)}</div><article class="CKgc1d" data-ved="separate-response">${response}</article>`));
    const turns = api.extractConversationTurns();
    assert.equal(turns.length, 1);
    assert.equal(turns[0].prompt, 'Prompt outside the response.');
    assert.equal(turns[0].timestamp, firstDate);
});

test('a date absent from one turn is not borrowed from the next turn via their shared host', t => {
    const { api } = fixture(t, page(`${prompt('Undated first prompt.')}<article class="CKgc1d" data-ved="undated-response">${response}</article><div class="tonYlb">${prompt('Dated second prompt.')}${date(secondDate)}</div><article class="CKgc1d" data-ved="dated-response">${response}</article>`));
    const turns = api.extractConversationTurns();
    assert.equal(turns.length, 2);
    assert.equal(turns[0].timestamp, '');
    assert.equal(turns[1].timestamp, secondDate);
});

test('response-body time elements are content, not turn metadata', t => {
    const { api, document } = fixture(t, page(`<article class="CKgc1d" data-ved="historical-date">${prompt('Describe this historical event.')}<section data-xid="VpUvz"><p>The historical event occurred on <time datetime="1969-07-20">July 20, 1969</time> and should remain in the answer.</p></section></article>`));
    assert.equal(api.extractTurnDate(document.querySelector('.CKgc1d')), '');
    const turns = api.extractConversationTurns();
    assert.equal(turns[0].timestamp, '');
    assert.match(turns[0].bodyMarkdown, /July 20, 1969/);
});

test('stable DOM turn refreshes its timestamp without duplicating cached turns', t => {
    const { api, document } = fixture(t, page(turn('Refresh metadata.', date(firstDate))));
    api.captureMountedTurns();
    document.querySelector('time').setAttribute('datetime', secondDate);
    api.captureMountedTurns();
    assert.equal(api.getCachedTurns().length, 1);
    assert.equal(api.getCachedTurns()[0].timestamp, secondDate);
    document.querySelector('time').remove();
    api.captureMountedTurns();
    assert.equal(api.getCachedTurns().length, 1);
    assert.equal(api.getCachedTurns()[0].timestamp, '', 'removed metadata must not remain cached');
});

test('turn without DOM identity does not duplicate when a timestamp appears after first capture', t => {
    const { api, document } = fixture(t, page(turn('A date arrives later.', '', '')));
    api.captureMountedTurns();
    document.querySelector('.ilZyRc').insertAdjacentHTML('afterend', date(firstDate));
    api.captureMountedTurns();
    assert.equal(api.getCachedTurns().length, 1);
    assert.equal(api.getCachedTurns()[0].timestamp, firstDate);
});

test('stable DOM turn refreshes prompt content even while its answer is unchanged', t => {
    const { api, document } = fixture(t, page(turn('Original prompt.', date(firstDate))));
    api.captureMountedTurns();
    document.querySelector('[role="heading"] span:last-child').textContent = 'Corrected prompt.';
    api.captureMountedTurns();
    assert.equal(api.getCachedTurns().length, 1);
    assert.equal(api.getCachedTurns()[0].prompt, 'Corrected prompt.');
});

test('a hidden preferred heading falls back to the visible prompt container', t => {
    const { api, document } = fixture(t, page('<div class="ilZyRc R7mRQb"><div role="heading" hidden>Hidden control label</div><div>Actual visible prompt.</div></div>'));
    assert.equal(api.extractUserText(document.querySelector('.ilZyRc')), 'Actual visible prompt.');
});

test('a preferred mixed-text node within hidden UI does not override visible prompt text', t => {
    const { api, document } = fixture(t, page('<div class="Ax52xb"><div aria-hidden="true"><span class="sJvql">Hidden control label</span></div><div>Actual visible mixed prompt.</div></div>'));
    assert.equal(api.extractUserText(document.querySelector('.Ax52xb')), 'Actual visible mixed prompt.');
});

test('remounting an anonymous turn after its date arrives does not duplicate the cached snapshot', t => {
    const { api, document } = fixture(t, page(turn('A date arrives before remount.', '', '')));
    api.captureMountedTurns();
    document.querySelector('.ilZyRc').insertAdjacentHTML('afterend', date(firstDate));
    api.captureMountedTurns();
    const original = document.querySelector('.CKgc1d');
    original.replaceWith(original.cloneNode(true));
    api.captureMountedTurns();
    assert.equal(api.getCachedTurns().length, 1);
    assert.equal(api.getCachedTurns()[0].timestamp, firstDate);
});

test('remounting an anonymous turn after its answer streams preserves one updated snapshot', t => {
    const { api, document } = fixture(t, page(turn('The answer is still streaming.', date(firstDate), '')));
    api.captureMountedTurns();
    document.querySelector('[data-xid="VpUvz"] p').textContent = 'The completed response includes additional details and is now ready.';
    api.captureMountedTurns();
    assert.equal(api.getCachedTurns().length, 1);
    const original = document.querySelector('.CKgc1d');
    original.replaceWith(original.cloneNode(true));
    api.captureMountedTurns();
    assert.equal(api.getCachedTurns().length, 1);
    assert.match(api.getCachedTurns()[0].bodyMarkdown, /completed response includes additional details/);
});

test('separate anonymous turns with equal prompt and answer but distinct dates stay separate', t => {
    const { api } = fixture(t, page(turn('Repeated question.', date(firstDate), '') + turn('Repeated question.', date(secondDate), '')));
    api.captureMountedTurns();
    const turns = api.getCachedTurns();
    assert.equal(turns.length, 2);
    assert.equal(turns[0].timestamp, firstDate);
    assert.equal(turns[1].timestamp, secondDate);
    assert.notEqual(turns[0].id, turns[1].id);
});

test('a recycled anonymous DOM node with a different prompt keeps both genuine turns', t => {
    const { api, document } = fixture(t, page(turn('First question in the reused node.', date(firstDate), '')));
    api.captureMountedTurns();
    document.querySelector('[role="heading"] span:last-child').textContent = 'Second question in the reused node.';
    document.querySelector('time').setAttribute('datetime', secondDate);
    api.captureMountedTurns();
    assert.equal(api.getCachedTurns().length, 2);
    assert.equal(api.getCachedTurns()[0].prompt, 'First question in the reused node.');
    assert.equal(api.getCachedTurns()[1].prompt, 'Second question in the reused node.');
});

test('mixed-response time prose stays out of metadata without a classic response selector', t => {
    const { api, document } = fixture(t, page('<div class="Eltaeb"><div><div><div class="Ax52xb"><span class="sJvql">Discuss a historical date.</span></div></div><div class="n6owBd">A historical event took place on <time datetime="1969-07-20">July 20, 1969</time> and this detail belongs in the answer.</div></div></div>'));
    assert.equal(api.extractTurnDate(document.querySelector('.Eltaeb')), '');
    const turns = api.extractConversationTurns();
    assert.equal(turns.length, 1);
    assert.equal(turns[0].timestamp, '');
    assert.match(turns[0].bodyMarkdown, /July 20, 1969/);
});

test('disabling Turn dates preserves temporal content authored in the prompt and response', t => {
    const { api } = fixture(t, page(`<article class="CKgc1d">${prompt('Compare December 4 and December 5 at 9:30 AM.')}${date(firstDate)}<section data-xid="VpUvz"><p>Keep the reference to <time datetime="1969-07-20">July 20, 1969</time> in this response.</p></section></article>`));
    const markdown = api.buildConversationMarkdown({ turns: api.extractConversationTurns(), title: 'Authored dates', frontmatter: false, turnDates: false });
    assert.match(markdown, /Compare December 4 and December 5 at 9:30 AM/);
    assert.match(markdown, /July 20, 1969/);
    assert.doesNotMatch(markdown, /2026-12-04T19:05:00-08:00|Displayed turn time/);
});
