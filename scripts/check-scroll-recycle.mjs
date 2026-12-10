// SPDX-License-Identifier: MIT
// Independent, dependency-free public-DOM regression checks. Run: node scripts/check-scroll-recycle.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInThisContext } from 'node:vm';

function load(name) {
  const source = readFileSync(new URL('../src/modules/' + name + '.js', import.meta.url), 'utf8');
  assert.match(source, /^\/\/ SPDX-License-Identifier: MIT\n/);
  assert.doesNotMatch(source, /\brequire\s*\(|\bimport\s/);
  const loaded = { exports: {} };
  runInThisContext('(function(module) {\n' + source + '\n})', { filename: name + '.js' })(loaded);
  return loaded.exports;
}
const { mountSmoothScroll } = load('smooth-scroll');
const { mountTurnRecycle } = load('turn-recycle');
const featureStyles = readFileSync(new URL('../src/styles/features.css', import.meta.url), 'utf8');
let checks = 0;
const failures = [];
function test(name, body) {
  try { body(); checks++; console.log('PASS: ' + name); }
  catch (error) { failures.push(name + ': ' + error.message); console.error('FAIL: ' + name + ': ' + error.message); }
}
class Events {
  events = new Map();
  addEventListener(type, callback, options) {
    const capture = typeof options === 'boolean' ? options : !!options?.capture;
    this.events.set(type, [...(this.events.get(type) ?? []), { callback, capture }]);
  }
  removeEventListener(type, callback, options) {
    const capture = typeof options === 'boolean' ? options : !!options?.capture;
    const remaining = (this.events.get(type) ?? []).filter(value => value.callback !== callback || value.capture !== capture);
    if (remaining.length) this.events.set(type, remaining); else this.events.delete(type);
  }
  fire(type, options = {}) {
    for (const { callback } of [...(this.events.get(type) ?? [])]) callback({ target: this, ...options });
  }
  get count() { return [...this.events.values()].reduce((sum, values) => sum + values.length, 0); }
}
class Style {
  values = new Map();
  constructor(operations = []) { this.operations = operations; }
  getPropertyValue(name) { return this.values.get(name)?.[0] ?? ''; }
  getPropertyPriority(name) { return this.values.get(name)?.[1] ?? ''; }
  setProperty(name, value, priority = '') { this.operations.push('write:' + name); this.values.set(name, [String(value), priority]); }
  removeProperty(name) { this.operations.push('write:' + name); this.values.delete(name); }
  snapshot() { return [...this.values].sort(([a], [b]) => a.localeCompare(b)); }
}
class Element extends Events {
  nodeType = 1;
  parentElement = null;
  children = [];
  attrs = new Map();
  height = 300;
  top = -6000;
  width = 800;
  constructor(operations) { super(); this.operations = operations; this.style = new Style(operations); }
  append(node) { this.children.push(node); node.parentElement = this; return node; }
  contains(node) { for (; node; node = node.parentElement) if (node === this) return true; return false; }
  matches(selector) { return selector.split(',').some(part => /^\[([^\]]+)\]$/.test(part.trim()) && this.hasAttribute(part.trim().slice(1, -1))); }
  closest(selector) { for (let node = this; node; node = node.parentElement) if (node.matches?.(selector)) return node; return null; }
  querySelectorAll(selector) {
    this.operations.push('query:element');
    return this.children.flatMap(node => [...(node.matches(selector) ? [node] : []), ...node.querySelectorAll(selector)]);
  }
  querySelector(selector) { return this.querySelectorAll(selector)[0] ?? null; }
  hasAttribute(name) { return this.attrs.has(name); }
  getAttribute(name) { return this.attrs.get(name) ?? null; }
  setAttribute(name, value) { this.operations.push('write:' + name); this.attrs.set(name, String(value)); }
  removeAttribute(name) { this.operations.push('write:' + name); this.attrs.delete(name); }
  getBoundingClientRect() {
    this.operations.push('read:rect');
    // Mirror the shipped marker rule: fixed height and min-height use border-box.
    const height = this.getAttribute('data-mx-turn-skip') === '1'
      ? parseFloat(this.style.getPropertyValue('--mx-turn-h')) : this.height;
    return { top: this.top, bottom: this.top + height, width: this.width, height };
  }
}
class Scroll extends Element {
  _scrollHeight = 2600;
  _clientHeight = 600;
  get scrollHeight() { this.operations.push('read:scrollHeight'); return this._scrollHeight; }
  set scrollHeight(value) { this._scrollHeight = value; }
  get clientHeight() { this.operations.push('read:clientHeight'); return this._clientHeight; }
  set clientHeight(value) { this._clientHeight = value; }
  scrollLeft = 0;
  _top = 0;
  constructor(operations) { super(operations); this.top = 0; this.height = 600; this.attrs.set('data-conversation-scroll', ''); }
  get scrollTop() { this.operations.push('read:scrollTop'); return this._top; }
  set scrollTop(value) { this.operations.push('write:scrollTop'); this._top = Math.max(0, Math.min(this._scrollHeight - this._clientHeight, Number(value))); }
  scrollTo(_left, top) { this.scrollTop = top; }
  scrollBy(_left, top) { this.scrollTop += top; }
}
function makeClock() {
  let time = 0, id = 0, frameRequests = 0;
  const frames = new Map(), timers = new Map();
  const clock = {
    now: () => time,
    requestAnimationFrame: callback => { frameRequests++; frames.set(++id, callback); return id; },
    cancelAnimationFrame: key => frames.delete(key),
    setTimeout: (callback, delay) => { timers.set(++id, { callback, due: time + delay }); return id; },
    clearTimeout: key => timers.delete(key),
    step(ms = 16) {
      time += ms;
      for (const [key, timer] of [...timers]) if (timer.due <= time) { timers.delete(key); timer.callback(); }
      const ready = [...frames.values()]; frames.clear(); ready.forEach(callback => callback(time));
    },
    drain() { for (let count = 0; frames.size && count < 2000; count++) clock.step(); assert.equal(frames.size, 0); },
    get pending() { return frames.size + timers.size; },
    get frameRequests() { return frameRequests; },
    get framesPending() { return frames.size; },
  };
  return clock;
}
function setup(settings = {}) {
  const operations = [], scroll = new Scroll(operations), clock = makeClock();
  const doc = new Events(), win = new Events(), observers = [];
  function observer(kind) {
    return class {
      targets = new Set(); active = true; records = [];
      takeRecords() { const records = this.records; this.records = []; return records; }
      constructor(callback, options) { Object.assign(this, { kind, callback, options }); observers.push(this); }
      observe(node, options) { this.targets.add(node); if (options) this.options = options; }
      unobserve(node) { this.targets.delete(node); }
      disconnect() { this.targets.clear(); this.active = false; }
    };
  }
  Object.assign(doc, { roots: [scroll], documentElement: {}, body: {}, activeElement: null, selection: { isCollapsed: true },
    querySelectorAll: () => { operations.push('query:document'); return doc.roots; }, getSelection: () => doc.selection });
  win.document = doc;
  const subscribers = new Set();
  const store = { getSnapshot: () => settings, subscribe: callback => { subscribers.add(callback); return () => subscribers.delete(callback); },
    set(value) { settings = { ...settings, ...value }; for (const callback of subscribers) callback(); } };
  const env = { ...clock, document: doc, window: win, MutationObserver: observer('mutation'), IntersectionObserver: observer('intersection'), ResizeObserver: observer('resize') };
  function turns(count) {
    return Array.from({ length: count }, (_, index) => { const node = scroll.append(new Element(operations)); node.attrs.set('data-turn-id', String(index)); return node; });
  }
  function emit(kind, entries) { for (const item of observers.filter(item => item.active && item.kind === kind)) item.callback(entries); }
  function clean(engine) {
    engine.dispose(); engine.dispose();
    assert.equal(scroll.count + doc.count + win.count, 0, 'all owned listeners removed');
    assert.equal(observers.filter(value => value.active).length, 0, 'all observers disconnected');
    assert.equal(clock.pending, 0, 'all animation and timeout work canceled');
    assert.equal(subscribers.size, 0, 'settings subscription removed');
  }
  return { scroll, doc, win, store, env, clock, operations, observers, emit, turns, clean };
}
function assertBatched(operations) {
  const firstWrite = operations.findIndex(value => value.startsWith('write:'));
  const lastRead = operations.lastIndexOf('read:rect');
  assert.ok(lastRead >= 0 && firstWrite > lastRead, 'all root/turn rectangles must precede any style or marker write');
}

