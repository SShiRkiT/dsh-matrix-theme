// SPDX-License-Identifier: MIT
// Dependency-free observer scheduling counters; deterministic DOM, not browser FPS.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { createHarness } from './turn-dom-fixture.mjs';

const source = readFileSync(new URL('../src/modules/brand-dock.js', import.meta.url), 'utf8');
let passed = 0;
function check(name, run) { run(); passed++; console.log('PASS: observer hygiene: ' + name); }
function fixture() {
  const h = createHarness();
  const stats = { raf: 0, ensure: 0, rect: 0, callbacks: 0, records: 0 };
  // Extend only this harness instance's element class. Other fixtures retain
  // their shallow-clone assertion; a brand visual legitimately clones deeply.
  const prototype = Object.getPrototypeOf(h.doc.createElement('div'));
  Object.defineProperty(prototype, 'dataset', { get() {
    const element = this;
    return new Proxy({}, { set(_target, key, value) {
      element.setAttribute('data-' + String(key).replace(/[A-Z]/g, letter => '-' + letter.toLowerCase()), value);
      return true;
    } });
  } });
  const originalClone = prototype.cloneNode;
  prototype.cloneNode = function(deep = false) {
    const copy = originalClone.call(this, false);
    if (deep) for (const child of this.childNodes) copy.appendChild(child.cloneNode(true));
    return copy;
  };
  const originalRect = prototype.getBoundingClientRect;
  prototype.getBoundingClientRect = function() { stats.rect++; return originalRect.call(this); };
  const query = h.doc.querySelector.bind(h.doc);
  h.doc.querySelector = selector => {
    if (selector === '[class$="_sidebarCol"]') stats.ensure++;
    return query(selector);
  };
  const conversation = h.element('main', { 'data-conversation-scroll': '' }, h.doc.documentElement);
  const flow = h.element('div', { 'data-chat-flow': '' }, conversation);
  const external = h.element('section', {}, h.doc.documentElement);
  const sidebar = makeSidebar(h);
  const loaded = { exports: {} };
  const BaseObserver = h.env.MutationObserver;
  const MutationObserver = class extends BaseObserver {
    constructor(callback) { super(entries => { stats.callbacks++; stats.records += entries.length; callback(entries); }); }
  };
  runInNewContext(source, {
    module: loaded, document: h.doc, MutationObserver,
    requestAnimationFrame(callback) { stats.raf++; return h.env.requestAnimationFrame(callback); },
    cancelAnimationFrame: h.env.cancelAnimationFrame,
  }, { filename: 'src/modules/brand-dock.js' });
  const dispose = loaded.exports.mountBrandDock();
  h.advance(3);
  assert.equal(h.pending.size, 0, 'initial dock construction reaches an idle fixed point');
  const dock = () => h.doc.querySelector('[data-dsh-brand-dock]');
  assert(dock());
  function reset() { for (const key of Object.keys(stats)) stats[key] = 0; }
  function clean() {
    dispose(); dispose(); h.flush();
    assert.equal(h.pending.size, 0); assert.equal(h.timers.size, 0);
    assert(h.observers.every(observer => !observer.active));
    assert.equal(dock(), null);
  }
  reset();
  return { ...h, stats, reset, clean, dispose, dock, sidebar, conversation, flow, external };
}
function makeSidebar(h) {
  const sidebar = h.element('aside', { class: 'fixture_sidebarCol' }, h.doc.documentElement);
  const brand = h.element('button', { class: 'fixture_brand' }, sidebar);
  const identity = h.element('span', { class: 'fixture_brandIdentity' }, brand);
  h.text(identity, 'Matrix');
  const row = h.element('div', { class: 'fixture_triggerRow' }, sidebar);
  const launcher = h.element('button', { 'aria-haspopup': 'menu' }, row);
  let clicks = 0;
  launcher.onclick = () => { clicks++; };
  return { root: sidebar, brand, identity, launcher, get clicks() { return clicks; } };
}
function assertIdle(h) {
  assert.equal(h.stats.raf, 0, 'ignored changes cannot even request an ensure frame');
  assert.equal(h.stats.ensure, 0, 'ensure cannot query the sidebar for streaming content');
  assert.equal(h.stats.rect, 0);
  assert.equal(h.pending.size, 0);
}
check('60 native conversation text/child-list/scroll frames request zero brand maintenance', () => {
  const h = fixture();
  const paragraph = h.element('p', { 'data-streaming': 'true' }, h.flow), text = h.text(paragraph, '');
  h.flush(); h.reset();
  for (let frame = 0; frame < 60; frame++) {
    text.data += 'native token';
    const fresh = h.element('span', {}, paragraph); fresh.remove();
    h.conversation.dispatch('scroll'); h.flush(); assertIdle(h); h.advance();
  }
  assert.equal(h.stats.callbacks, 60); assert.equal(h.stats.records, 120);
  console.log('COUNT: brand native conversation: cycles=60 scroll=60 observedChildList=120 RAF=0 ensure=0 rect=0');
  h.clean();
});
check('native running and completed reasoning DOM remains outside brand maintenance', () => {
  for (const state of ['running', 'ok']) {
    const h = fixture();
    const root = h.element('div', { 'data-variant': 'think', 'data-state': state, 'data-mx-think-native-root': '1' }, h.flow);
    const body = h.element('div', { 'data-mx-think-native': '1' }, root), text = h.text(body, '');
    h.flush(); h.reset();
    for (let frame = 0; frame < 60; frame++) {
      text.data += '思考'; const paragraph = h.element('p', {}, body); paragraph.remove();
      h.flush(); assertIdle(h); h.advance();
    }
    assert.equal(h.stats.callbacks, 60); assert.equal(h.stats.records, 120);
    console.log('COUNT: brand native reasoning ' + state + ': cycles=60 RAF=0 ensure=0 rect=0');
    h.clean();
  }
});
check('60 ordinary external native DOM edits coalesce one brand check without geometry reads', () => {
  const h = fixture();
  for (let change = 0; change < 60; change++) {
    const node = h.element('span', {}, h.external); node.remove();
  }
  h.flush(); assert.equal(h.stats.callbacks, 1); assert.equal(h.stats.records, 120);
  assert.equal(h.stats.raf, 1); assert.equal(h.pending.size, 1); assert.equal(h.stats.ensure, 0);
  h.advance(); assert.equal(h.stats.ensure, 1); assert.equal(h.stats.rect, 0); assert.equal(h.pending.size, 0);
  console.log('COUNT: brand external native DOM: edits=60 merged RAF=1 ensure=1 rect=0');
  h.clean();
});
check('genuine dock removal repairs on the next frame, including inside an ignored conversation', () => {
  for (const moved of [false, true]) {
    const h = fixture(), original = h.dock();
    if (moved) h.conversation.appendChild(original);
    original.remove(); h.flush();
    assert.equal(h.stats.raf, 1); assert.equal(h.pending.size, 1);
    h.advance(); const next = h.dock(); assert(next); assert.notEqual(next, original);
    assert.equal(next.parentElement, h.sidebar.root);
    h.advance(2); assert.equal(h.pending.size, 0);
    next.dispatch('click', { preventDefault() {}, stopPropagation() {} });
    assert.equal(h.sidebar.clicks, 1); h.clean();
  }
});
check('real sidebar replacement restores the dock despite concurrent native conversation changes', () => {
  const h = fixture(), original = h.dock();
  h.sidebar.root.remove(); const next = makeSidebar(h);
  const message = h.element('p', {}, h.flow); h.text(message, 'native React content');
  h.flush(); assert.equal(h.pending.size, 1); h.advance();
  assert.notEqual(h.dock(), original); assert.equal(h.dock().parentElement, next.root);
  assert.equal(h.dock().querySelector('[data-dsh-brand-visual]').textContent, 'Matrix');
  h.advance(2); assert.equal(h.pending.size, 0); h.clean();
});
check('disposed observers and saved frame callbacks cannot resurrect brand maintenance', () => {
  const h = fixture(), callback = h.observers.find(observer => observer.active).callback;
  const original = h.dock(); original.remove(); h.flush(); const saved = [...h.pending.values()][0];
  h.clean(); const frames = h.stats.raf, ensures = h.stats.ensure;
  callback([{ type: 'childList', target: h.doc.documentElement, addedNodes: [], removedNodes: [h.sidebar.root] }]);
  assert.doesNotThrow(() => saved()); assert.equal(h.stats.raf, frames); assert.equal(h.stats.ensure, ensures);
  assert.equal(h.pending.size, 0); assert.equal(h.dock(), null);
});
console.log('OK: ' + passed + ' observer-hygiene checks passed (deterministic scheduling counters, not browser FPS).');
