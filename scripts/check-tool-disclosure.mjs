// SPDX-License-Identifier: MIT
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';
import { createHarness, snapshotTree, loadModule } from './turn-dom-fixture.mjs';

const { mountToolDisclosure } = await loadModule('tool-disclosure');
const USER = 'data-mx-tool-user-toggled';
const failures = [], mounted = new Set(); let passed = 0;
function setup(config = {}, prepare = () => null) {
  const h = createHarness({ toolAlwaysExpanded: true, thinkEnabled: false, ...config }), flow = h.flow();
  const initial = prepare(h, flow), resource = mountToolDisclosure(h.store, h.env);
  const state = { h, flow, initial, resource, dispose() { resource.dispose(); h.flush(); } }; mounted.add(state); return state;
}
function clean(state) {
  state.dispose(); mounted.delete(state);
  assert.equal(state.h.listeners.size, 0); assert.equal(state.h.eventListenerCount, 0);
  assert.equal(state.h.observers.filter(observer => observer.active).length, 0);
  assert.equal(state.h.pending.size, 0); assert.equal(state.h.timers.size, 0);
}
function check(name, fn) {
  try { fn(); passed++; console.log('ok ' + passed + ' - ' + name); }
  catch (error) { failures.push({ name, message: error.message }); console.error('not ok - ' + name + '\n' + error.stack); }
  finally { for (const state of [...mounted]) { state.dispose(); mounted.delete(state); } }
}
check('disabled tool setting is inert and independent of reasoning settings', () => {
  const state = setup({ toolAlwaysExpanded: false, thinkEnabled: true }, (h, flow) => h.disclosure(flow, 1));
  const { h, initial: tool } = state; assert.equal(tool.clicks, 0); assert.equal(h.observers.length, 0); assert.equal(h.eventListenerCount, 0);
  h.update({ thinkEnabled: false }); h.flush(); assert.equal(tool.clicks, 0);
  h.update({ toolAlwaysExpanded: true }); h.flush(); assert.equal(tool.clicks, 1); clean(state);
});
for (const phase of ['running', 'ok', 'error', '']) check('visible expandable ' + (phase || 'unset') + ' tool opens once with think disabled', () => {
  const state = setup({}, (h, flow) => h.disclosure(flow, 1, { state: phase })); const { h, initial: tool } = state; h.flush();
  assert.equal(tool.clicks, 1); assert.equal(tool.row.getAttribute('aria-expanded'), 'true'); assert.equal(tool.root.getAttribute(USER), null);
  h.update({ thinkEnabled: true }); h.update({ thinkEnabled: false }); h.flush(); assert.equal(tool.clicks, 1); clean(state);
});
for (const phase of ['running', 'ok']) check('preparing -> ' + phase + ' waits before native click', () => {
  const state = setup({}, (h, flow) => h.disclosure(flow, 1, { state: 'preparing' })); const { h, initial: tool } = state;
  h.flush(); assert.equal(tool.clicks, 0); tool.state(phase); h.flush(); assert.equal(tool.clicks, 1); clean(state);
});
check('non-expandable row waits for data-expandable metadata', () => {
  const state = setup({}, (h, flow) => h.disclosure(flow, 1, { expandable: false })); const { h, initial: tool } = state;
  assert.equal(tool.clicks, 0); tool.expandable(); h.flush(); assert.equal(tool.clicks, 1); clean(state);
});
for (const evidence of ['aria', 'wrapper', 'root', 'body']) check('existing ' + evidence + ' expanded evidence prevents a duplicate click', () => {
  const state = setup({}, (h, flow) => { const tool = h.disclosure(flow, 1, { mountBody: evidence === 'body' }); if (evidence === 'aria') tool.row.setAttribute('aria-expanded', 'true'); else (evidence === 'root' ? tool.root : evidence === 'body' ? tool.body : tool.wrapper).setAttribute('data-open', ''); return tool; });
  state.h.flush(); assert.equal(state.initial.clicks, 0); clean(state);
});
for (const mode of ['hidden-root', 'hidden-row', 'aria-parent', 'css-display', 'css-visibility']) check(mode + ' never opens until visible metadata changes', () => {
  const state = setup({}, (h, flow) => {
    const parent = h.element('div', {}, flow), tool = h.disclosure(parent, 1);
    if (mode === 'hidden-root') tool.root.setAttribute('hidden', 'until-found');
    if (mode === 'hidden-row') tool.row.setAttribute('hidden', '');
    if (mode === 'aria-parent') parent.setAttribute('aria-hidden', 'true');
    if (mode === 'css-display') tool.root.style.setProperty('display', 'none', 'important');
    if (mode === 'css-visibility') tool.row.computed = { visibility: 'hidden' };
    return { tool, parent };
  }); const { h, initial: { tool, parent } } = state; h.flush(); assert.equal(tool.clicks, 0); assert.equal(h.eventListenerCount, 0);
  tool.root.removeAttribute('hidden'); tool.row.removeAttribute('hidden'); parent.removeAttribute('aria-hidden'); tool.root.style.removeProperty('display'); tool.row.computed = {}; tool.row.className = 'now-visible';
  h.flush(); assert.equal(tool.clicks, 1); clean(state);
});
check('think and composer subtrees receive no listeners, clicks or attribute writes', () => {
  const state = setup({}, (h, flow) => { const seat = h.element('div', { 'data-composer-seat': 'approval' }, flow); return [h.disclosure(seat, 1), h.disclosure(flow, 1, { think: true })]; });
  const snapshots = state.initial.map(tool => snapshotTree(tool.root)); state.h.mutationLog.length = 0; state.h.flush(); state.resource.refresh();
  state.initial.forEach((tool, i) => { assert.equal(tool.clicks, 0); assert.deepEqual(snapshotTree(tool.root), snapshots[i]); });
  assert.equal(state.h.eventListenerCount, 0); assert.equal(state.h.mutationLog.length, 0); clean(state);
});
check('removing composer protection or think variant discovers eligible tools incrementally', () => {
  const state = setup({}, (h, flow) => { const seat = h.element('div', { 'data-composer-seat': 'question' }, flow); const think = h.disclosure(flow, 1, { think: true }); think.root.setAttribute('data-tool', 'native-tool'); think.expandable(); return { seat, protected: h.disclosure(seat, 1), think }; });
  const { h, initial } = state; initial.seat.removeAttribute('data-composer-seat'); initial.think.root.removeAttribute('data-variant'); h.flush();
  assert.equal(initial.protected.clicks, 1); assert.equal(initial.think.clicks, 1); clean(state);
});
for (const oldFlag of [null, 'custom', '1']) check('manual capture persists and precisely restores original marker ' + oldFlag, () => {
  const state = setup({}, (h, flow) => { const tool = h.disclosure(flow, 1); if (oldFlag !== null) tool.root.setAttribute(USER, oldFlag); return tool; });
  const { h, initial: tool } = state; h.flush(); const before = tool.clicks; tool.row.click(); h.flush(); assert.equal(tool.root.getAttribute(USER), '1');
  tool.state('ok'); tool.append('native bytes'); h.flush(); assert.equal(tool.clicks, before + 1);
  h.update({ toolAlwaysExpanded: false }); h.flush(); assert.equal(tool.root.getAttribute(USER), oldFlag); assert.equal(h.eventListenerCount, 0);
  h.update({ toolAlwaysExpanded: true }); h.flush(); assert.equal(tool.clicks, before + 1, 'manual choice survives a settings round trip');
  clean(state); assert.equal(tool.root.getAttribute(USER), oldFlag);
});
check('manual capture before React async commit prevents any future strong reopening', () => {
  const state = setup({}, (h, flow) => h.disclosure(flow, 1, { asyncClick: true })); const { h, initial: tool } = state;
  assert.equal(tool.clicks, 1); assert.equal(tool.root.getAttribute(USER), null); h.flush(); assert.equal(tool.row.getAttribute('aria-expanded'), 'true');
  tool.row.click(); h.flush(); assert.equal(tool.row.getAttribute('aria-expanded'), 'false'); tool.state('ok'); h.flush(); assert.equal(tool.clicks, 2); clean(state);
});
check('refused programmatic clicks are deduplicated per row and state', () => {
  let clicks = 0; const state = setup({}, (h, flow) => { const tool = h.disclosure(flow, 1); tool.row.click = () => { clicks++; tool.root.className = 'native-refused'; }; return tool; });
  state.h.flush(); for (let i = 0; i < 20; i++) state.resource.refresh(); assert.equal(clicks, 1);
  state.initial.state('ok'); state.h.flush(); assert.equal(clicks, 2); clean(state);
});
check('a throwing native click does not leak the feature or block other cached tools', () => {
  const state = setup({}, (h, flow) => { const first = h.disclosure(flow, 1), second = h.disclosure(flow, 1); first.row.click = () => { throw new Error('native row disappeared'); }; return { first, second }; });
  state.h.flush(); assert.equal(state.initial.second.clicks, 1); clean(state);
});
check('late row appearance and row replacement use current native row identities', () => {
  const state = setup({}, (h, flow) => { const tool = h.disclosure(flow, 1); tool.row.remove(); return tool; }); const { h, initial: tool } = state;
  assert.equal(tool.clicks, 0); tool.header.appendChild(tool.row); h.flush(); assert.equal(tool.clicks, 1);
  tool.row.remove(); tool.wrapper.removeAttribute('data-open'); const row = h.element('div', { 'data-disclosure-row': '', 'data-expandable': '', 'aria-expanded': 'false' }, tool.header); let clicks = 0;
  row.onclick = () => { clicks++; row.setAttribute('aria-expanded', 'true'); }; h.flush(); assert.equal(clicks, 1); clean(state);
});
check('detached and composer-migrated borrowed markers and listeners are withdrawn exactly', () => {
  const state = setup({}, (h, flow) => { const tool = h.disclosure(flow, 1); tool.root.setAttribute(USER, 'before'); return tool; }); const { h, flow, initial: tool } = state;
  h.flush(); tool.row.click(); h.flush(); assert.equal(tool.root.getAttribute(USER), '1');
  const seat = h.element('div', { 'data-composer-seat': 'approval' }, h.doc.documentElement); seat.appendChild(tool.item); h.flush(); assert.equal(tool.root.getAttribute(USER), 'before'); assert.equal(h.eventListenerCount, 0);
  flow.appendChild(tool.item); h.flush(); assert.equal(tool.clicks, 2); tool.item.remove(); h.flush(); assert.equal(h.eventListenerCount, 0); clean(state);
});
check('disabled and disposed observer generations cannot act through late callbacks', () => {
  const state = setup({}, (h, flow) => h.disclosure(flow, 1)); const { h, initial: tool } = state; h.flush(); const old = h.observers.find(observer => observer.active);
  h.update({ toolAlwaysExpanded: false }); tool.row.setAttribute('aria-expanded', 'false'); tool.wrapper.removeAttribute('data-open');
  old.callback([{ type: 'attributes', target: tool.root, attributeName: 'data-state' }]); assert.equal(tool.clicks, 1);
  h.update({ toolAlwaysExpanded: true }); h.flush(); assert.equal(tool.clicks, 2); old.callback([{ type: 'attributes', target: tool.root, attributeName: 'data-state' }]); assert.equal(tool.clicks, 2);
  const current = h.observers.findLast(observer => observer.active); clean(state); current.callback([{ type: 'attributes', target: tool.root, attributeName: 'data-state' }]); assert.equal(tool.clicks, 2);
});
check('one structural observer has a precise filter, no text observer, timers or animation jobs', () => {
  const state = setup({}, (h, flow) => h.disclosure(flow, 1)); state.h.flush(); const active = state.h.observers.filter(observer => observer.active); assert.equal(active.length, 1);
  assert.equal(active[0].options.characterData, undefined); assert.equal(active[0].options.childList, true); assert(Array.isArray(active[0].options.attributeFilter));
  assert(!active[0].options.attributeFilter.includes(USER)); assert.equal(state.h.pending.size, 0); assert.equal(state.h.timers.size, 0); clean(state);
});
check('ordinary Markdown and tool text updates perform zero document or cached-tool queries', () => {
  const state = setup({}, (h, flow) => Array.from({ length: 30 }, (_, i) => h.disclosure(flow, i))); const { h, initial: tools, flow } = state; h.flush();
  const response = h.response(flow, 40, { real: true }); h.flush(); let documentQueries = 0, toolQueries = 0;
  const docQuery = h.doc.querySelectorAll; h.doc.querySelectorAll = function(...args) { documentQueries++; return docQuery.apply(this, args); };
  for (const tool of tools) { const query = tool.root.querySelectorAll; tool.root.querySelectorAll = function(...args) { toolQueries++; return query.apply(this, args); }; }
  for (let i = 0; i < 60; i++) { response.append('x'); tools[i % tools.length].append('y'); const span = h.element('span', { class: 'markdown-token' }, response.body); h.text(span, 'z'); tools[0].markdown.className = 'tool-token-' + i; h.flush(); }
  h.update({ thinkEnabled: true }); h.update({ thinkEnabled: false }); h.flush(); assert.equal(documentQueries, 0); assert.equal(toolQueries, 0);
  console.log('observer hygiene: text commits=60 document queries=0 cached-tool queries=0');
  const later = h.disclosure(flow, 50); h.flush(); assert.equal(later.clicks, 1); assert.equal(documentQueries, 0); clean(state);
});
check('new tool subtrees are indexed incrementally and unrelated cached tools are not rescanned', () => {
  const state = setup({}, (h, flow) => h.disclosure(flow, 1)); const { h, flow } = state; h.flush(); let documentQueries = 0;
  const original = h.doc.querySelectorAll; h.doc.querySelectorAll = function(...args) { documentQueries++; return original.apply(this, args); };
  const wrap = h.element('div', {}, flow), tool = h.disclosure(wrap, 2); h.flush(); assert.equal(tool.clicks, 1); assert.equal(documentQueries, 0); clean(state);
});