test('smooth: non-tail writes and upward anchors stay native while genuine downward tail writes ease', () => {
  const s = setup(), engine = mountSmoothScroll(s.store, s.env);
  s.scroll.scrollTop = 100; assert.equal(s.scroll.scrollTop, 100, 'non-tail native jump must be readable in the same stack');
  assert.equal(s.clock.pending, 0);
  s.scroll.scrollTop = 500; assert.equal(s.scroll.scrollTop, 500);
  s.scroll.scrollTop = 100; s.scroll.fire('scroll'); assert.equal(s.scroll.scrollTop, 100, 'own synchronous upward write is not user intent');
  s.scroll.scrollTop = 2000; assert.equal(s.scroll.scrollTop, 100); s.clock.step(); assert.ok(s.scroll._top > 100 && s.scroll._top < 1000);
  s.clock.drain(); assert.equal(s.scroll._top, 2000);
  s.scroll.scrollTo({ top: 1980, left: 25 }); assert.equal(s.scroll.scrollTop, 1980); assert.equal(s.scroll.scrollLeft, 25);
  s.scroll.scrollBy({ top: -100, left: 5 }); assert.equal(s.scroll.scrollTop, 1880, 'tail following must not rewrite an upward relative anchor to max');
  assert.equal(s.scroll.scrollLeft, 30); assert.equal(s.clock.pending, 0);
  s.clean(engine);
});
test('smooth: exact own descriptors, styles, method flags, disable and re-enable', () => {
  const s = setup(); let nativeTop = 50;
  const ownTop = { configurable: true, enumerable: false, get() { return nativeTop; }, set(value) { nativeTop = value; } };
  Object.defineProperty(s.scroll, 'scrollTop', ownTop);
  Object.defineProperty(s.scroll, 'scrollTo', { configurable: true, writable: false, enumerable: true, value() {} });
  Object.defineProperty(s.scroll, 'scrollBy', { configurable: true, enumerable: false, get() { return Scroll.prototype.scrollBy; } });
  const originals = ['scrollTop', 'scrollTo', 'scrollBy'].map(name => [name, Object.getOwnPropertyDescriptor(s.scroll, name)]);
  s.scroll.style.setProperty('overflow-anchor', 'auto', 'important');
  s.scroll.style.setProperty('scroll-behavior', 'smooth', 'important');
  const styles = s.scroll.style.snapshot(), engine = mountSmoothScroll(s.store, s.env);
  s.scroll.scrollTop = 2000; s.scroll.fire('wheel', { deltaY: -1 });
  s.store.set({ smoothScrollEnabled: false });
  for (const [name, descriptor] of originals) assert.deepEqual(Object.getOwnPropertyDescriptor(s.scroll, name), descriptor);
  assert.deepEqual(s.scroll.style.snapshot(), styles); assert.equal(s.clock.pending, 0); assert.equal(s.scroll.count + s.doc.count, 0);
  s.store.set({ smoothScrollEnabled: true }); assert.notEqual(Object.getOwnPropertyDescriptor(s.scroll, 'scrollTop').set, ownTop.set);
  s.clean(engine);
  for (const [name, descriptor] of originals) assert.deepEqual(Object.getOwnPropertyDescriptor(s.scroll, name), descriptor);
  assert.deepEqual(s.scroll.style.snapshot(), styles);
});
test('smooth: inherited/data descriptors and partial-install rollback', () => {
  for (const data of [false, true]) {
    const s = setup();
    if (data) Object.defineProperty(s.scroll, 'scrollTop', { configurable: true, enumerable: true, writable: true, value: 10 });
    const before = Object.getOwnPropertyDescriptor(s.scroll, 'scrollTop'), engine = mountSmoothScroll(s.store, s.env);
    s.scroll.scrollTop = 300; s.clock.drain(); assert.equal(s.scroll.scrollTop, 300); s.clean(engine);
    assert.deepEqual(Object.getOwnPropertyDescriptor(s.scroll, 'scrollTop'), before);
    assert.equal(Object.hasOwn(s.scroll, 'scrollTo'), false); assert.equal(Object.hasOwn(s.scroll, 'scrollBy'), false);
    assert.deepEqual(s.scroll.style.snapshot(), []);
  }
  for (const name of ['scrollTop', 'scrollTo', 'scrollBy']) {
    const s = setup(), descriptor = { configurable: false, enumerable: true, writable: false, value: name === 'scrollTop' ? 0 : () => {} };
    Object.defineProperty(s.scroll, name, descriptor);
    const before = Object.getOwnPropertyDescriptors(s.scroll), engine = mountSmoothScroll(s.store, s.env);
    assert.deepEqual(Object.getOwnPropertyDescriptors(s.scroll), before, 'failed attachment must not partially patch'); s.clean(engine);
  }
});
test('smooth: dsh-ui-smooth-compatible visibility writes respect reader hold and clean up independently', () => {
  const s = setup(), host = () => { s.scroll.scrollTop = s.scroll.scrollHeight; };
  s.doc.addEventListener('visibilitychange', host);
  const engine = mountSmoothScroll(s.store, s.env);
  s.doc.fire('visibilitychange'); s.clock.drain(); assert.equal(s.scroll._top, 2000);
  s.scroll.fire('wheel', { deltaY: -1 }); s.scroll._top = 600; s.scroll.fire('scroll');
  s.doc.fire('visibilitychange'); s.clock.step(800); s.doc.fire('visibilitychange'); s.clock.drain();
  assert.equal(s.scroll._top, 600, 'visibility-follow writes must not steal an upward reader position, even after TTL');
  s.scroll.scrollTo({ top: 2000 }); s.clock.drain(); assert.equal(s.scroll._top, 600, 'host scrollTo must obey the same reader hold');
  s.scroll._top = 1980; s.scroll.fire('scroll'); assert.equal(s.scroll._top, 1980); s.clock.drain(); assert.equal(s.scroll._top, 2000);
  engine.dispose(); assert.equal(s.doc.count, 1, 'foreign visibility listener must not be removed');
  s.scroll._top = 0; s.doc.fire('visibilitychange'); assert.equal(s.scroll._top, 2000, 'foreign writes return to native behavior');
  s.doc.removeEventListener('visibilitychange', host); s.clean(engine);
});
test('smooth: touch/key intent, reader-held TTL, content shrink, root removal and late callbacks', () => {
  const s = setup(), engine = mountSmoothScroll(s.store, s.env);
  s.scroll._top = 1000; s.scroll.fire('scroll');
  s.scroll.fire('touchstart', { touches: [{ clientY: 100 }] }); s.scroll.fire('touchmove', { touches: [{ clientY: 120 }] });
  s.scroll.scrollTo(0, 2000); s.clock.step(100); assert.equal(s.scroll._top, 1000);
  s.clock.step(700); s.scroll.scrollTo(0, 2000); s.clock.drain(); assert.equal(s.scroll._top, 1000);
  s.scroll._top = 1980; s.scroll.fire('scroll'); s.clock.drain(); assert.equal(s.scroll._top, 2000);
  s.doc.fire('keydown', { target: s.doc.body, key: 'PageUp' }); s.scroll._top = 900; s.scroll.fire('scroll');
  s.scroll.scrollTop = 2000; s.clock.step(800); assert.equal(s.scroll._top, 900);
  s.scroll._top = 1980; s.scroll.fire('scroll'); assert.equal(s.scroll._top, 1980); s.clock.drain(); assert.equal(s.scroll._top, 2000);
  s.scroll.scrollHeight = 1600; s.scroll._top = 1000; s.scroll.fire('scroll');
  s.scroll.scrollHeight = 2600; s.scroll.scrollTop = 2000; s.clock.drain(); assert.equal(s.scroll._top, 2000, 'content shrink is not an upward gesture');
  const oldMutation = s.observers.find(item => item.kind === 'mutation');
  s.doc.roots = []; s.emit('mutation', [{ type: 'childList', target: s.doc.documentElement, addedNodes: [], removedNodes: [s.scroll] }]); s.clock.drain(); assert.equal(Object.hasOwn(s.scroll, 'scrollTop'), false); assert.equal(s.scroll.count, 0);
  s.clean(engine); oldMutation.callback([]); assert.equal(s.clock.pending, 0);
});

