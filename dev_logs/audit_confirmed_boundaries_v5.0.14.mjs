// Source-pinned checks of issues found during the independent candidate review.
// Synthetic JSDOM only: no manager installation, Google session, or network access.
// Usage: node dev_logs/audit_confirmed_boundaries_v5.0.14.mjs [userscript-path] [json-output-path]
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import { JSDOM, VirtualConsole } from 'jsdom';

const [sourceArgument = 'userscript/Google_AI_Canvas_Exporter.user.js', outputArgument] = process.argv.slice(2);
const original = readFileSync(resolve(sourceArgument), 'utf8');
if (!original.includes('const DEBUG = false;')) throw new Error('Expected default-off diagnostics.');
const source = original.replace('const DEBUG = false;', 'const DEBUG = true;');
const delay = ms => new Promise(resolveDelay => setTimeout(resolveDelay, ms));
const weakURL = 'https://www.google.com/search?udm=50&q=first&mstk=one';
const date = '2026-12-07T10:00:00-08:00';
const turn = (id, timestamp = date, response = 'Initial substantive synthetic response.') => `<article class="CKgc1d" data-ved="${id}"><div class="ilZyRc R7mRQb"><div>Synthetic ${id} prompt.</div></div><time datetime="${timestamp}">${timestamp}</time><section data-xid="VpUvz"><p>${response}</p></section></article>`;
const wrap = content => `<!doctype html><body><button aria-label="New thread">New thread</button><main jsname="coFSxe">${content}</main></body>`;
const twoTurns = turn('old-unmounted') + turn('old-anchor');
const sourceFixture = readFileSync('test/fixtures/modern-canvas-mixed.html', 'utf8')
    .replace('<body>', '<body><button aria-label="New thread">New thread</button>');

async function check(name, options, operation, expectation) {
    const errors = [];
    const virtualConsole = new VirtualConsole();
    virtualConsole.on('jsdomError', error => errors.push(error.name || 'jsdomError'));
    virtualConsole.on('error', () => errors.push('console.error'));
    const dom = new JSDOM(options.html || wrap(turn('first')), {
        url: options.url || weakURL, runScripts: 'outside-only', pretendToBeVisual: true, virtualConsole
    });
    const window = dom.window;
    const native = { pushState: window.history.pushState, replaceState: window.history.replaceState };
    try {
        options.before?.(window, native);
        const loadingBefore = window.document.readyState === 'loading';
        window.eval(source);
        const earlyHooks = loadingBefore && window.history.pushState !== native.pushState &&
            window.history.replaceState !== native.replaceState;
        await delay(800);
        const initial = window.__GCE_DEBUG__.report().state;
        const details = await operation(window, native) || {};
        await delay(1100);
        const report = window.__GCE_DEBUG__.report();
        const result = { scenario: name, initialTurns: initial.turns,
            mountedTurns: window.document.querySelectorAll('.CKgc1d').length,
            finalTurns: report.state.turns, finalCanvases: report.state.canvases,
            routeResets: report.counters['route.reset'] || 0,
            earlyHooks, panel: !!window.document.querySelector('#gce-overlay'), ...details, errors };
        result.passed = errors.length === 0 && expectation(result);
        return result;
    } finally { dom.window.close(); }
}

