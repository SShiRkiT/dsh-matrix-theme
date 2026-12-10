// SPDX-License-Identifier: MIT
// Real DSH logical-turn recycling: deterministic DOM/geometry, not browser FPS.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInThisContext } from 'node:vm';
import { createHarness } from './turn-dom-fixture.mjs';
const module = { exports: {} };
runInThisContext('(function(module){' + readFileSync(new URL('../src/modules/turn-recycle.js', import.meta.url), 'utf8') + '\n})', { filename: 'src/modules/turn-recycle.js' })(module);
const { mountTurnRecycle } = module.exports;
const borrowed = ['content-visibility', 'contain-intrinsic-size', '--mx-turn-h'];
let checks = 0;
function check(name, run) { run(); checks++; console.log('PASS: real turn recycle: ' + name); }
function setup(settings = {}) {
  const h = createHarness({ turnRecycleKeepTurns: 1, ...settings });
  const stats = { raf: 0, roots: 0, parts: 0, queries: 0, evaluations: 0 }, operations = [], watches = [], parts = [], geometry = new Map();
  const prototype = Object.getPrototypeOf(h.doc.documentElement);
  const queryAll = prototype.querySelectorAll;
  prototype.querySelectorAll = function(selector) { stats.queries++; return queryAll.call(this, selector); };
  const docQueryAll = h.doc.querySelectorAll.bind(h.doc);
  h.doc.querySelectorAll = selector => {
    stats.queries++; if (selector === '[data-conversation-scroll]') stats.evaluations++;
    return docQueryAll(selector);
  };
  const snapshots = new Map(), delivered = { style: 0, class: 0, collapsing: 0 };
  const BaseMutation = h.env.MutationObserver;
  h.env.MutationObserver = class extends BaseMutation {
    constructor(callback) { super(entries => {
      for (const entry of entries) if (entry.type === 'attributes') {
        if (entry.attributeName === 'style') delivered.style++;
        if (entry.attributeName === 'class') delivered.class++;
        if (entry.attributeName === 'data-mx-think-collapsing') delivered.collapsing++;
      }
      callback(entries);
    }); }
  };
  const request = h.env.requestAnimationFrame;
  h.env.requestAnimationFrame = callback => { stats.raf++; return request(callback); };
  const eventSets = [];
  for (const target of [h.doc, h.env.window]) {
    const listeners = new Map(); eventSets.push(listeners);
    target.addEventListener = (type, callback) => {
      if (!listeners.has(type)) listeners.set(type, new Set()); listeners.get(type).add(callback);
    };
    target.removeEventListener = (type, callback) => {
      listeners.get(type)?.delete(callback); if (!listeners.get(type)?.size) listeners.delete(type);
    };
    target.fire = type => { for (const callback of [...(listeners.get(type) ?? [])]) callback({ type, target }); };
  }
  h.doc.activeElement = null;
  h.doc.selection = { isCollapsed: true };
  h.doc.getSelection = () => h.doc.selection;
  function observer(kind) {
    return class {
      constructor(callback) { this.callback = callback; this.targets = new Set(); this.active = true; this.kind = kind; watches.push(this); }
      observe(node) { this.targets.add(node); }
      unobserve(node) { this.targets.delete(node); }
      disconnect() { this.targets.clear(); this.active = false; }
    };
  }
  h.env.ResizeObserver = observer('resize');
  h.env.IntersectionObserver = observer('intersection');
  function instrument(node, rect, root = false) {
    geometry.set(node, rect);
    node.getBoundingClientRect = () => {
      stats[root ? 'roots' : 'parts']++; operations.push(root ? 'read:root' : 'read:part');
      const height = node.getAttribute('data-mx-turn-skip') === '1'
        ? Number.parseFloat(node.style.getPropertyValue('--mx-turn-h')) : rect.height;
      return { top: rect.top, bottom: rect.top + height, width: rect.width, height };
    };
    for (const name of ['setProperty', 'removeProperty']) {
      const original = node.style[name].bind(node.style);
      node.style[name] = (...args) => { operations.push('write:style'); return original(...args); };
    }
    for (const name of ['setAttribute', 'removeAttribute']) {
      const original = node[name].bind(node);
      node[name] = (...args) => { operations.push('write:attribute'); return original(...args); };
    }
    return node;
  }
  function root() {
    const node = h.element('main', { 'data-conversation-scroll': '' }, h.doc.documentElement);
    return instrument(node, { top: 0, height: 600, width: 800 }, true);
  }
  const scroller = root();
  function flow(parent = scroller, alternate = false) {
    return alternate ? h.element('section', { 'data-chat-flow': '' }, parent) : h.flow(parent);
  }
  function part(parent, turn, kind = 'assistant-step') {
    const node = h.item(parent, turn, kind, { 'data-chat-group-part': kind });
    parts.push(node);
    instrument(node, { top: -6000 - parts.length * 180, height: 120 + parts.length * 11, width: 800 });
    h.text(node, 'native part ' + turn + '/' + kind);
    return node;
  }
  function round(parent, turn, count = 3) {
    return Array.from({ length: count }, (_, index) => part(parent, turn, ['user-message', 'assistant-step', 'step-process'][index % 3]));
  }
  function snapshot(node) {
    return { styles: [...node.style.values].map(([key, value]) => [key, ...value]).sort(([a], [b]) => a.localeCompare(b)),
      marker: node.getAttribute('data-mx-turn-skip') };
  }
  let engine;
  function mount() {
    for (const node of parts) snapshots.set(node, snapshot(node));
    operations.length = 0;
    engine = mountTurnRecycle(h.store, h.env); h.flush(); return engine;
  }
  function drain() {
    for (let index = 0; h.pending.size && index < 200; index++) h.advance();
    assert.equal(h.pending.size, 0, 'recycler must settle without a frame loop');
  }
  function batch() {
    operations.length = 0; h.advance();
    const firstWrite = operations.findIndex(value => value.startsWith('write:'));
    const lastRead = operations.reduce((last, value, index) => value.startsWith('read:') ? index : last, -1);
    if (firstWrite !== -1) assert(firstWrite > lastRead, 'all root/part measurements precede every style/marker commit');
  }
  function emit(kind, entries) { for (const watcher of watches) if (watcher.active && watcher.kind === kind) watcher.callback(entries); }
  function clean() {
    engine?.dispose(); engine?.dispose(); h.flush();
    for (const [node, before] of snapshots) assert.deepEqual(snapshot(node), before, 'every borrowed style and marker restores exactly');
    assert.equal(h.pending.size, 0); assert.equal(h.timers.size, 0); assert.equal(h.listeners.size, 0);
    assert(h.observers.every(observer => !observer.active)); assert(watches.every(observer => !observer.active));
    assert(eventSets.every(listeners => listeners.size === 0)); assert.equal(h.eventListenerCount, 0);
  }
  function reset() { for (const key of Object.keys(stats)) stats[key] = 0; for (const key of Object.keys(delivered)) delivered[key] = 0; operations.length = 0; }
  return { ...h, stats, delivered, operations, watches, parts, geometry, snapshots, scroller, root, flow, part, round, mount, drain, batch, emit, clean, reset };
}
function skipped(nodes, expected) { for (const node of nodes) assert.equal(node.getAttribute('data-mx-turn-skip') === '1', expected); }
function expectVisibleRound(nodes) { skipped(nodes, false); }

