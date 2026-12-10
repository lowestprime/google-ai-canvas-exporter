// Controlled JSDOM audit of production route handling; not an installed manager test.
// Usage: node dev_logs/audit_scriptcat_navigation_v5.0.14.mjs [userscript-path] [json-output-path]
// A released baseline is expected to exit 1 when its continuation checks fail.
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import { JSDOM, VirtualConsole } from 'jsdom';

const [sourceArgument = 'userscript/Google_AI_Canvas_Exporter.user.js', outputArgument] = process.argv.slice(2);
const sourcePath = resolve(sourceArgument);
const original = readFileSync(sourcePath, 'utf8');
if (!original.includes('const DEBUG = false;')) throw new Error('Expected the default-off debug declaration.');
const source = original.replace('const DEBUG = false;', 'const DEBUG = true;');
const delay = ms => new Promise(resolveDelay => setTimeout(resolveDelay, ms));
const turn = index => `<article class="CKgc1d" data-ved="fixture-${index}"><div class="ilZyRc R7mRQb"><div>Synthetic prompt ${index}.</div></div><section data-xid="VpUvz"><p>Synthetic answer ${index} with enough ordinary prose for supported extraction.</p></section></article>`;
const scenarios = [
    { name: 'wrapped_replace_immediate_append', method: 'replaceState' },
    { name: 'wrapped_push_immediate_append', method: 'pushState' },
    { name: 'retained_native_replace_poll_only', method: 'replaceState', native: true },
    { name: 'retained_native_push_poll_only', method: 'pushState', native: true },
    { name: 'wrapped_replace_already_captured_append', method: 'replaceState', captured: true },
    { name: 'stable_mtid_native_replace_control', method: 'replaceState', native: true, strong: true }
];

async function auditScenario(scenario) {
    const errors = [];
    const console = new VirtualConsole();
    console.on('jsdomError', error => errors.push(error.name || 'jsdomError'));
    console.on('error', () => errors.push('console.error'));
    const baseURL = `https://www.google.com/search?udm=50&q=first&mstk=token-a${scenario.strong ? '&mtid=stable-fixture' : ''}`;
    const dom = new JSDOM(`<!doctype html><body><main jsname="coFSxe">${turn(1)}</main></body>`, {
        url: baseURL, runScripts: 'outside-only', pretendToBeVisual: true, virtualConsole: console
    });
    const window = dom.window;
    // Retain actual native functions before the exporter can wrap them.
    const native = { pushState: window.history.pushState, replaceState: window.history.replaceState };
    try {
        // Model only the official beta.5 @grant none compilation scope/receiver.
        // Extension registration, load handshake and browser execution worlds are absent.
        const compile = window.Function(`with(arguments[0]||this.$){return(async function(){\n${source}\n}).call(this);}`);
        const info = { scriptHandler: 'ScriptCat', version: '1.5.0.1600' };
        await compile.call(window, { GM: { info }, GM_info: info }, 'Synthetic compile-wrapper fixture');
        await delay(800);
        const before = window.__GCE_DEBUG__.report();
        const firstFAB = window.document.querySelector('.gce-fab');
        window.document.querySelector('main').insertAdjacentHTML('beforeend', turn(2));
        if (scenario.captured) await delay(500);
        const capturedBeforeURL = window.__GCE_DEBUG__.report().state.turns;
        const nextURL = `/search?udm=50&q=second&mstk=token-b${scenario.strong ? '&mtid=stable-fixture' : ''}`;
        if (scenario.native) native[scenario.method].call(window.history, {}, '', nextURL);
        else window.history[scenario.method]({}, '', nextURL);
        await delay(1100);
        const after = window.__GCE_DEBUG__.report();
        const result = {
            scenario: scenario.name,
            initialTurns: before.state.turns,
            capturedBeforeURL,
            finalTurns: after.state.turns,
            routeResets: after.counters['route.reset'] || 0,
            observerBinds: after.counters['observer.bind'] || 0,
            promptContainerExtractions: after.counters['prompt.container'] || 0,
            fabPreserved: !!firstFAB && window.document.querySelector('.gce-fab') === firstFAB,
            recoveryVisible: !!window.document.querySelector('#gce-recovery'),
            errors
        };
        result.stableContinuation = result.initialTurns === 1 && result.finalTurns === 2 &&
            result.routeResets === 0 && result.fabPreserved && !result.recoveryVisible && errors.length === 0 &&
            (!scenario.captured || result.capturedBeforeURL === 2);
        return result;
    } finally {
        dom.window.close();
    }
}

const results = await Promise.all(scenarios.map(auditScenario));
const report = {
    schema: 1,
    kind: 'controlled_jsdom_navigation_audit',
    sourceVersion: original.match(/^\/\/ @version\s+(\S+)/m)?.[1] || 'unknown',
    sourceSHA256: createHash('sha256').update(original).digest('hex'),
    generatedAt: new Date().toISOString(),
    runtime: process.version,
    managerExecuted: false,
    liveGoogle: false,
    networkRequested: false,
    method: 'JSDOM production initialization, DEBUG true only, ScriptCat beta.5 compile-wrapper shape with @grant none named GM metadata; real extension not installed or executed.',
    checks: results.length,
    passed: results.filter(result => result.stableContinuation).length,
    results
};
const output = JSON.stringify(report, null, 2) + '\n';
if (outputArgument) writeFileSync(resolve(outputArgument), output);
process.stdout.write(output);
process.exitCode = report.passed === report.checks ? 0 : 1;