test('smooth: 18px/20px/40px/45px bottom writes ease out over successive 16ms frames', () => {
  for (const distance of [18, 20, 40, 45]) for (const method of ['scrollTop', 'scrollTo']) {
    const s = setup(); s.scroll._top = 2000 - distance;
    const engine = mountSmoothScroll(s.store, s.env);
    if (method === 'scrollTop') s.scroll.scrollTop = 2000; else s.scroll.scrollTo({ top: 2000 });
    assert.equal(s.scroll._top, 2000 - distance);
    let previous = s.scroll._top, previousStep = Infinity, frames = 0;
    while (s.clock.pending && frames < 100) {
      const remaining = 2000 - previous; s.clock.step(); const step = s.scroll._top - previous;
      assert.ok(step > 0 && step <= 19.2 + 1e-9, 'every frame must progress within the speed ceiling');
      if (remaining > 0.5) {
        assert.ok(s.scroll._top < 2000 && step < previousStep, 'every nonterminal increment must ease out');
      } else assert.ok(step <= 0.5, 'only the final half-pixel may settle directly');
      if (frames === 0) assert.ok(step < distance / 4, 'the first frame must not swallow almost the entire line');
      previous = s.scroll._top; previousStep = step; frames++;
    }
    assert.ok(frames > 3, distance + 'px must use several progressive frames');
    assert.equal(s.scroll._top, 2000); assert.equal(s.clock.pending, 0); s.clean(engine);
  }
});
test('smooth: off-tail jumps stay synchronous and long tail-only motion retains its 130ms curve', () => {
  const s = setup(), engine = mountSmoothScroll(s.store, s.env);
  s.scroll.scrollTop = 300; assert.equal(s.scroll.scrollTop, 300); assert.equal(s.clock.pending, 0);
  s.scroll.scrollTo({ top: 2000 }); s.clock.step();
  assert.ok(Math.abs(s.scroll._top - (300 + 1700 * (1 - Math.exp(-16 / 130)))) < 1e-9);
  s.clock.drain(); assert.equal(s.scroll._top, 2000); s.clean(engine);
});
test('smooth: near-bottom reader return and TTL settle both start the smooth curve', () => {
  const s = setup(); s.scroll._top = 2000;
  const engine = mountSmoothScroll(s.store, s.env);
  s.scroll.fire('wheel', { deltaY: -20 }); s.scroll._top = 1960; s.scroll.fire('scroll');
  s.clock.step(699); assert.equal(s.scroll._top, 1960);
  s.clock.step(1); assert.ok(s.scroll._top > 1960 && s.scroll._top < 2000, 'TTL release must not write the full remaining 40px');
  s.clock.drain(); assert.equal(s.scroll._top, 2000);
  s.scroll.fire('wheel', { deltaY: -20 }); s.scroll._top = 800; s.scroll.fire('scroll');
  s.scroll._top = 1980; s.scroll.fire('scroll'); assert.equal(s.scroll._top, 1980, 'settle is not a synchronous bottom write');
  s.clock.step(); assert.ok(s.scroll._top > 1980 && s.scroll._top < 2000); s.clock.drain(); s.clean(engine);
});
function appendFlow(s, root = s.scroll) {
  const flow = root.append(new Element(s.operations)); flow.attrs.set('data-chat-flow', ''); return flow;
}
test('smooth: settled following survives an idle RAF and resumes on repeated flow ResizeObserver growth', () => {
  const s = setup(), flow = appendFlow(s); s.scroll._top = 2000; s.scroll.attrs.set('data-chat-following-tail', '');
  const engine = mountSmoothScroll(s.store, s.env);
  assert.ok(s.observers.some(item => item.kind === 'resize' && item.targets.has(flow)), 'observe the content flow, not just the fixed-height scroller');
  assert.equal(s.clock.pending, 0);
  for (const growth of [40, 20, 120]) {
    const before = s.scroll._top; s.scroll.scrollHeight += growth;
    s.emit('resize', [{ target: flow }]);
    assert.equal(s.scroll._top, before); assert.ok(s.clock.pending > 0, 'RO must wake the stopped animation');
    s.clock.step(); assert.ok(s.scroll._top > before && s.scroll._top < s.scroll.scrollHeight - s.scroll.clientHeight);
    s.clock.drain(); assert.equal(s.scroll._top, s.scroll.scrollHeight - s.scroll.clientHeight); assert.equal(s.clock.pending, 0);
  }
  s.clean(engine);
});
test('smooth: stale upward/intermediate host pins are exact and never rebound to a remembered max', () => {
  for (const method of ['scrollTop', 'scrollTo', 'visibilitychange']) {
    const s = setup(), flow = appendFlow(s); s.scroll._top = 2000;
    const oldPin = () => { s.scroll.scrollTop = 1900; };
    if (method === 'visibilitychange') s.doc.addEventListener('visibilitychange', oldPin);
    const engine = mountSmoothScroll(s.store, s.env);
    s.scroll.scrollHeight += 120; s.emit('resize', [{ target: flow }]);
    if (method === 'scrollTop') s.scroll.scrollTop = 1900;
    else if (method === 'scrollTo') s.scroll.scrollTo({ top: 1900 });
    else s.doc.fire('visibilitychange');
    assert.equal(s.scroll.scrollTop, 1900); assert.equal(s.clock.pending, 0, 'upward native anchor cancels pending growth animation');
    s.emit('resize', [{ target: flow }]); s.clock.drain(); assert.equal(s.scroll._top, 1900);
    if (method === 'visibilitychange') s.doc.removeEventListener('visibilitychange', oldPin);
    s.clean(engine);
  }
  const s = setup(), flow = appendFlow(s), engine = mountSmoothScroll(s.store, s.env);
  s.scroll.scrollTop = 500; s.scroll.scrollHeight += 120; s.emit('resize', [{ target: flow }]); s.clock.drain();
  assert.equal(s.scroll._top, 500); s.clean(engine);
});
test('smooth: initial following uses the 25px threshold and host bottom requests enable following', () => {
  for (const gap of [25, 26]) {
    const s = setup(), flow = appendFlow(s); s.scroll._top = 2000 - gap;
    const engine = mountSmoothScroll(s.store, s.env); s.clock.drain();
    const before = s.scroll._top; s.scroll.scrollHeight += 40; s.emit('resize', [{ target: flow }]); s.clock.drain();
    if (gap === 25) assert.equal(s.scroll._top, 2040); else assert.equal(s.scroll._top, before, 'do not infer following from an off-tail mount');
    s.scroll.scrollTo({ top: 2040 }); s.clock.drain();
    s.scroll.scrollHeight += 40; s.emit('resize', [{ target: flow }]); s.clock.drain(); assert.equal(s.scroll._top, 2080);
    s.clean(engine);
  }
});
test('smooth: reader-held wheel/touch/key/native-up blocks RO and both host write paths beyond TTL', () => {
  const intents = [
    s => s.scroll.fire('wheel', { deltaY: -1 }), s => s.scroll.fire('wheel', { deltaY: 1 }),
    s => s.scroll.fire('touchstart', { touches: [{ clientY: 10 }] }),
    s => s.doc.fire('keydown', { target: s.doc.body, key: 'ArrowUp' }),
    s => { s.scroll._top = 800; s.scroll.fire('scroll'); },
  ];
  for (const intent of intents) {
    const s = setup(), flow = appendFlow(s); s.scroll._top = 2000; s.scroll.attrs.set('data-chat-following-tail', '');
    const engine = mountSmoothScroll(s.store, s.env); intent(s);
    // Do not dispatch another scroll event: each gesture itself must relinquish following.
    s.scroll._top = 800; s.clock.step(1000); s.scroll.scrollHeight += 60;
    s.emit('resize', [{ target: flow }]); s.scroll.scrollTop = 2060; s.scroll.scrollTo({ top: 2060 }); s.clock.drain();
    assert.equal(s.scroll._top, 800, 'a host scrollTo is not evidence of a reader jump-to-bottom'); s.clean(engine);
  }
});
test('smooth: nested scroll targets cannot create reader hold or resume a held parent', () => {
  const s = setup(), flow = appendFlow(s), nested = flow.append(new Element(s.operations)); s.scroll._top = 2000;
  const engine = mountSmoothScroll(s.store, s.env);
  s.scroll._top = 1900; s.scroll.fire('scroll', { target: nested }); s.scroll.scrollTop = 2000; s.clock.drain();
  assert.equal(s.scroll._top, 2000, 'nested event must not register upward parent intent');
  s.scroll.fire('wheel', { deltaY: -1 }); s.scroll._top = 800; s.scroll.fire('scroll');
  s.scroll._top = 1980; s.scroll.fire('scroll', { target: nested }); s.clock.step(16); assert.equal(s.scroll._top, 1980, 'nested event must not release the parent hold');
  s.clean(engine);
});
test('smooth: late/replaced flow retargets RO and MutationObserver provides the no-RO fallback', () => {
  for (const fallback of [false, true]) {
    const s = setup(); if (fallback) s.env.ResizeObserver = undefined; s.scroll._top = 2000;
    const engine = mountSmoothScroll(s.store, s.env), first = appendFlow(s);
    s.emit('mutation', [{ type: 'childList', target: s.scroll, addedNodes: [first], removedNodes: [] }]); s.clock.drain();
    if (!fallback) assert.ok(s.observers.some(item => item.kind === 'resize' && item.targets.has(first)));
    const second = new Element(s.operations); second.attrs.set('data-chat-flow', ''); second.parentElement = s.scroll;
    s.scroll.children = [second]; first.parentElement = null; s.emit('mutation', [{ type: 'childList', target: s.scroll, addedNodes: [second], removedNodes: [first] }]); s.clock.drain();
    if (!fallback) {
      assert.ok(s.observers.some(item => item.kind === 'resize' && item.targets.has(second)));
      assert.ok(s.observers.every(item => !item.targets.has(first)), 'stop observing replaced flows');
    } else {
      assert.ok(s.observers.some(item => item.targets.has(s.scroll) && item.options?.characterData), 'fallback tracks text growth');
      assert.ok(s.observers.some(item => item.targets.has(s.scroll) && !item.options?.attributeFilter), 'fallback also tracks class/style layout changes');
    }
    s.scroll.scrollHeight += 40;
    if (fallback) s.emit('mutation', [{ target: { nodeType: 3, parentElement: second } }]); else s.emit('resize', [{ target: second }]);
    s.clock.step(); assert.ok(s.scroll._top > 2000 && s.scroll._top < 2040); s.clock.drain(); assert.equal(s.scroll._top, 2040); s.clean(engine);
  }
});
test('smooth: observers and pending work restore exactly on disable/re-enable/dispose; stale callbacks stay inert', () => {
  const s = setup(), flow = appendFlow(s); s.scroll._top = 2000;
  s.scroll.style.setProperty('overflow-anchor', 'auto', 'important'); s.scroll.style.setProperty('scroll-behavior', 'smooth', 'important');
  const styles = s.scroll.style.snapshot(), originals = ['scrollTop', 'scrollTo', 'scrollBy'].map(name => [name, Object.getOwnPropertyDescriptor(s.scroll, name)]);
  const engine = mountSmoothScroll(s.store, s.env), oldCallbacks = s.observers.map(item => item.callback);
  s.scroll.scrollHeight += 40; s.emit('resize', [{ target: flow }]); s.emit('mutation', [{ target: flow }]);
  s.store.set({ smoothScrollEnabled: false });
  assert.equal(s.clock.pending, 0); assert.equal(s.observers.filter(item => item.active).length, 0); assert.equal(s.scroll.count + s.doc.count, 0);
  for (const [name, descriptor] of originals) assert.deepEqual(Object.getOwnPropertyDescriptor(s.scroll, name), descriptor);
  assert.deepEqual(s.scroll.style.snapshot(), styles);
  s.store.set({ smoothScrollEnabled: true }); s.clock.drain(); oldCallbacks.forEach(callback => callback([])); assert.equal(s.clock.pending, 0, 'old observer generation must not schedule work after re-enable');
  s.scroll.scrollTop = 2040; s.clock.drain(); s.scroll.scrollHeight += 40; s.emit('resize', [{ target: flow }]); s.clean(engine);
  for (const [name, descriptor] of originals) assert.deepEqual(Object.getOwnPropertyDescriptor(s.scroll, name), descriptor);
  assert.deepEqual(s.scroll.style.snapshot(), styles);
});