check('row identity metadata is not confused with ordinary tool text markup', () => {
  const state = setup({}, (h, flow) => { const tool = h.disclosure(flow, 1); tool.row.removeAttribute('data-disclosure-row'); return tool; }); const { h, initial: tool } = state;
  assert.equal(tool.clicks, 0); assert.equal(h.eventListenerCount, 0); tool.row.setAttribute('data-disclosure-row', ''); h.flush(); assert.equal(tool.clicks, 1);
  tool.row.removeAttribute('data-disclosure-row'); tool.row.setAttribute('aria-expanded', 'false'); tool.wrapper.removeAttribute('data-open'); h.flush(); assert.equal(tool.clicks, 1); assert.equal(h.eventListenerCount, 0); clean(state);
});

const indexSource = await readFile(new URL('../src/index.js', import.meta.url), 'utf8');
function indexFixture(throwTools = false) {
  const h = createHarness(), calls = [], warnings = [], store = { getSnapshot: () => ({ sidebarCollapse: 'native', startupSidebar: 'native' }), subscribe: () => () => {}, dispose() {} };
  const module = { exports: {} }, feature = name => (...args) => { calls.push({ name, args }); return { dispose() { calls.push({ name: name + ':dispose' }); } }; };
  const dependencies = {
    './tokens': { TOKENS: {}, both() {} }, './styles/matrix.css': '', './styles/features.css': '',
    './store': { DEFAULTS: {}, normalizeSettings() {}, createMatrixStore: () => store }, './locales': { NAMESPACE: 'matrix', DICTIONARY: {} },
    './modules/brand-dock': { mountBrandDock: feature('brand') }, './modules/rail-history': { registerRailHistory: feature('rail') },
    './modules/smooth-cursor': { mountSmoothCursor: feature('cursor') }, './modules/think-preview': { mountThinkPreview: feature('think') },
    './modules/tool-disclosure': { mountToolDisclosure: throwTools ? () => { throw new Error('tools unavailable'); } : feature('tools') },
    './modules/smooth-scroll': { mountSmoothScroll: feature('scroll') }, './modules/turn-recycle': { mountTurnRecycle: feature('recycle') },
    './modules/config-panel': { registerConfigPanel: feature('config') },
  };
  const create = h.doc.createElement; h.doc.createElement = tag => { const node = create(tag); node.dataset = {}; return node; };
  h.doc.head = { append(node) { h.doc.documentElement.appendChild(node); } };
  runInNewContext(indexSource, { module, exports: module.exports, document: h.doc, console: { warn: (...args) => warnings.push(args) }, require(id) { assert(Object.hasOwn(dependencies, id), 'unexpected index dependency: ' + id); return dependencies[id]; } });
  let dispose; const ctx = { effect(fn) { dispose = fn(); }, on() { return () => {}; },
    theme: { overrideTokens() { return () => {}; }, getTheme: () => ({ preference: 'dark', active: { colorScheme: 'dark' } }) }, locale: { register() { return () => {}; } } };
  return { h, calls, store, module, warnings, apply() { module.exports.apply(ctx); }, dispose() { dispose(); } };
}
check('index mounts independent tool disclosure and think without coordination or removed internals', () => {
  assert(!/streamPrimitives|turnStreaming|coordination|stream-pacer|turn-streamer/.test(indexSource)); const fixture = indexFixture(); fixture.apply();
  for (const name of ['tools', 'think']) { const call = fixture.calls.find(call => call.name === name); assert(call); assert.equal(call.args.length, 1); assert.equal(call.args[0], fixture.store); }
  assert.equal(typeof fixture.module.exports.INTERNALS.mountToolDisclosure, 'function'); assert(!Object.keys(fixture.module.exports.INTERNALS).some(key => /Pacer|Mirror|TurnStreamer/.test(key)));
  fixture.dispose(); assert(fixture.calls.some(call => call.name === 'tools:dispose')); assert(fixture.calls.some(call => call.name === 'think:dispose')); assert.equal(fixture.h.doc.documentElement.getAttribute('data-dsh-matrix'), null);
});
check('index safe tool failure cannot prevent native reasoning or scrolling mounts', () => {
  const fixture = indexFixture(true); fixture.apply(); assert.equal(fixture.warnings.length, 1); assert(fixture.calls.some(call => call.name === 'think')); assert(fixture.calls.some(call => call.name === 'scroll')); fixture.dispose();
});
console.log('Tool disclosure checks: ' + passed + ' passed, ' + failures.length + ' failed.');
export const results = { passed, failures };
if (failures.length) process.exitCode = 1;
