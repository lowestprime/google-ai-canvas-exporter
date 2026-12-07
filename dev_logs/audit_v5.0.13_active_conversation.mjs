import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

// Deterministic synthetic-DOM diagnostics, not live-browser timing or Google evidence.
// Use --ref <git revision> for the released source, or omit it for the worktree.
const root = fileURLToPath(new URL('../', import.meta.url));
const require = createRequire(import.meta.url);
let jsdom;
let jsdomVersion;
try {
    jsdom = require('jsdom');
    jsdomVersion = require('jsdom/package.json').version;
}
catch {
    if (!process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES) throw new Error('Install development dependencies with npm ci --ignore-scripts.');
    jsdom = require(resolve(process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES, 'jsdom'));
    jsdomVersion = require(resolve(process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES, 'jsdom/package.json')).version;
}
const { JSDOM, VirtualConsole } = jsdom;
const args = process.argv.slice(2);
const ref = args.includes('--ref') ? args[args.indexOf('--ref') + 1] : '';
const output = args.includes('--output') ? args[args.indexOf('--output') + 1] : '';
const relativeSource = 'userscript/Google_AI_Canvas_Exporter.user.js';
const source = ref
    ? execFileSync('git', ['show', `${ref}:${relativeSource}`], { cwd: root, encoding: 'utf8', maxBuffer: 2 ** 20 })
    : readFileSync(resolve(root, relativeSource), 'utf8');
const sourceSHA256 = createHash('sha256').update(source).digest('hex');
const version = source.match(/const VERSION = ['"]([^'"]+)['"]/)?.[1] || source.match(/@version\s+(\S+)/)?.[1] || null;
const turn = (id, prompt = `${id} prompt`) => `<article class="CKgc1d"${id ? ` data-ved="${id}"` : ''}><div class="ilZyRc R7mRQb"><div role="heading">You said: ${prompt}</div></div><div data-xid="VpUvz"><p>A complete substantive answer to ${prompt}.</p></div></article>`;
function fixture(content, url = 'https://www.google.com/search?udm=50&mtid=fixture') {
    const dom = new JSDOM(`<!doctype html><html><head></head><body><main jsname="coFSxe">${content}</main></body></html>`, {
        url, runScripts: 'outside-only', pretendToBeVisual: true, virtualConsole: new VirtualConsole()
    });
    const window = dom.window;
    window.__GCE_TEST_MODE__ = true;
    window.eval(source);
    const api = window.__GCE_TEST_API__;
    api.resetRouteState(api.deriveRouteKey());
    return { dom, window, document: window.document, api };
}
async function dispose(ctx) {
    ctx.window.history.replaceState({}, '', '/search?q=audit-cleanup');
    ctx.api.reconcileRoute();
    await new Promise(resolve => setTimeout(resolve, 10));
    ctx.dom.window.close();
}
const state = ctx => ({
    route: ctx.api.deriveRouteKey(),
    prompts: ctx.api.getCachedTurns().map(item => item.prompt),
    fab: !!ctx.document.querySelector('.gce-fab'),
    recovery: !!ctx.document.querySelector('#gce-recovery'),
    badge: ctx.document.querySelector('.gce-fab-badge')?.textContent || ''
});

async function routeContinuity() {
    const ctx = fixture(turn('first', 'First question'),
        'https://www.google.com/search?udm=50&q=first&mtid=same-thread&mstk=state-one');
    try {
        ctx.api.captureMountedTurns();
        ctx.api.reconcileTargetState();
        const before = state(ctx);
        ctx.window.history.replaceState({}, '', '/search?udm=50&q=first&mtid=same-thread&mstk=state-two');
        ctx.api.reconcileRoute();
        ctx.api.captureMountedTurns();
        ctx.api.reconcileTargetState();
        const afterTokenChange = state(ctx);
        ctx.document.querySelector('main').insertAdjacentHTML('beforeend', turn('follow-up', 'Follow up question'));
        ctx.api.captureMountedTurns();
        ctx.api.reconcileTargetState();
        const afterFollowUp = state(ctx);
        const hydration = await ctx.api.hydrateConversation();
        return { before, afterTokenChange, afterFollowUp, hydration, afterHydration: state(ctx) };
    } finally { await dispose(ctx); }
}

async function descendantViewport() {
    const ctx = fixture(`<div id="viewport" style="overflow-y:auto">${turn('last')}</div>`);
    const viewport = ctx.document.getElementById('viewport');
    let top = 1600;
    let writes = 0;
    Object.defineProperties(viewport, {
        clientHeight: { get: () => 400 },
        scrollHeight: { get: () => 2000 },
        scrollTop: { get: () => top, set: value => {
            writes++;
            top = value;
            if (value === 0) viewport.innerHTML = turn('first') + turn('last');
        } }
    });
    try {
        ctx.api.captureMountedTurns();
        ctx.api.reconcileTargetState();
        const hydration = await ctx.api.hydrateConversation();
        return { geometry: { clientHeight: 400, scrollHeight: 2000, initialTop: 1600 },
            hydration, viewportScrollWrites: writes, restoredTop: top,
            cachedPrompts: ctx.api.getCachedTurns().map(item => item.prompt) };
    } finally { await dispose(ctx); }
}