function geometryOperations(s) { return s.operations.filter(value => /^read:(?:scrollHeight|clientHeight|scrollTop)$/.test(value)); }
function queryOperations(s) { return s.operations.filter(value => value.startsWith('query:')); }
function addSpacer(s, parent = s.scroll) { const node = parent.append(new Element(s.operations)); node.attrs.set('data-chat-turn-spacer', ''); node.style.setProperty('height', '0px'); return node; }

test('smooth P0: official upward, instant, motion and spacer writes land before synchronous readback, even reader-held', () => {
  let paths = 0;
  for (const mode of ['up', 'instant', 'motion', 'spacer']) for (const readerHeld of [false, true]) {
    const s = setup(), flow = appendFlow(s), spacer = addSpacer(s); s.scroll._top = 1960;
    const engine = mountSmoothScroll(s.store, s.env);
    s.scroll.scrollTop = 2000; s.clock.step(); assert(s.scroll._top > 1960 && s.scroll._top < 2000);
    if (readerHeld) s.scroll.fire('wheel', { deltaY: -1 });
    if (mode === 'motion') flow.attrs.set('data-chat-motion', 'fold');
    if (mode === 'spacer') spacer.style.setProperty('height', '100px');
    const destination = mode === 'up' ? 1800 : 2000;
    // DSH ScrollFollow.jump: write, then spread metrics with scrollTop sampled now.
    if (mode === 'instant') s.scroll.scrollTo({ top: destination, behavior: 'instant' });
    else s.scroll.scrollTop = destination;
    const landed = { floor: 2000, top: s.scroll.scrollTop };
    assert.equal(landed.top, destination, mode + ' synchronous host readback');
    assert.equal(s.clock.framesPending, 0, 'official compensation cancels our outstanding animation');
    if (mode === 'motion' || mode === 'spacer') {
      const reads = geometryOperations(s).length;
      s.emit('resize', [{ target: flow }]);
      assert.equal(s.clock.framesPending, 0, 'fold RO must not resurrect competing motion');
      assert.equal(geometryOperations(s).length, reads, 'fold RO performs no layout reads');
    }
    s.clock.step(); assert.equal(s.scroll._top, destination, 'no delayed return to the old floor');
    s.clean(engine); paths++;
  }
  console.log('COUNT: native compensation: cases=' + paths + ' synchronous readback mismatches=0 rebounds=0');
});
test('smooth P0: actual viewport spacer formula remains stable across repeated synchronous fold landings', () => {
  const s = setup(), flow = appendFlow(s), spacer = addSpacer(s); s.scroll._top = 1960;
  spacer.style.setProperty('height', '100px');
  const engine = mountSmoothScroll(s.store, s.env);
  let content = 2500;
  for (let turn = 0; turn < 8; turn++) {
    content += turn % 2 ? -35 : 60;
    s.scroll.scrollHeight = content + 100;
    const clientHeight = s.scroll.clientHeight;
    const target = Math.max(0, content + 100 - clientHeight);
    // use-chat-viewport: setSpacer(max(0, top+client-content)), write top,
    // then scrollMetrics() immediately becomes the new observation/landing.
    const before = Math.max(0, target + clientHeight - content);
    spacer.style.setProperty('height', before + 'px');
    s.scroll.scrollTop = target;
    const metrics = { top: s.scroll.scrollTop, height: s.scroll.clientHeight };
    const after = Math.max(0, metrics.top + metrics.height - content);
    assert.equal(after, 100, 'a delayed setter must never feed a stale top back into the spacer');
    assert.equal(after, before); assert.equal(metrics.top, target);
    s.scroll.scrollHeight = content + after;
    s.clock.step(); assert.equal(s.scroll._top, target);
  }
  s.clean(engine);
  console.log('COUNT: DSH viewport spacer: landings=8 spacer oscillations=0');
});
test('smooth P0: same-stack late flow/spacer creation is consumed before official synchronous write', () => {
  const s = setup(); s.scroll._top = 1960;
  const engine = mountSmoothScroll(s.store, s.env);
  const flow = appendFlow(s), spacer = addSpacer(s); spacer.style.setProperty('height', '60px');
  const local = s.observers.find(value => value.kind === 'mutation' && value.targets.has(s.scroll));
  local.records.push({ type: 'childList', target: s.scroll, addedNodes: [flow, spacer], removedNodes: [] });
  s.scroll.scrollTop = 2000;
  assert.equal(s.scroll.scrollTop, 2000); assert.equal(local.records.length, 0);
  assert(s.observers.some(value => value.kind === 'resize' && value.targets.has(flow)));
  assert.equal(s.clock.framesPending, 0); s.clean(engine);
});
test('smooth P0: 60 native text/Markdown updates perform zero queries, layout reads or RAF requests with RO', () => {
  const s = setup(), flow = appendFlow(s), source = flow.append(new Element(s.operations)); s.scroll._top = 2000;
  const engine = mountSmoothScroll(s.store, s.env), requests = s.clock.frameRequests;
  s.operations.length = 0;
  for (let frame = 0; frame < 60; frame++) {
    const tail = new Element(s.operations);
    s.emit('mutation', [{ type: 'characterData', target: { nodeType: 3, parentElement: source } }, { type: 'childList', target: source, addedNodes: [tail], removedNodes: [] }]);
    s.clock.step();
  }
  assert.equal(queryOperations(s).length, 0); assert.equal(geometryOperations(s).length, 0);
  assert.equal(s.operations.filter(value => value === 'write:scrollTop').length, 0);
  assert.equal(s.clock.frameRequests - requests, 0); assert.equal(s.clock.pending, 0);
  console.log('COUNT: smooth RO native text: cycles=60 document/element queries=0 layout reads=0 RAF=0');
  s.clean(engine);
});
test('smooth P0: no-RO fallback merges 60 native text chunks into one RAF read phase', () => {
  const s = setup(); s.env.ResizeObserver = undefined; s.scroll._top = 2000;
  const flow = appendFlow(s), source = flow.append(new Element(s.operations));
  const engine = mountSmoothScroll(s.store, s.env), before = s.clock.frameRequests;
  s.operations.length = 0;
  for (let chunk = 0; chunk < 60; chunk++) { s.scroll._scrollHeight++; s.emit('mutation', [{ type: 'characterData', target: { nodeType: 3, parentElement: source } }]); }
  assert.equal(s.clock.frameRequests - before, 1); assert.equal(geometryOperations(s).length, 0); assert.equal(queryOperations(s).length, 0);
  s.clock.step(); assert(s.scroll._top > 2000 && s.scroll._top < 2060);
  assert.equal(geometryOperations(s).length, 3); s.clock.drain(); assert.equal(s.scroll._top, 2060);
  console.log('COUNT: smooth noRO: native chunks=60 merged RAF=1 callback reads=0 queries=0');
  s.clean(engine);
});
test('smooth P0: every animation tick reads height/client/top once before its single write, never after', () => {
  const s = setup(), flow = appendFlow(s); s.scroll._top = 1960;
  const engine = mountSmoothScroll(s.store, s.env); s.scroll.scrollTop = 2000;
  let frames = 0, previous = 1960;
  while (s.clock.framesPending && frames < 200) {
    s.operations.length = 0; s.clock.step();
    const reads = geometryOperations(s);
    assert.deepEqual(reads, ['read:scrollHeight', 'read:clientHeight', 'read:scrollTop']);
    const firstWrite = s.operations.indexOf('write:scrollTop');
    assert(firstWrite > s.operations.lastIndexOf('read:scrollTop'));
    assert.equal(s.operations.slice(firstWrite + 1).some(value => value.startsWith('read:')), false, 'no verification read or maximum() after native write');
    assert.equal(s.operations.filter(value => value === 'write:scrollTop').length, 1);
    assert.equal(queryOperations(s).length, 0); assert(s.scroll._top >= previous && s.scroll._top <= 2000);
    previous = s.scroll._top; frames++;
  }
  assert(frames > 3); assert.equal(s.scroll._top, 2000);
  console.log('COUNT: smooth tick order: frames=' + frames + ' reads/frame=3 writes/frame=1 post-write reads=0 queries=0');
  s.clean(engine);
});
test('smooth P0: 60 RO notifications coalesce then resume cached tail follow after an idle frame', () => {
  const s = setup(), flow = appendFlow(s); s.scroll._top = 2000;
  const engine = mountSmoothScroll(s.store, s.env), requests = s.clock.frameRequests;
  s.operations.length = 0;
  for (let notice = 0; notice < 60; notice++) { s.scroll._scrollHeight++; s.emit('resize', [{ target: flow }]); }
  assert.equal(s.clock.frameRequests - requests, 1); assert.equal(geometryOperations(s).length, 0); assert.equal(queryOperations(s).length, 0);
  s.clock.step(); assert(s.scroll._top > 2000 && s.scroll._top < 2060); s.clock.drain(); assert.equal(s.scroll._top, 2060);
  s.scroll.scrollHeight += 30; s.operations.length = 0; s.emit('resize', [{ target: flow }]);
  assert.equal(geometryOperations(s).length, 0); s.clock.drain(); assert.equal(s.scroll._top, 2090);
  assert.equal(queryOperations(s).length, 0);
  console.log('COUNT: smooth RO follow: notices=60 initial RAF=1 synchronous reads=0 queries=0 idle resume=pass');
  s.clean(engine);
});
test('smooth P0: 60 delivered flow shrink/equal heights update only the cache with no RAF or metrics', () => {
  for (const mode of ['shrink', 'unchanged']) {
    const s = setup(), flow = appendFlow(s); s.scroll._top = 2000;
    const engine = mountSmoothScroll(s.store, s.env);
    s.emit('resize', [{ target: flow, contentRect: { height: 2000 } }]); s.clock.drain();
    const requests = s.clock.frameRequests;
    s.operations.length = 0;
    let height = 2000;
    for (let notice = 0; notice < 60; notice++) {
      if (mode === 'shrink') height -= 10;
      s.emit('resize', [{ target: flow, contentRect: { height } }]);
      s.clock.step();
    }
    assert.equal(s.clock.frameRequests - requests, 0);
    assert.equal(s.clock.framesPending, 0); assert.equal(geometryOperations(s).length, 0);
    assert.equal(queryOperations(s).length, 0);
    assert.equal(s.operations.filter(value => value === 'write:scrollTop').length, 0);
    console.log('COUNT: smooth flow RO ' + mode + ': notices=60 RAF=0 layout reads=0 queries=0 writes=0');
    // The shrink cache must advance downward too; a one-pixel increase from
    // the new smaller baseline is still genuine growth, not another collapse.
    s.scroll._scrollHeight++;
    s.emit('resize', [{ target: flow, contentRect: { height: height + 1 } }]);
    assert.equal(s.clock.frameRequests - requests, 1);
    assert.equal(geometryOperations(s).length, 0); assert.equal(queryOperations(s).length, 0);
    s.clock.drain(); assert.equal(s.scroll._top, 2001);
    s.clean(engine);
  }
});
test('smooth P0: scroller resize, mixed entries and missing sizes preserve the growth fallback', () => {
  const s = setup(), flow = appendFlow(s); s.scroll._top = 2000;
  const engine = mountSmoothScroll(s.store, s.env);
  s.emit('resize', [{ target: flow, contentRect: { height: 2000 } }]); s.clock.drain();
  for (const entries of [
    [], [{ target: flow }], [{ target: flow, contentRect: { height: 0 } }],
    [{ target: s.scroll, contentRect: { height: 600 } }],
    [{ target: flow, contentRect: { height: 2000 } }, { target: s.scroll, contentRect: { height: 500 } }],
  ]) {
    s.operations.length = 0;
    const requests = s.clock.frameRequests;
    s.scroll._scrollHeight++;
    s.emit('resize', entries);
    assert.equal(s.clock.frameRequests - requests, 1, 'real scroller/fallback resize still wakes following');
    assert.equal(geometryOperations(s).length, 0); assert.equal(queryOperations(s).length, 0);
    s.clock.drain(); assert.equal(s.scroll._top, s.scroll._scrollHeight - s.scroll._clientHeight);
  }
  // Explicitly known shrink must not suppress a scroller entry in that batch.
  const requests = s.clock.frameRequests;
  s.operations.length = 0; s.scroll._scrollHeight++;
  s.emit('resize', [{ target: flow, contentRect: { height: 1900 } }, { target: s.scroll, contentRect: { height: 600 } }]);
  assert.equal(s.clock.frameRequests - requests, 1);
  assert.equal(geometryOperations(s).length, 0);
  s.clock.drain(); assert.equal(s.scroll._top, s.scroll._scrollHeight - s.scroll._clientHeight);
  s.clean(engine);
});
test('smooth P0: downward nonmax tail requests are monotonic and upward/instant compensation never inherits max', () => {
  const s = setup(), flow = appendFlow(s); s.scroll._top = 1940;
  const engine = mountSmoothScroll(s.store, s.env); s.scroll.scrollTop = 1980;
  let previous = 1940;
  while (s.clock.framesPending) { s.clock.step(); assert(s.scroll._top >= previous && s.scroll._top <= 1980); previous = s.scroll._top; }
  assert.equal(s.scroll._top, 1980);
  s.scroll.scrollTop = 1900; assert.equal(s.scroll.scrollTop, 1900); s.emit('resize', [{ target: flow }]); s.clock.drain(); assert.equal(s.scroll._top, 1900);
  s.scroll.scrollTo({ top: 2000, behavior: 'instant' }); assert.equal(s.scroll.scrollTop, 2000); assert.equal(s.clock.framesPending, 0);
  s.clean(engine);
});