const checks = [
    check('unknown_leading_root_cannot_transfer_detached_history', { html: wrap(twoTurns) }, async window => {
        window.document.querySelector('[data-ved="old-unmounted"]').remove();
        await delay(350);
        const host = window.document.querySelector('main');
        host.insertAdjacentHTML('afterbegin', turn('untrusted-prefix'));
        host.insertAdjacentHTML('beforeend', turn('new-tail'));
        window.history.pushState({}, '', '/search?udm=50&q=unrelated&mstk=two');
    }, result => result.finalTurns === 2 && result.routeResets >= 1),
    check('changed_baseline_prompt_cannot_transfer_old_snapshot', { html: wrap(twoTurns) }, async window => {
        const root = window.document.querySelector('[data-ved="old-unmounted"]');
        root.querySelector('.ilZyRc div').textContent = 'Unrelated rewritten synthetic prompt.';
        root.querySelector('[data-xid] p').textContent = 'Unrelated rewritten substantive response.';
        window.document.querySelector('main').insertAdjacentHTML('beforeend', turn('new-tail'));
        window.history.pushState({}, '', '/search?udm=50&q=unrelated&mstk=two');
    }, result => result.finalTurns === 2 && result.routeResets >= 1),
    check('positive_session_change_without_URL_change_isolates_cache', {
        html: wrap('<div data-session-thread-id="session-a"></div>' + twoTurns)
    }, async window => {
        window.document.querySelector('main').innerHTML = '<div data-session-thread-id="session-b"></div>' + turn('only-new');
    }, result => result.finalTurns === 1 && result.routeResets >= 1),
    check('completed_stream_retains_first_turn_on_weak_followup', {}, async window => {
        window.document.querySelector('[data-xid] p').textContent = 'Completed synthetic response with additional streamed explanation after initial capture.';
        await delay(450);
        window.document.querySelector('main').insertAdjacentHTML('beforeend', turn('second'));
        window.history.replaceState({}, '', '/search?udm=50&q=second&mstk=two');
    }, result => result.finalTurns === 2 && result.routeResets === 0),
    check('remounted_stable_turn_date_correction_does_not_duplicate', { url: weakURL + '&mtid=fixture-thread' }, async window => {
        window.document.querySelector('article').outerHTML = turn('first', '2026-12-07T11:00:00-08:00');
    }, result => result.mountedTurns === 1 && result.finalTurns === 1),
    check('explicit_new_thread_blocks_old_canvas_stream_but_accepts_new_node', { html: sourceFixture }, async window => {
        window.document.querySelector('[aria-label="New thread"]').click();
        await delay(600);
        const oldSource = window.document.querySelector('[data-xid="mnldjf"]');
        oldSource.textContent = oldSource.textContent.replace('Mixed Modern Canvas', 'Late old canvas update');
        await delay(800);
        const oldCanvasRevived = window.__GCE_DEBUG__.report().state.canvases !== 0;
        const newCanvas = window.document.querySelector('section[aria-label="Canvas"]').cloneNode(true);
        const newSource = newCanvas.querySelector('[data-xid="mnldjf"]');
        newSource.textContent = newSource.textContent.replace('Late old canvas update', 'New independently owned canvas');
        window.document.body.appendChild(newCanvas);
        return { oldCanvasRevived };
    }, result => !result.oldCanvasRevived && result.finalTurns === 0 && result.finalCanvases === 1),
    check('nonwritable_history_methods_preserve_discovery_and_polling', {
        before(window, native) {
            for (const method of ['pushState', 'replaceState']) Object.defineProperty(window.history, method,
                { value: native[method], writable: false, configurable: false });
        }
    }, async (window, native) => {
        window.document.querySelector('main').insertAdjacentHTML('beforeend', turn('second'));
        native.replaceState.call(window.history, {}, '', '/search?udm=50&q=second&mstk=two');
    }, result => result.initialTurns === 1 && result.finalTurns === 2 && result.routeResets === 0),
    check('early_hooks_and_explicit_visible_review_remain_functional', {}, async window => {
        window.history.pushState({}, '', '/search?udm=50&q=ambiguous&mstk=two');
        await delay(700);
        const recoveryOffered = !!window.document.querySelector('#gce-recovery');
        window.document.querySelector('#gce-recovery')?.click();
        const previewOpened = !!window.document.querySelector('#gce-review-preview');
        window.document.querySelector('#gce-review-confirm')?.click();
        return { recoveryOffered, previewOpened };
    }, result => result.earlyHooks && result.recoveryOffered && result.previewOpened && result.finalTurns === 1 && result.panel)
];
const results = await Promise.all(checks);
const report = { schema: 1, kind: 'controlled_jsdom_confirmed_boundary_audit',
    sourceVersion: original.match(/^\/\/ @version\s+(\S+)/m)?.[1] || 'unknown',
    sourceSHA256: createHash('sha256').update(original).digest('hex'), generatedAt: new Date().toISOString(),
    runtime: process.version, managerExecuted: false, liveGoogle: false, networkRequested: false,
    checks: results.length, passed: results.filter(result => result.passed).length, results };
const output = JSON.stringify(report, null, 2) + '\n';
if (outputArgument) writeFileSync(resolve(outputArgument), output);
process.stdout.write(output);
process.exitCode = report.passed === report.checks ? 0 : 1;