async function changingViewport() {
    const ctx = fixture(turn('first'));
    const host = ctx.document.querySelector('main');
    const outer = ctx.document.createElement('div');
    outer.style.overflowY = 'auto';
    host.replaceWith(outer);
    outer.appendChild(host);
    let outerTop = 300;
    Object.defineProperties(outer, {
        clientHeight: { value: 400 }, scrollHeight: { value: 1000 },
        scrollTop: { get: () => outerTop, set: value => { outerTop = value; } }
    });
    let innerTop = 1600;
    let innerWrites = 0;
    let migrated = false;
    try {
        const hydration = await ctx.api.hydrateConversation(() => {
            if (migrated) return;
            migrated = true;
            const replacement = ctx.document.createElement('main');
            replacement.setAttribute('jsname', 'coFSxe');
            replacement.innerHTML = `<div style="overflow-y:auto">${turn('last')}</div>`;
            ctx.document.querySelector('main').replaceWith(replacement);
            const inner = replacement.firstElementChild;
            Object.defineProperties(inner, {
                clientHeight: { value: 400 }, scrollHeight: { value: 2000 },
                scrollTop: { get: () => innerTop, set: value => {
                    innerTop = value;
                    innerWrites++;
                    inner.innerHTML = value < 800 ? turn('middle') : turn('last');
                } }
            });
        });
        return { hydration, innerViewportScrollWrites: innerWrites,
            restoredOuterTop: outerTop, restoredInnerTop: innerTop,
            cachedPrompts: ctx.api.getCachedTurns().map(item => item.prompt) };
    } finally { await dispose(ctx); }
}

async function changingHostWithinViewport() {
    const ctx = fixture(turn('last'));
    const host = ctx.document.querySelector('main');
    const outer = ctx.document.createElement('div');
    outer.style.overflowY = 'auto';
    host.replaceWith(outer);
    outer.appendChild(host);
    let top = 600;
    let writes = 0;
    let hostChanged = false;
    Object.defineProperties(outer, {
        clientHeight: { value: 400 }, scrollHeight: { value: 1000 },
        scrollTop: { get: () => top, set: value => {
            top = value;
            writes++;
            ctx.document.querySelector('main').innerHTML = value < 400
                ? turn('first') + (hostChanged ? turn('middle') : '') : turn('last');
        } }
    });
    try {
        const hydration = await ctx.api.hydrateConversation(() => {
            if (hostChanged || top < 600) return;
            hostChanged = true;
            const replacement = ctx.document.createElement('main');
            replacement.setAttribute('jsname', 'coFSxe');
            replacement.innerHTML = turn('last');
            ctx.document.querySelector('main').replaceWith(replacement);
        });
        return { hydration, hostChanged, viewportScrollWrites: writes,
            restoredTop: top, cachedPrompts: ctx.api.getCachedTurns().map(item => item.prompt) };
    } finally { await dispose(ctx); }
}

async function anonymousDuplicates() {
    const content = turn('', 'Repeated anonymous prompt') + turn('', 'Repeated anonymous prompt');
    const results = [];
    for (const method of ['captureMountedTurns', 'hydrateConversation']) {
        const ctx = fixture(content);
        try {
            const result = await ctx.api[method]();
            results.push({ method, result, cachedTurns: ctx.api.getCachedTurns().length });
        } finally { await dispose(ctx); }
    }
    return results;
}

async function reviewOperationCounts() {
    const results = [];
    for (const count of [10, 50]) {
        const content = `<div><section>${Array.from({ length: count }, (_, i) => turn(`turn-${i}`, `Prompt ${i}`)).join('')}</section></div>`;
        const ctx = fixture(content);
        try {
            ctx.api.captureMountedTurns();
            ctx.api.reconcileTargetState();
            let styleReads = 0;
            let cloneCalls = 0;
            const getComputedStyle = ctx.window.getComputedStyle.bind(ctx.window);
            const cloneNode = ctx.window.Node.prototype.cloneNode;
            ctx.window.getComputedStyle = (...values) => { styleReads++; return getComputedStyle(...values); };
            ctx.window.Node.prototype.cloneNode = function (...values) {
                cloneCalls++;
                return cloneNode.apply(this, values);
            };
            for (const panelOpen of [false, true]) {
                if (panelOpen) ctx.document.body.insertAdjacentHTML('beforeend',
                    '<div id="gce-overlay"><div class="gce-pf-left"></div></div>');
                styleReads = 0;
                cloneCalls = 0;
                for (let i = 0; i < 5; i++) ctx.api.reconcileTargetState();
                results.push({ mountedTurns: count, panelOpen, reconciliationCalls: 5,
                    getComputedStyleCalls: styleReads, cloneNodeCalls: cloneCalls });
            }
        } finally { await dispose(ctx); }
    }
    return results;
}

const report = {
    verificationType: 'synthetic JSDOM behavioral and operation-count audit',
    liveGoogleVerified: false,
    browserVerified: false,
    userscriptManagerVerified: false,
    note: 'Operation counts are deterministic fixture observations; no browser speed or latency claim is made.',
    generatedAtUTC: new Date().toISOString(),
    source: { ref: ref || 'current worktree', version, sha256: sourceSHA256 },
    runtime: { node: process.version, jsdom: jsdomVersion },
    stateTokenContinuity: await routeContinuity(),
    descendantViewport: await descendantViewport(),
    changingViewport: await changingViewport(),
    changingHostWithinViewport: await changingHostWithinViewport(),
    anonymousDuplicates: await anonymousDuplicates(),
    reviewOperationCounts: await reviewOperationCounts()
};
const json = `${JSON.stringify(report, null, 2)}\n`;
if (output) writeFileSync(resolve(output), json);
process.stdout.write(json);