check('actual native flow-kind/chat-turn siblings recycle with individual measured placeholders', () => {
  const h = setup({ turnRecycleMinutes: 0 }), flow = h.flow();
  const rounds = [1, 2, 3, 4].map(turn => h.round(flow, turn));
  h.mount();
  rounds.slice(0, 3).forEach(nodes => skipped(nodes, true)); expectVisibleRound(rounds[3]);
  for (const node of rounds.slice(0, 3).flat()) {
    assert.equal(node.style.getPropertyValue('--mx-turn-h'), h.geometry.get(node).height + 'px');
    assert.equal(node.style.getPropertyValue('contain-intrinsic-size'), 'auto var(--mx-turn-h)');
    assert.equal(node.isConnected, true);
  }
  assert.equal(flow.children.filter(node => node.hasAttribute('data-chat-flow-kind')).length, 12);
  h.clean();
});
check('keep N counts logical turns, not message/tool parts, and settings restore entire retained turns synchronously', () => {
  const h = setup({ turnRecycleMinutes: 0, turnRecycleKeepTurns: 2 }), flow = h.flow();
  const rounds = [2, 4, 3, 5].map((count, index) => h.round(flow, index + 1, count));
  h.mount(); rounds.slice(0, 2).forEach(nodes => skipped(nodes, true)); rounds.slice(2).forEach(expectVisibleRound);
  h.update({ turnRecycleKeepTurns: 1 }); skipped(rounds[2], true); expectVisibleRound(rounds[3]);
  h.update({ turnRecycleKeepTurns: 4 }); rounds.forEach(expectVisibleRound);
  h.clean();
});
check('any active part protects its entire turn; inactive metadata or real resize makes the whole turn recyclable', () => {
  const cases = ['streaming', 'think-running', 'tool-running', 'tool-status', 'aria-busy'];
  for (const kind of cases) {
    const h = setup({ turnRecycleMinutes: 0 }), flow = h.flow(), older = h.round(flow, 1), tail = h.round(flow, 2);
    let active, clear;
    if (kind === 'streaming') {
      active = older[1]; active.setAttribute('data-streaming', 'true'); clear = () => active.setAttribute('data-streaming', 'false');
    } else if (kind === 'aria-busy') {
      active = h.element('div', { 'aria-busy': 'true' }, older[1]); clear = () => active.setAttribute('aria-busy', 'false');
    } else {
      const attr = kind === 'tool-status' ? 'data-status' : 'data-state';
      active = h.element('div', { [attr]: kind === 'tool-status' ? 'working' : 'running',
        ...(kind === 'think-running' ? { 'data-variant': 'think' } : { 'data-step-process': '' }) }, older[1]);
      clear = () => active.setAttribute(attr, 'ok');
    }
    h.mount(); expectVisibleRound(older); expectVisibleRound(tail);
    const before = h.stats.raf; clear(); h.flush();
    assert.equal(h.stats.raf, before + 1, 'native lifecycle attributes request one refresh');
    h.drain(); skipped(older, true); expectVisibleRound(tail); h.clean();
  }
});
check('equal numeric chat-turn keys in two flows do not merge activity or recent-turn protection', () => {
  const h = setup({ turnRecycleMinutes: 0 }), first = h.flow(), second = h.flow(h.scroller, true);
  const a1 = h.round(first, 1), a2 = h.round(first, 2), b1 = h.round(second, 1), b2 = h.round(second, 2);
  a1[1].setAttribute('data-state', 'running');
  h.mount(); expectVisibleRound(a1); expectVisibleRound(a2); skipped(b1, true); expectVisibleRound(b2);
  a1[1].setAttribute('data-state', 'ok'); h.flush(); h.drain(); skipped(a1, true); skipped(b1, true);
  expectVisibleRound(a2); expectVisibleRound(b2); h.clean();
});
check('separate scrollers keep separate turns and retain read-all-roots-before-write batching', () => {
  const h = setup({ turnRecycleMinutes: 0 }), other = h.root();
  const a = h.round(h.flow(), 1), aTail = h.round(h.scroller.querySelector('[data-slot="conversation.chat.flow"]'), 2);
  const f = h.flow(other), b = h.round(f, 1), bTail = h.round(f, 2);
  h.mount(); skipped(a, true); skipped(b, true); expectVisibleRound(aTail); expectVisibleRound(bTail);
  h.geometry.get(a[0]).height += 80; a[0].appendChild(h.doc.createTextNode('final correction'));
  h.flush(); h.batch(); h.batch(); h.drain(); skipped(a, true);
  assert.equal(a[0].style.getPropertyValue('--mx-turn-h'), h.geometry.get(a[0]).height + 'px'); h.clean();
});
check('focus, selection, hidden-until-found, near and zero-height protections apply to all sibling parts', () => {
  for (const kind of ['focus', 'selection', 'range', 'unknown-range', 'until-found', 'descendant-until-found', 'ancestor-until-found', 'near', 'zero-height']) {
    const h = setup({ turnRecycleMinutes: 0 }), flow = h.flow(), older = h.round(flow, 1); h.round(flow, 2);
    let release;
    if (kind === 'focus') {
      const input = h.element('textarea', {}, older[1]); h.doc.activeElement = input;
      release = () => { h.doc.activeElement = null; h.doc.fire('focusout'); };
    } else if (kind === 'selection' || kind.includes('range')) {
      const text = older[1].childNodes[0];
      h.doc.selection = kind === 'selection' ? { isCollapsed: false, anchorNode: text, focusNode: text, rangeCount: 0 }
        : { isCollapsed: false, rangeCount: 1, getRangeAt() { return { intersectsNode(node) {
          if (kind === 'unknown-range') throw new Error('unavailable geometry'); return node === older[1];
        } }; } };
      release = () => { h.doc.selection = { isCollapsed: true }; h.doc.fire('selectionchange'); };
    } else if (kind.includes('until-found')) {
      const target = kind === 'descendant-until-found' ? h.element('span', {}, older[1])
        : kind === 'ancestor-until-found' ? h.element('section', {}, flow) : older[1];
      if (kind === 'ancestor-until-found') {
        flow.insertBefore(target, older[0]);
        for (const node of older) target.appendChild(node);
      }
      target.setAttribute('hidden', 'until-found'); release = () => target.removeAttribute('hidden');
    } else {
      const geometry = h.geometry.get(older[1]);
      if (kind === 'near') { geometry.top = 0; release = () => { geometry.top = -7000; h.emit('resize', []); }; }
      else { geometry.height = 0; release = () => { geometry.height = 160; h.emit('resize', []); }; }
    }
    h.mount();
    assert(older.every(node => node.getAttribute('data-mx-turn-skip') !== '1'), 'whole-turn guard: ' + kind);
    release(); h.flush(); h.drain();
    assert(older.every(node => node.getAttribute('data-mx-turn-skip') === '1'), 'released whole-turn guard: ' + kind);
    h.clean();
  }
});
check('five-minute warmth and intersection of any part keep all parts warm, including after hidden source updates', () => {
  const h = setup(), flow = h.flow(), older = h.round(flow, 1); h.round(flow, 2);
  h.mount(); expectVisibleRound(older); assert.equal(h.pending.size, 0);
  h.elapse(299999); expectVisibleRound(older); assert.equal(h.pending.size, 0);
  h.elapse(1); h.drain(); skipped(older, true);
  older[1].childNodes[0].data += ' updated final content'; h.flush(); h.batch();
  expectVisibleRound(older); h.drain(); expectVisibleRound(older);
  const deadline = Math.min(...[...h.timers.values()].map(timer => timer.due));
  h.elapse(deadline - h.time - 1); expectVisibleRound(older); h.elapse(1); h.drain(); skipped(older, true);
  h.emit('intersection', [{ target: older[2], isIntersecting: true }]); h.drain(); expectVisibleRound(older);
  h.emit('intersection', [{ target: older[2], isIntersecting: false }]); h.drain(); expectVisibleRound(older);
  const next = Math.min(...[...h.timers.values()].map(timer => timer.due)); h.elapse(next - h.time); h.drain(); skipped(older, true);
  h.clean();
});
check('every original style priority and marker survives disable/re-enable, native part removal and dispose', () => {
  const h = setup({ turnRecycleMinutes: 0 }), flow = h.flow(), older = h.round(flow, 1); h.round(flow, 2);
  for (const [index, node] of older.entries()) {
    node.style.setProperty('content-visibility', index % 2 ? 'visible' : 'auto', 'important');
    node.style.setProperty('contain-intrinsic-size', 'auto 23px', 'important');
    node.style.setProperty('--mx-turn-h', '17px', 'important'); node.style.setProperty('--unrelated', 'preserved-' + index, 'important');
    node.setAttribute('data-mx-turn-skip', 'original-' + index);
  }
  h.mount(); skipped(older, true); h.update({ turnRecycleEnabled: false });
  for (const node of older) assert.deepEqual([...node.style.values].map(([name, pair]) => [name, ...pair]).sort(), h.snapshots.get(node).styles);
  assert.equal(h.pending.size, 0); assert.equal(h.timers.size, 0);
  h.update({ turnRecycleEnabled: true }); skipped(older, true);
  const retired = older[0]; retired.remove(); h.flush(); h.batch(); h.drain();
  assert.equal(retired.getAttribute('data-mx-turn-skip'), 'original-0');
  assert.equal(retired.style.getPropertyPriority('content-visibility'), 'important');
  skipped(older.slice(1), true); h.clean();
});
check('latest ongoing native characters, ordinary Markdown edits and positive RO growth run 60 frames with no scans', () => {
  const h = setup({ turnRecycleMinutes: 0 }), flow = h.flow(); h.round(flow, 1);
  const current = h.round(flow, 2); current[1].setAttribute('data-streaming', 'true');
  const text = current[1].childNodes[0], model = h.geometry.get(current[1]);
  h.mount(); expectVisibleRound(current); h.reset();
  for (let frame = 0; frame < 60; frame++) {
    text.data += '字'; const paragraph = h.element('p', {}, current[1]); h.text(paragraph, 'native Markdown'); paragraph.remove();
    h.flush(); model.height += 2;
    h.emit('resize', [{ target: current[1], borderBoxSize: [{ blockSize: model.height, inlineSize: model.width }] }]);
    h.advance();
    assert.deepEqual(h.stats, { raf: 0, roots: 0, parts: 0, queries: 0, evaluations: 0 });
    assert.equal(h.pending.size, 0);
  }
  assert(text.data.endsWith('字'.repeat(60)), 'plugin never rewrites or buffers native text');
  console.log('COUNT: native ongoing chars+Markdown+RO: frames=60 RAF=0 evaluate=0 querySelectorAll=0 rootRect=0 partRect=0');
  current[1].setAttribute('data-streaming', 'false'); h.flush(); h.drain();
  h.round(flow, 3); h.flush(); h.drain(); skipped(current, true);
  assert.equal(current[1].style.getPropertyValue('--mx-turn-h'), model.height + 'px');
  h.clean();
});
check('60 native reasoning collapse shrink/unchanged RO frames request no scan or geometry read', () => {
  const h = setup({ turnRecycleMinutes: 0 }), flow = h.flow(); h.round(flow, 1); const current = h.round(flow, 2);
  const body = h.element('div', { 'data-variant': 'think', 'data-state': 'ok', 'data-mx-think-native': '1' }, current[1]);
  const model = h.geometry.get(current[1]); model.height = 600;
  h.mount(); h.reset();
  for (let frame = 0; frame < 60; frame++) {
    model.height -= 4;
    body.style.setProperty('height', model.height + 'px');
    body.className = frame % 2 ? 'native-fold-a' : 'native-fold-b';
    body.setAttribute('data-mx-think-collapsing', frame % 2 ? '1' : '0');
    const entry = { target: current[1], contentRect: { height: model.height, width: model.width } };
    h.emit('resize', [entry, entry]);
    h.flush(); h.advance();
    assert.deepEqual(h.stats, { raf: 0, roots: 0, parts: 0, queries: 0, evaluations: 0 });
    assert.equal(h.pending.size, 0);
  }
  assert.deepEqual(h.delivered, { style: 60, class: 60, collapsing: 0 }, 'style/class records are really delivered, not filtered out');
  console.log('COUNT: native collapse: frames=60 deliveredStyle=60 deliveredClass=60 ignoredMarker=60 shrinkRO=60 unchangedRO=60 RAF=0 evaluate=0 querySelectorAll=0 getBCR=0');
  h.clean();
});
check('60 unrelated native sidebar DOM edits do not wake recycling', () => {
  const h = setup({ turnRecycleMinutes: 0 }), flow = h.flow(); h.round(flow, 1); h.round(flow, 2);
  const sidebar = h.element('aside', {}, h.doc.documentElement), text = h.text(sidebar, '');
  h.mount(); h.reset();
  for (let index = 0; index < 60; index++) {
    text.data += 'sidebar'; const span = h.element('span', {}, sidebar); span.remove(); h.flush(); h.advance();
  }
  assert.deepEqual(h.stats, { raf: 0, roots: 0, parts: 0, queries: 0, evaluations: 0 });
  console.log('COUNT: native sidebar changes: cycles=60 RAF=0 evaluate=0 querySelectorAll=0 getBCR=0');
  h.clean();
});
check('60 changes in recycled native content merge one refresh, restore the whole turn, then measure next frame', () => {
  const h = setup({ turnRecycleMinutes: 0 }), flow = h.flow(), older = h.round(flow, 1); h.round(flow, 2);
  h.mount(); skipped(older, true); h.reset();
  const text = older[1].childNodes[0];
  for (let index = 0; index < 60; index++) text.data += 'new';
  h.geometry.get(older[1]).height += 90; h.flush();
  assert.equal(h.stats.raf, 1); assert.equal(h.stats.evaluations, 0); assert.equal(h.stats.queries, 0);
  assert.equal(h.stats.roots + h.stats.parts, 0);
  h.batch(); expectVisibleRound(older); assert.equal(h.pending.size, 1);
  h.batch(); skipped(older, true); assert.equal(h.pending.size, 0);
  assert.equal(h.stats.evaluations, 2); assert.equal(h.stats.roots, 2); assert.equal(h.stats.parts, 12);
  assert.equal(older[1].style.getPropertyValue('--mx-turn-h'), h.geometry.get(older[1]).height + 'px');
  console.log('COUNT: native recycled text: changes=60 mergedInitialRAF=1 restore/measureFrames=2 rootRect=2 partRect=12');
  h.clean();
});
check('RO cache bypasses same-width height changes while preserving width, viewport, saved and zero-height refreshes', () => {
  const h = setup({ turnRecycleMinutes: 0 }), flow = h.flow(), older = h.round(flow, 1); h.round(flow, 2);
  older[1].setAttribute('data-state', 'running'); h.mount(); h.reset();
  const model = h.geometry.get(older[1]);
  model.height += 10;
  h.emit('resize', [{ target: older[1], contentRect: { height: model.height, width: model.width } }]);
  assert.deepEqual(h.stats, { raf: 0, roots: 0, parts: 0, queries: 0, evaluations: 0 });
  model.width += 20;
  h.emit('resize', [{ target: older[1], borderBoxSize: { blockSize: model.height, inlineSize: model.width } }]);
  assert.equal(h.pending.size, 1); h.batch(); assert.equal(h.stats.evaluations, 1);
  const beforeShrink = h.stats.raf; model.height -= 20;
  h.emit('resize', [{ target: older[1], contentRect: { height: model.height, width: model.width } }]);
  assert.equal(h.pending.size, 0); assert.equal(h.stats.raf, beforeShrink);
  h.emit('resize', [{ target: h.scroller, contentRect: { height: 600, width: 800 } }]); assert.equal(h.pending.size, 1); h.batch();
  h.emit('resize', []); assert.equal(h.pending.size, 1); h.batch();
  h.emit('resize', [{ target: older[1] }]); assert.equal(h.pending.size, 1); h.batch();
  older[1].setAttribute('data-state', 'ok'); h.flush(); h.drain(); skipped(older, true);
  model.height += 20;
  h.emit('resize', [{ target: older[1], contentRect: { height: model.height, width: model.width } }]);
  assert.equal(h.pending.size, 1); h.batch(); expectVisibleRound(older); h.batch(); skipped(older, true);
  h.clean();
  const zero = setup({ turnRecycleMinutes: 0 }), zeroFlow = zero.flow(), old = zero.round(zeroFlow, 1); zero.round(zeroFlow, 2);
  const box = zero.geometry.get(old[1]); box.height = 0; zero.mount(); expectVisibleRound(old); zero.reset();
  box.height = 140; zero.emit('resize', [{ target: old[1], contentRect: { height: 140, width: 800 } }]);
  assert.equal(zero.pending.size, 1); zero.batch(); skipped(old, true); zero.clean();
});
check('real cosmetic changes in recycled content restore then measure, but owned hide writes never loop', () => {
  const h = setup({ turnRecycleMinutes: 0 }), flow = h.flow(), older = h.round(flow, 1); h.round(flow, 2);
  const body = h.element('div', {}, older[1]); h.mount(); skipped(older, true);
  for (const change of [() => body.style.setProperty('height', '222px'), () => { body.className = 'native-updated'; },
    () => older[1].style.setProperty('height', '333px')]) {
    h.reset(); h.geometry.get(older[1]).height += 30; change(); h.flush();
    assert.equal(h.stats.raf, 1); assert.equal(h.stats.evaluations, 0);
    h.batch(); expectVisibleRound(older); h.batch(); skipped(older, true);
    assert.equal(h.pending.size, 0); assert.equal(h.stats.evaluations, 2, 'owned styles cannot wake another sweep');
  }
  h.snapshots.get(older[1]).styles.push(['height', '333px', '']);
  h.snapshots.get(older[1]).styles.sort(([a], [b]) => a.localeCompare(b));
  h.clean();
});
check('legacy content-box RO padding differences are learned once, not scanned on every collapse frame', () => {
  const h = setup({ turnRecycleMinutes: 0 }), flow = h.flow(); h.round(flow, 1); const current = h.round(flow, 2);
  const model = h.geometry.get(current[1]); model.height = 600; h.mount();
  h.emit('resize', [{ target: current[1], contentRect: { height: 580, width: model.width - 20 } }]);
  assert.equal(h.pending.size, 1); h.drain(); h.reset();
  for (let index = 0; index < 60; index++) {
    h.emit('resize', [{ target: current[1], contentRect: { height: 580 - index, width: model.width - 20 } }]);
    h.advance(); assert.deepEqual(h.stats, { raf: 0, roots: 0, parts: 0, queries: 0, evaluations: 0 });
  }
  console.log('COUNT: content-box padding RO: learnedWidth=1 frames=60 RAF=0 evaluate=0 querySelectorAll=0 getBCR=0');
  h.clean();
});
check('new native turn/state/busy/until-found structures still request one real refresh', () => {
  for (const attributes of [{ 'data-state': 'running' }, { 'data-streaming': 'true' }, { 'aria-busy': 'true' }, { hidden: 'until-found' }]) {
    const h = setup({ turnRecycleMinutes: 0 }), flow = h.flow(); h.round(flow, 1); const current = h.round(flow, 2);
    h.mount(); h.reset(); h.element('div', attributes, current[1]); h.flush();
    assert.equal(h.stats.raf, 1); assert.equal(h.stats.queries, 0); assert.equal(h.stats.evaluations, 0);
    h.batch(); assert.equal(h.stats.evaluations, 1); h.clean();
  }
});
check('completed native reasoning and unbounded-body flags are not permanent activity', () => {
  const h = setup({ turnRecycleMinutes: 0 }), flow = h.flow(), older = h.round(flow, 1); h.round(flow, 2);
  const reasoning = h.element('div', { 'data-variant': 'think', 'data-state': 'ok', 'data-mx-think-native-root': '1', 'data-mx-think-unbounded': '1' }, older[1]);
  h.element('div', { 'data-mx-think-native': '1' }, reasoning); h.mount(); skipped(older, true);
  reasoning.setAttribute('data-state', 'running'); h.flush(); h.drain(); expectVisibleRound(older);
  reasoning.setAttribute('data-state', 'ok'); h.flush(); h.drain(); skipped(older, true); h.clean();
});
check('real viewport removal restores retired native turns without a DOM-wide callback scan', () => {
  const h = setup({ turnRecycleMinutes: 0 }), flow = h.flow(), older = h.round(flow, 1); h.round(flow, 2);
  h.mount(); skipped(older, true); h.reset(); h.scroller.remove(); h.flush();
  assert.equal(h.stats.raf, 1); assert.equal(h.stats.queries, 0); h.drain(); expectVisibleRound(older); h.clean();
});
check('chat-turn identity changes and flow moves recompute whole-turn retention without cross-flow leakage', () => {
  const h = setup({ turnRecycleMinutes: 0 }), a = h.flow(), b = h.flow(h.scroller, true);
  const one = h.round(a, 1), two = h.round(a, 2), three = h.round(a, 3);
  h.mount(); skipped(one, true); skipped(two, true); expectVisibleRound(three);
  three[2].setAttribute('data-chat-turn', '4'); h.flush(); h.drain();
  skipped(three.slice(0, 2), true); expectVisibleRound([three[2]]);
  b.appendChild(three[2]); three[2].setAttribute('data-chat-turn', '1'); h.flush(); h.drain();
  expectVisibleRound(three); skipped(one, true); skipped(two, true); h.clean();
});
check('legacy wrapper selectors remain usable without hiding wrappers around real DSH items or nested legacy sub-blocks', () => {
  const h = setup({ turnRecycleMinutes: 0 });
  const wrapper = h.element('div', { 'data-turn': 'legacy-list' }, h.scroller), flow = h.flow(wrapper);
  const older = h.round(flow, 1), tail = h.round(flow, 2);
  const nested = h.element('div', { 'data-turn-id': 'nested-markdown' }, older[1]);
  h.mount(); skipped(older, true); expectVisibleRound(tail);
  assert.equal(wrapper.hasAttribute('data-mx-turn-skip'), false); assert.equal(nested.hasAttribute('data-mx-turn-skip'), false);
  h.clean();
});
console.log('OK: ' + checks + ' real multipart turn-recycle checks passed.');