test('recycle: defaults on, exact MIT namespace, zero-height/focus/selection/streaming protections and batches', () => {
  const s = setup({ turnRecycleMinutes: 0, turnRecycleKeepTurns: 1 }), nodes = s.turns(10);
  nodes[1].height = 0; nodes[2].height = NaN;
  s.doc.activeElement = nodes[3].append(new Element(s.operations));
  s.doc.selection = { isCollapsed: false, anchorNode: {}, focusNode: {}, rangeCount: 1, getRangeAt: () => ({ intersectsNode: node => node === nodes[4] }) };
  nodes[5].attrs.set('data-streaming', ''); nodes[6].append(new Element(s.operations)).attrs.set('data-streaming', '');
  nodes[7].top = 50;
  s.operations.length = 0;
  const engine = mountTurnRecycle(s.store, s.env);
  assertBatched(s.operations);
  assert.deepEqual(nodes.map(node => node.getAttribute('data-mx-turn-skip')), ['1', null, null, null, null, null, null, null, '1', null]);
  assert.equal(nodes[0].style.getPropertyValue('--mx-turn-h'), '300px');
  assert.deepEqual([...nodes[0].style.values.keys()].sort(), ['--mx-turn-h', 'contain-intrinsic-size', 'content-visibility']);
  assert.equal(s.scroll.children.length, 10, 'turn DOM is retained'); s.clean(engine);
});
test('recycle: immediate settings/disable/dispose restore exact priorities and pre-existing markers', () => {
  const s = setup({ turnRecycleMinutes: 0, turnRecycleKeepTurns: 1 }), nodes = s.turns(4);
  nodes[0].style.setProperty('--mx-turn-h', '77px', 'important'); nodes[0].style.setProperty('contain-intrinsic-size', 'auto 77px', 'important');
  nodes[0].style.setProperty('content-visibility', 'auto', 'important'); nodes[0].attrs.set('data-mx-turn-skip', 'previous');
  const styles = nodes.map(node => node.style.snapshot()), attrs = nodes.map(node => [...node.attrs]);
  const engine = mountTurnRecycle(s.store, s.env);
  assert.equal(nodes[0].getAttribute('data-mx-turn-skip'), '1');
  s.store.set({ turnRecycleKeepTurns: 4 }); assert.equal(nodes[0].getAttribute('data-mx-turn-skip'), 'previous', 'keep changes are synchronous');
  s.store.set({ turnRecycleKeepTurns: 1 }); assert.equal(nodes[0].getAttribute('data-mx-turn-skip'), '1');
  s.store.set({ turnRecycleEnabled: false });
  nodes.forEach((node, index) => { assert.deepEqual(node.style.snapshot(), styles[index]); assert.deepEqual([...node.attrs], attrs[index]); });
  assert.equal(s.scroll.count + s.doc.count + s.win.count, 0); assert.equal(s.clock.pending, 0);
  s.store.set({ turnRecycleEnabled: true }); assert.equal(nodes[0].getAttribute('data-mx-turn-skip'), '1');
  s.clean(engine); nodes.forEach((node, index) => { assert.deepEqual(node.style.snapshot(), styles[index]); assert.deepEqual([...node.attrs], attrs[index]); });
});
test('both modules: initial disabled settings never install hooks or rendering changes', () => {
  for (const mount of [mountSmoothScroll, mountTurnRecycle]) {
    const s = setup({ smoothScrollEnabled: false, turnRecycleEnabled: false }), nodes = s.turns(3);
    s.operations.length = 0;
    const engine = mount(s.store, s.env);
    assert.equal(Object.hasOwn(s.scroll, 'scrollTop'), false);
    assert.equal(s.scroll.count + s.doc.count + s.win.count, 0);
    assert.equal(s.observers.length, 0); assert.equal(s.operations.length, 0);
    assert.ok(nodes.every(node => !node.hasAttribute('data-mx-turn-skip'))); s.clean(engine);
  }
});
test('recycle: all roots are measured before any writes and ancestor streaming stays rendered', () => {
  const s = setup({ turnRecycleMinutes: 0, turnRecycleKeepTurns: 1 }), nodes = s.turns(3);
  const other = new Scroll(s.operations);
  const secondNodes = [0, 1, 2].map(index => { const node = other.append(new Element(s.operations)); node.attrs.set('data-turn-id', String(index)); return node; });
  s.doc.roots.push(other); s.operations.length = 0;
  const engine = mountTurnRecycle(s.store, s.env); assertBatched(s.operations);
  assert.equal(secondNodes[0].getAttribute('data-mx-turn-skip'), '1');
  s.scroll.attrs.set('data-streaming', ''); s.emit('mutation', [{ target: s.scroll }]);
  s.operations.length = 0; s.clock.step(); assertBatched(s.operations);
  assert.ok(nodes.every(node => !node.hasAttribute('data-mx-turn-skip')));
  s.clean(engine); assert.equal(other.count, 0); assert.ok(secondNodes.every(node => !node.hasAttribute('data-mx-turn-skip')));
});
test('recycle: default five-minute warmth and intersection heat', () => {
  const s = setup({ turnRecycleKeepTurns: 1 }), nodes = s.turns(6), engine = mountTurnRecycle(s.store, s.env);
  assert.equal(nodes[0].hasAttribute('data-mx-turn-skip'), false);
  s.clock.step(299999); assert.equal(nodes[0].hasAttribute('data-mx-turn-skip'), false);
  s.clock.step(1); assert.equal(nodes[0].getAttribute('data-mx-turn-skip'), '1');
  s.emit('intersection', [{ target: nodes[0], isIntersecting: true }]); s.clock.drain(); assert.equal(nodes[0].hasAttribute('data-mx-turn-skip'), false);
  s.emit('intersection', [{ target: nodes[0], isIntersecting: false }]); s.clock.step(299999); assert.equal(nodes[0].hasAttribute('data-mx-turn-skip'), false);
  s.clock.step(1); assert.equal(nodes[0].getAttribute('data-mx-turn-skip'), '1'); s.clean(engine);
});
test('recycle: hidden content mutation restores, remeasures and re-hides without a stale placeholder', () => {
  const s = setup({ turnRecycleMinutes: 0, turnRecycleKeepTurns: 1 }), nodes = s.turns(3), engine = mountTurnRecycle(s.store, s.env);
  nodes[0].height = 540; s.emit('mutation', [{ target: { nodeType: 3, parentElement: nodes[0] } }]);
  s.operations.length = 0; s.clock.step();
  assert.equal(nodes[0].hasAttribute('data-mx-turn-skip'), false, 'hidden mutation must render once before remeasurement');
  assertBatched(s.operations);
  s.operations.length = 0; s.clock.step(); assertBatched(s.operations);
  assert.equal(nodes[0].style.getPropertyValue('--mx-turn-h'), '540px'); s.clean(engine);
});
test('recycle: existing CSS contract preserves measured border-box height', () => {
  const rule = featureStyles.match(/html\[data-dsh-matrix\] \[data-mx-turn-skip="1"\]\s*\{([^}]+)\}/)?.[1] ?? '';
  assert.match(rule, /box-sizing:\s*border-box/);
  assert.match(rule, /(?:^|\n)\s*height:\s*var\(--mx-turn-h/);
  assert.match(rule, /min-height:\s*var\(--mx-turn-h/);
  const s = setup({ turnRecycleMinutes: 0, turnRecycleKeepTurns: 1 }), nodes = s.turns(3);
  const before = nodes[0].getBoundingClientRect().height, engine = mountTurnRecycle(s.store, s.env);
  assert.equal(nodes[0].getBoundingClientRect().height, before);
  assert.equal(nodes[0].style.getPropertyValue('--mx-turn-h'), '300px'); s.clean(engine);
});
test('recycle: width changes and retired hidden nodes restore before the next measurement batch', () => {
  const s = setup({ turnRecycleMinutes: 0, turnRecycleKeepTurns: 1 }), nodes = s.turns(4), engine = mountTurnRecycle(s.store, s.env);
  s.scroll.width = 700; nodes[0].height = 450;
  s.emit('resize', [{ target: s.scroll }]); s.operations.length = 0; s.clock.step(); assertBatched(s.operations);
  assert.equal(nodes[0].hasAttribute('data-mx-turn-skip'), false);
  s.operations.length = 0; s.clock.step(); assertBatched(s.operations); assert.equal(nodes[0].style.getPropertyValue('--mx-turn-h'), '450px');
  s.scroll.children = nodes.slice(1); nodes[0].parentElement = null;
  s.emit('mutation', [{ target: s.scroll }]); s.operations.length = 0; s.clock.step(); assertBatched(s.operations);
  assert.equal(nodes[0].hasAttribute('data-mx-turn-skip'), false); assert.deepEqual(nodes[0].style.snapshot(), []);
  s.clock.drain(); const oldCallbacks = s.observers.map(item => item.callback); s.clean(engine);
  oldCallbacks.forEach(callback => callback([])); assert.equal(s.clock.pending, 0);
});
test('recycle: real native content changes restore and remeasure a retired turn', () => {
  const s = setup({ turnRecycleMinutes: 0, turnRecycleKeepTurns: 1 }), nodes = s.turns(3);
  const source = nodes[0].append(new Element(s.operations));
  const engine = mountTurnRecycle(s.store, s.env);
  for (let update = 0; update < 2; update++) {
    nodes[0].height += 100;
    const requests = s.clock.frameRequests;
    s.emit('mutation', [{ type: 'characterData', target: { nodeType: 3, parentElement: source } }]);
    assert.equal(s.clock.frameRequests - requests, 1, 'one relevant native content batch is scheduled');
    s.operations.length = 0; s.clock.step(); assertBatched(s.operations);
    assert.equal(nodes[0].hasAttribute('data-mx-turn-skip'), false, 'retired source must first be rendered');
    s.operations.length = 0; s.clock.step(); assertBatched(s.operations);
    assert.equal(nodes[0].style.getPropertyValue('--mx-turn-h'), nodes[0].height + 'px');
  }
  s.clean(engine);
});
test('recycle: external React native flow/content/turn removal is observed and cleaned up', () => {
  const s = setup({ turnRecycleMinutes: 0, turnRecycleKeepTurns: 1 }), nodes = s.turns(4);
  const flow = new Element(s.operations); flow.attrs.set('data-chat-flow', '');
  s.scroll.children = []; s.scroll.append(flow); for (const node of nodes) flow.append(node);
  const source = nodes[0].append(new Element(s.operations));
  const engine = mountTurnRecycle(s.store, s.env);
  nodes[0].children = []; source.parentElement = null; nodes[0].height = 420;
  const requests = s.clock.frameRequests;
  s.emit('mutation', [{ type: 'childList', target: nodes[0], addedNodes: [], removedNodes: [source] }]);
  assert.equal(s.clock.frameRequests - requests, 1, 'React removed a real native content wrapper');
  s.clock.drain(); assert.equal(nodes[0].style.getPropertyValue('--mx-turn-h'), '420px');
  flow.children = nodes.slice(1); nodes[0].parentElement = null;
  const beforeRemoval = s.clock.frameRequests;
  s.emit('mutation', [{ type: 'childList', target: flow, addedNodes: [], removedNodes: [nodes[0]] }]);
  assert.equal(s.clock.frameRequests - beforeRemoval, 1);
  s.clock.drain(); assert.equal(nodes[0].hasAttribute('data-mx-turn-skip'), false);
  assert.deepEqual(nodes[0].style.snapshot(), []);
  const added = flow.append(new Element(s.operations)); added.attrs.set('data-turn-id', 'new-react-turn');
  const beforeAddition = s.clock.frameRequests;
  s.emit('mutation', [{ type: 'childList', target: flow, addedNodes: [added], removedNodes: [] }]);
  assert.equal(s.clock.frameRequests - beforeAddition, 1);
  s.clock.drain();
  assert(s.observers.some(observer => observer.kind === 'resize' && observer.targets.has(added)));
  assert.equal(added.hasAttribute('data-mx-turn-skip'), false, 'new real tail remains rendered');
  s.clean(engine);
});
test('recycle: stale prior-generation mutation callbacks cannot wake a newly enabled recycler', () => {
  const s = setup({ turnRecycleMinutes: 0, turnRecycleKeepTurns: 1 }), nodes = s.turns(3);
  const engine = mountTurnRecycle(s.store, s.env);
  const old = s.observers.find(observer => observer.kind === 'mutation').callback;
  s.store.set({ turnRecycleEnabled: false }); s.store.set({ turnRecycleEnabled: true });
  const requests = s.clock.frameRequests;
  old([{ type: 'childList', target: nodes[0], addedNodes: [new Element(s.operations)], removedNodes: [] }]);
  assert.equal(s.clock.frameRequests - requests, 0);
  assert.equal(nodes[0].getAttribute('data-mx-turn-skip'), '1', 'positive source is retired, not a rendered latest-turn text update');
  s.emit('mutation', [{ type: 'characterData', target: { nodeType: 3, parentElement: nodes[0] } }]);
  assert.equal(s.clock.frameRequests - requests, 1, 'current-generation retired-source changes schedule restoration');
  s.clock.drain(); s.clean(engine);
});

assert.equal(failures.length, 0, failures.join('\n'));
console.log('OK: ' + checks + ' scroll/recycle audit cases passed.');
