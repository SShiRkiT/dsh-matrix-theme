/** Deterministic public-DOM engine tests, using Node built-ins only. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let registration;
vm.runInNewContext(fs.readFileSync(path.join(root, 'lib/client.js'), 'utf8'), {
  window: { __ModuleLoader__: { load: value => { registration = value; } } }, console,
});
const { INTERNALS: api } = registration.factory(name => { throw new Error('unexpected require ' + name); });
assert.equal(typeof api.mountThinkPreview, 'function', 'native reasoning disclosure remains exported');
assert.equal(typeof api.mountToolDisclosure, 'function', 'native tool disclosure remains exported');
class Events {
  events = new Map();
  addEventListener(name, callback) {
    if (!this.events.has(name)) this.events.set(name, new Set());
    this.events.get(name).add(callback);
  }
  removeEventListener(name, callback) {
    this.events.get(name)?.delete(callback);
    if (!this.events.get(name)?.size) this.events.delete(name);
  }
  fire(name, event = {}) { for (const callback of [...(this.events.get(name) ?? [])]) callback({ target: this, ...event }); }
}
class Style {
  values = new Map();
  getPropertyValue(name) { return this.values.get(name)?.value ?? ''; }
  getPropertyPriority(name) { return this.values.get(name)?.priority ?? ''; }
  setProperty(name, value, priority = '') { this.values.set(name, { value, priority }); }
  removeProperty(name) { this.values.delete(name); }
}
function makeClock() {
  let time = 0, id = 0;
  const frames = new Map(), timers = new Map();
  const clock = {
    now: () => time,
    requestAnimationFrame: callback => { frames.set(++id, callback); return id; },
    cancelAnimationFrame: key => frames.delete(key),
    setTimeout: (callback, delay) => { timers.set(++id, { callback, due: time + delay }); return id; },
    clearTimeout: key => timers.delete(key),
    step(ms = 16) {
      time += ms;
      const ready = [...timers].filter(([, timer]) => timer.due <= time);
      for (const [key, timer] of ready) { timers.delete(key); timer.callback(); }
      const callbacks = [...frames.values()]; frames.clear(); callbacks.forEach(callback => callback(time));
    },
    drain() { for (let i = 0; frames.size && i < 2000; i++) clock.step(); assert.equal(frames.size, 0); },
    get pending() { return frames.size + timers.size; },
    get framesPending() { return frames.size; },
  };
  return clock;
}
class Observer {
  static instances = [];
  constructor(callback, options) { this.callback = callback; this.options = options; this.targets = new Set(); this.active = true; Observer.instances.push(this); }
  observe(target) { this.targets.add(target); }
  unobserve(target) { this.targets.delete(target); }
  disconnect() { this.targets.clear(); this.active = false; }
}
class Scroll extends Events {
  style = new Style();
  scrollHeight = 2600;
  clientHeight = 600;
  scrollLeft = 0;
  _top = 0;
  turns = [];
  get scrollTop() { return this._top; }
  set scrollTop(value) { this._top = Math.max(0, Math.min(this.scrollHeight - this.clientHeight, value)); }
  scrollTo(_x, y) { this.scrollTop = y; }
  scrollBy(_x, y) { this.scrollTop += y; }
  querySelectorAll() { return this.turns; }
  contains(node) { return node === this || this.turns.some(turn => turn.contains(node)); }
  getBoundingClientRect() { return { top: 0, bottom: 600, width: 800, height: 600 }; }
}
const emptyStorage = { getItem: () => null, setItem() {} };
function environment(scroll, clock) {
  const doc = new Events(), win = new Events();
  Object.assign(doc, { documentElement: {}, body: {}, activeElement: null,
    querySelectorAll: selector => selector === '[data-conversation-scroll]' ? [scroll] : [],
    getSelection: () => ({ isCollapsed: true }),
  });
  win.document = doc;
  return { ...clock, document: doc, window: win, MutationObserver: Observer, IntersectionObserver: Observer, ResizeObserver: Observer };
}
// Only genuine downward tail motion is paced. Official upward/instant/fold
// compensation must land before DSH immediately reads scrollTop back.
{
  const scroll = new Scroll(), clock = makeClock(), env = environment(scroll, clock);
  const flowFlags = new Set(['data-chat-flow']);
  const flow = { nodeType: 1, children: [], parentElement: scroll, hasAttribute: name => flowFlags.has(name) };
  const spacer = { nodeType: 1, children: [], parentElement: scroll, style: new Style(), hasAttribute: name => name === 'data-chat-turn-spacer' };
  scroll.children = [flow, spacer];
  scroll.style.setProperty('overflow-anchor', 'auto', 'important');
  const nativeTo = scroll.scrollTo, nativeBy = scroll.scrollBy;
  const store = api.createMatrixStore({ storage: emptyStorage, eventTarget: null });
  const engine = api.mountSmoothScroll(store, env);
  assert.equal(Object.hasOwn(scroll, 'scrollTop'), true);
  assert.notEqual(scroll.scrollTo, nativeTo);
  scroll.scrollTop = 2000;
  assert.equal(scroll._top, 0, 'host writes must be paced');
  clock.step(); assert.ok(scroll._top > 0 && scroll._top < 800);
  clock.drain(); assert.equal(scroll._top, 2000);
  scroll.fire('wheel', { deltaY: -100 });
  scroll._top = 800; scroll.fire('scroll');
  scroll.scrollTop = 2000; clock.step(100);
  assert.equal(scroll._top, 800, 'streaming writes must not steal upward reading');
  clock.step(700);
  scroll.scrollTo({ top: 2000 }); clock.drain();
  assert.equal(scroll._top, 800, 'host scrollTo must not resume a reader-held scroller after TTL');
  scroll.fire('wheel', { deltaY: -100 });
  scroll._top = 800; scroll.fire('scroll');
  scroll._top = 1980; scroll.fire('scroll');
  assert.equal(scroll._top, 1980, 'returning within 45px starts smooth follow without a hard jump');
  clock.step(); assert.ok(scroll._top > 1980 && scroll._top < 2000);
  clock.drain(); assert.equal(scroll._top, 2000);
  scroll.scrollTop = 1900; assert.equal(scroll.scrollTop, 1900, 'upward official anchor is synchronously readable, not rewritten to max');
  assert.equal(clock.framesPending, 0);
  scroll.scrollTo({ top: 2000, behavior: 'instant' }); assert.equal(scroll.scrollTop, 2000); assert.equal(clock.framesPending, 0);
  scroll.scrollTop = 1900; flowFlags.add('data-chat-motion');
  scroll.scrollTop = 1990; assert.equal(scroll.scrollTop, 1990, 'fold-motion compensation stays native');
  flowFlags.delete('data-chat-motion'); spacer.style.setProperty('height', '50px');
  scroll.scrollTop = 2000; assert.equal(scroll.scrollTop, 2000, 'positive inline spacer makes native host readback exact');
  assert.equal(clock.framesPending, 0);
  store.setSettings({ smoothScrollEnabled: false });
  assert.equal(Object.hasOwn(scroll, 'scrollTop'), false);
  assert.equal(scroll.scrollTo, nativeTo); assert.equal(scroll.scrollBy, nativeBy);
  assert.equal(scroll.style.getPropertyValue('overflow-anchor'), 'auto');
  assert.equal(scroll.style.getPropertyPriority('overflow-anchor'), 'important');
  assert.equal(scroll.events.size, 0); assert.equal(env.document.events.size, 0);
  store.setSettings({ smoothScrollEnabled: true });
  assert.equal(Object.hasOwn(scroll, 'scrollTop'), true);
  engine.dispose(); engine.dispose(); store.dispose();
  assert.equal(Object.hasOwn(scroll, 'scrollTop'), false);
  assert.equal(scroll.events.size, 0); assert.equal(env.document.events.size, 0); assert.equal(clock.pending, 0);
}
// recycle preserves DOM, reads all rectangles before writing, protects active content.
{
  const scroll = new Scroll(), clock = makeClock(), env = environment(scroll, clock);
  const operations = [];
  class Turn {
    constructor(index) { this.index = index; this.parentElement = scroll; this.style = new Style(); this.attributes = new Map(); this.focus = {}; this.streaming = false; }
    contains(node) { return node === this || node === this.focus; }
    closest(selector) { return selector === '[data-conversation-scroll]' ? scroll : null; }
    matches() { return true; }
    querySelector(selector) { return selector.includes('[data-streaming]') && this.streaming ? {} : null; }
    querySelectorAll() { return []; }
    hasAttribute(name) { return (name === 'data-streaming' && this.streaming) || this.attributes.has(name); }
    getAttribute(name) { return name === 'data-streaming' && this.streaming ? '' : (this.attributes.get(name) ?? null); }
    setAttribute(name, value) { operations.push('write'); this.attributes.set(name, value); }
    removeAttribute(name) { operations.push('write'); this.attributes.delete(name); }
    getBoundingClientRect() { operations.push('read'); return { top: -6000 + this.index * 300, bottom: -5700 + this.index * 300, height: 300, width: 800 }; }
  }
  scroll.turns = Array.from({ length: 8 }, (_, index) => new Turn(index));
  const store = api.createMatrixStore({ storage: emptyStorage, eventTarget: null });
  store.setSettings({ turnRecycleMinutes: 0, turnRecycleKeepTurns: 2 });
  const engine = api.mountTurnRecycle(store, env);
  assert.equal(scroll.turns.length, 8);
  assert.ok(scroll.turns.slice(0, 6).every(turn => turn.getAttribute('data-mx-turn-skip') === '1'));
  assert.ok(scroll.turns.slice(6).every(turn => !turn.hasAttribute('data-mx-turn-skip')));
  assert.equal(scroll.turns[0].style.getPropertyValue('--mx-turn-h'), '300px');
  assert.ok(operations.lastIndexOf('read') < operations.indexOf('write'), 'measurements must precede all writes');
  assert.ok(Observer.instances.some(observer => observer.options?.rootMargin === '600px 0px 600px 0px'));
  env.document.activeElement = scroll.turns[0].focus;
  env.document.fire('focusin'); clock.drain();
  assert.equal(scroll.turns[0].hasAttribute('data-mx-turn-skip'), false);
  scroll.turns[1].streaming = true;
  store.setSettings({ turnRecycleKeepTurns: 3 });
  assert.equal(scroll.turns[1].hasAttribute('data-mx-turn-skip'), false);
  assert.equal(scroll.turns[5].hasAttribute('data-mx-turn-skip'), false);
  store.setSettings({ turnRecycleEnabled: false });
  assert.ok(scroll.turns.every(turn => !turn.hasAttribute('data-mx-turn-skip') && turn.style.values.size === 0));
  assert.equal(scroll.events.size, 0); assert.equal(env.document.events.size, 0); assert.equal(env.window.events.size, 0);
  engine.dispose(); store.dispose(); assert.equal(clock.pending, 0);
}
// Native entry integration keeps theme, slots, locale, disclosure controls and
// scroll/recycle engines in one effect lifetime; source Markdown stays host-owned.
{
  const clock = makeClock(), document = new Events(), browserWindow = new Events();
  const attributes = new Map(), styles = new Set(), slots = new Map(), released = new Set();
  const html = {
    getAttribute: name => attributes.get(name) ?? null,
    setAttribute: (name, value) => attributes.set(name, value), removeAttribute: name => attributes.delete(name),
  };
  Object.assign(document, {
    documentElement: html, body: {}, querySelector: () => null, querySelectorAll: () => [],
    createElement: () => ({ dataset: {}, textContent: '', remove() { styles.delete(this); } }),
    head: { append: node => styles.add(node) },
  });
  const memory = new Map([['dsh-matrix:settings:v1', JSON.stringify({ startupSidebar: 'collapsed',
    cursorEnabled: false, thinkEnabled: false, smoothScrollEnabled: false, turnRecycleEnabled: false })]]);
  browserWindow.localStorage = { getItem: key => memory.get(key) ?? null, setItem: (key, value) => memory.set(key, value) };
  let entryRegistration, dispose, toggles = 0;
  browserWindow.__ModuleLoader__ = { load: value => { entryRegistration = value; } };
  vm.runInNewContext(fs.readFileSync(path.join(root, 'lib/client.js'), 'utf8'), {
    window: browserWindow, document, console, MutationObserver: Observer,
    requestAnimationFrame: clock.requestAnimationFrame, cancelAnimationFrame: clock.cancelAnimationFrame,
  });
  const host = {
    react: { Component: class {} }, 'react-dom': { createPortal() {} },
    'react/jsx-runtime': { jsx() {}, jsxs() {} },
  };
  const entry = entryRegistration.factory(name => { assert.ok(name in host); return host[name]; });
  const ctx = {
    effect(callback) { dispose = callback(); },
    inject(_services, callback) { return callback(ctx); },
    on(name) { assert.equal(name, 'theme/change'); return () => released.add('theme listener'); },
    theme: {
      getTheme: () => ({ preference: 'dark', active: { colorScheme: 'dark' } }),
      overrideTokens(name, tokens) { assert.equal(name, 'dsh-matrix-theme'); assert.equal(Object.keys(tokens).length, 117); return () => released.add('tokens'); },
    },
    locale: { register(namespace, dictionary) { assert.equal(namespace, 'settings.matrix'); assert.ok(dictionary.zh['history.title']); return () => released.add('locale'); } },
    layout: { toggleSidebar() { toggles++; } },
    slots: {
      inject(_name, callback) { return callback(); },
      register(options, component) { slots.set(options.id, component); return () => slots.delete(options.id); },
    },
  };
  entry.apply(ctx);
  assert.equal(toggles, 1); assert.equal(styles.size, 2); assert.equal(slots.size, 2);
  assert.equal(attributes.get('data-dsh-sidebar-collapse'), 'rail');
  assert.equal(attributes.has('data-dsh-matrix'), true);
  assert.equal(Object.prototype.toString.call(entry), '[object Module]');
  dispose();
  assert.equal(styles.size, 0); assert.equal(slots.size, 0); assert.equal(attributes.size, 0);
  assert.deepEqual([...released].sort(), ['locale', 'theme listener', 'tokens']);
  assert.equal(browserWindow.events.size, 0); assert.equal(document.events.size, 0); assert.equal(clock.pending, 0);
}
console.log('OK: smooth-scroll intent/restoration, recycle batch/protection, and complete entry effect cleanup.');
