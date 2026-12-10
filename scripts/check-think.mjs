// SPDX-License-Identifier: MIT
// Pure-native ReasoningRow ownership, lifecycle, input safety and cost contracts.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

const source = await readFile(new URL('../src/modules/think-preview.js', import.meta.url), 'utf8');
const featureCSS = await readFile(new URL('../src/styles/features.css', import.meta.url), 'utf8');
const module = { exports: {} };
vm.runInNewContext(source, { module }, { filename: 'src/modules/think-preview.js' });
assert.deepEqual(Object.keys(module.exports).sort(), ['mountThinkPreview']);
const { mountThinkPreview } = module.exports;
let passed = 0;
function check(name, run) { run(); console.log('ok ' + (++passed) + ' - ' + name); }

class Style {
  values = new Map();
  writes = new Map();
  get opacity() { return this.getPropertyValue('opacity'); }
  set opacity(value) { this.setProperty('opacity', value); }
  get cssText() {
    return [...this.values].map(([key, [value, priority]]) => key + ':' + value + (priority ? ' !important' : '') + ';').join('');
  }
  set cssText(text) {
    this.values.clear();
    for (const declaration of text.split(';')) {
      const colon = declaration.indexOf(':');
      if (colon < 1) continue;
      const value = declaration.slice(colon + 1).trim();
      this.setProperty(declaration.slice(0, colon).trim(), value.replace(/\s*!important$/, ''), value.endsWith('!important') ? 'important' : '');
    }
  }
  setProperty(key, value, priority = '') {
    this.writes.set(key, (this.writes.get(key) ?? 0) + 1);
    if (String(value) === '') { this.removeProperty(key); return; }
    if (key === 'overflow') {
      // Real CSSOM shorthand replaces both axes, including their priorities.
      // A Map containing an unrelated "overflow" key would miss this regression.
      const [x, y = x] = String(value).trim().split(/\s+/);
      this.values.set('overflow-x', [x, priority]);
      this.values.set('overflow-y', [y, priority]);
    } else this.values.set(key, [String(value), priority]);
  }
  getPropertyValue(key) {
    if (key === 'overflow') {
      const x = this.values.get('overflow-x'), y = this.values.get('overflow-y');
      if (!x || !y || x[1] !== y[1]) return '';
      return x[0] === y[0] ? x[0] : x[0] + ' ' + y[0];
    }
    return this.values.get(key)?.[0] ?? '';
  }
  getPropertyPriority(key) {
    if (key === 'overflow') {
      const x = this.values.get('overflow-x'), y = this.values.get('overflow-y');
      return x && y && x[1] === y[1] ? x[1] : '';
    }
    return this.values.get(key)?.[1] ?? '';
  }
  removeProperty(key) {
    const previous = this.getPropertyValue(key);
    if (key === 'overflow') {
      this.values.delete('overflow-x');
      this.values.delete('overflow-y');
    } else this.values.delete(key);
    return previous;
  }
}

function splitSelectorList(text) {
  const parts = [];
  let start = 0, depth = 0, quote = '';
  for (let index = 0; index < text.length; index++) {
    const char = text[index];
    if (quote) { if (char === quote) quote = ''; continue; }
    if (char === '"' || char === "'") { quote = char; continue; }
    if (char === '(' || char === '[') depth++;
    else if (char === ')' || char === ']') depth--;
    else if (char === ',' && depth === 0) { parts.push(text.slice(start, index).trim()); start = index + 1; }
  }
  parts.push(text.slice(start).trim());
  return parts;
}

// Query scope is the owner, not each descendant visited by querySelectorAll.
function selectorChain(text) {
  const parts = [];
  let token = '', depth = 0, quote = '', relation = null;
  const flush = () => {
    if (!token.trim()) return;
    parts.push({ selector: token.trim(), relation: parts.length ? relation || ' ' : null });
    token = ''; relation = null;
  };
  for (const char of text.trim()) {
    if (quote) { token += char; if (char === quote) quote = ''; continue; }
    if (char === '"' || char === "'") { quote = char; token += char; continue; }
    if (char === '(' || char === '[') depth++;
    else if (char === ')' || char === ']') depth--;
    if (depth === 0 && /[>+~]/.test(char)) { flush(); relation = char; }
    else if (depth === 0 && /\s/.test(char)) { flush(); relation ||= ' '; }
    else token += char;
  }
  flush();
  return parts;
}

function createHarness(settings = {}) {
  const observers = [];
  const pending = new Map();
  const timers = new Map();
  const timerHistory = [];
  let nextTimer = 0;
  let nextFrame = 0;
  let allocations = 0;
  let fontReads = 0;
  let time = 0;
  let doc;
  const reactCommits = [];

  class Node {
    constructor(type) { allocations++; this.nodeType = type; this.childNodes = []; this.parentNode = null; }
    get parentElement() { return this.parentNode?.nodeType === 1 ? this.parentNode : null; }
    get firstChild() { return this.childNodes[0] ?? null; }
    get lastChild() { return this.childNodes.at(-1) ?? null; }
    get isConnected() {
      let node = this;
      while (node.parentNode) node = node.parentNode;
      return node === doc.documentElement;
    }
    get nextSibling() {
      const siblings = this.parentNode?.childNodes ?? [];
      return siblings[siblings.indexOf(this) + 1] ?? null;
    }
    get previousSibling() {
      const siblings = this.parentNode?.childNodes ?? [];
      return siblings[siblings.indexOf(this) - 1] ?? null;
    }
    get previousElementSibling() {
      let node = this.previousSibling;
      while (node && node.nodeType !== 1) node = node.previousSibling;
      return node;
    }
    get nextElementSibling() {
      let node = this.nextSibling;
      while (node && node.nodeType !== 1) node = node.nextSibling;
      return node;
    }
    appendChild(node) {
      if (node.nodeType === 11) {
        for (const child of [...node.childNodes]) this.appendChild(child);
        return node;
      }
      node.remove();
      node.parentNode = this;
      this.childNodes.push(node);
      return node;
    }
    insertBefore(node, before) {
      if (!before) return this.appendChild(node);
      assert(this.childNodes.includes(before));
      if (node === before) return node;
      if (node.nodeType === 11) {
        for (const child of [...node.childNodes]) this.insertBefore(child, before);
        return node;
      }
      node.remove();
      const index = this.childNodes.indexOf(before);
      node.parentNode = this;
      this.childNodes.splice(index, 0, node);
      return node;
    }
    removeChild(node) {
      assert.equal(node.parentNode, this);
      node.remove();
      return node;
    }
    replaceChild(node, previous) {
      assert.equal(previous.parentNode, this);
      this.insertBefore(node, previous);
      if (node !== previous) previous.remove();
      return previous;
    }
    append(...nodes) { for (const node of nodes) this.appendChild(node); }
    replaceChildren(...nodes) {
      this.replaceCalls = (this.replaceCalls ?? 0) + 1;
      for (const child of [...this.childNodes]) child.remove();
      for (const child of nodes) this.appendChild(child);
    }
    remove() {
      if (!this.parentNode) return;
      const siblings = this.parentNode.childNodes;
      siblings.splice(siblings.indexOf(this), 1);
      this.parentNode = null;
    }
    contains(node) { return this === node || this.childNodes.some(child => child.contains(node)); }
    get textContent() { return this.nodeType === 3 ? this.data : this.childNodes.map(child => child.textContent).join(''); }
    set textContent(value) {
      const text = String(value ?? '');
      if (this.nodeType === 3) this.data = text;
      else this.replaceChildren(...(text ? [new Text(text)] : []));
    }
  }
  class Text extends Node {
    constructor(text) { super(3); this.data = text; }
    cloneNode() { this.cloneCalls = (this.cloneCalls ?? 0) + 1; return new Text(this.data); }
  }
  class Element extends Node {
    constructor(tag = 'div') {
      super(1);
      this.tagName = tag.toUpperCase();
      this.attributes = new Map();
      this.style = new Style();
      this.listeners = new Map();
      this.scrollTop = 0;
      this.scrollHeight = 1200;
      this.clientHeight = 100;
      this.hidden = false;
    }
    get className() { return this.getAttribute('class') ?? ''; }
    set className(value) { this.setAttribute('class', value); }
    setAttribute(key, value) { this.attributes.set(key, String(value)); }
    getAttribute(key) { return this.attributes.get(key) ?? null; }
    getAttributeNames() { return [...this.attributes.keys()]; }
    hasAttribute(key) { return this.attributes.has(key); }
    removeAttribute(key) { this.attributes.delete(key); }
    get children() { return this.childNodes.filter(node => node.nodeType === 1); }
    get childElementCount() { return this.children.length; }
    matches(selector, scope = this) {
      const compound = (element, text) => {
        let rest = text;
        const tag = /^(?:[a-z][\w-]*|\*)/i.exec(rest)?.[0];
        if (tag) {
          if (tag !== '*' && element.tagName !== tag.toUpperCase()) return false;
          rest = rest.slice(tag.length);
        }
        while (rest) {
          const attribute = /^\[([^\s=~^$*|\]]+)\s*(?:([~^$*|]?=)\s*(?:"([^"]*)"|'([^']*)'|([^\]\s]+)))?\]/.exec(rest);
          if (attribute) {
            const actual = element.getAttribute(attribute[1]);
            if (actual == null) return false;
            const expected = attribute[3] ?? attribute[4] ?? attribute[5];
            if (attribute[2] === '=' && actual !== expected) return false;
            if (attribute[2] === '*=' && !actual.includes(expected)) return false;
            if (attribute[2] === '^=' && !actual.startsWith(expected)) return false;
            if (attribute[2] === '$=' && !actual.endsWith(expected)) return false;
            if (attribute[2] === '~=' && !actual.split(/\s+/).includes(expected)) return false;
            rest = rest.slice(attribute[0].length); continue;
          }
          const identity = /^([.#])([\w-]+)/.exec(rest);
          if (identity) {
            if (identity[1] === '#' ? element.getAttribute('id') !== identity[2] : !element.className.split(/\s+/).includes(identity[2])) return false;
            rest = rest.slice(identity[0].length); continue;
          }
          if (rest.startsWith(':scope')) {
            if (element !== scope) return false;
            rest = rest.slice(6); continue;
          }
          const functional = /^:(not|is|where)\(/.exec(rest);
          if (functional) {
            let depth = 1, end = functional[0].length;
            for (; end < rest.length && depth; end++) {
              if (rest[end] === '(') depth++;
              else if (rest[end] === ')') depth--;
            }
            const inside = rest.slice(functional[0].length, end - 1);
            const result = element.matches(inside, scope);
            if (functional[1] === 'not' ? result : !result) return false;
            rest = rest.slice(end); continue;
          }
          assert.fail('unsupported fixture selector: ' + text);
        }
        return true;
      };
      return splitSelectorList(selector).some(branch => {
        const chain = selectorChain(branch);
        const match = (element, index) => {
          if (!element || !compound(element, chain[index].selector)) return false;
          if (index === 0) return true;
          const relation = chain[index].relation;
          if (relation === '>') return match(element.parentElement, index - 1);
          if (relation === '+') return match(element.previousElementSibling, index - 1);
          for (let candidate = relation === '~' ? element.previousElementSibling : element.parentElement; candidate;
            candidate = relation === '~' ? candidate.previousElementSibling : candidate.parentElement) {
            if (match(candidate, index - 1)) return true;
          }
          return false;
        };
        return chain.length > 0 && match(this, chain.length - 1);
      });
    }
    closest(selector) {
      for (let node = this; node; node = node.parentElement) if (node.matches(selector)) return node;
      return null;
    }
    querySelectorAll(selector) {
      const found = [];
      const visit = node => {
        for (const child of node.childNodes) {
          if (child.nodeType === 1 && child.matches(selector, this)) found.push(child);
          visit(child);
        }
      };
      visit(this);
      return found;
    }
    querySelector(selector) { return this.querySelectorAll(selector)[0] ?? null; }
    cloneNode(deep = false) {
      this.cloneCalls = (this.cloneCalls ?? 0) + 1;
      const copy = new Element(this.tagName);
      copy.attributes = new Map(this.attributes);
      copy.style.cssText = this.style.cssText;
      assert.equal(deep, false, 'progressive renderer should clone shallowly');
      return copy;
    }
    addEventListener(type, listener) {
      if (!this.listeners.has(type)) this.listeners.set(type, new Set());
      this.listeners.get(type).add(listener);
    }
    removeEventListener(type, listener) { this.listeners.get(type)?.delete(listener); }
    click() {
      const ancestors = [];
      for (let node = this; node; node = node.parentElement) ancestors.unshift(node);
      for (const node of ancestors) for (const listener of node.listeners.get('click') ?? []) listener({ target: this });
      this.onclick?.();
    }
    dispatchScroll() { for (const listener of this.listeners.get('scroll') ?? []) listener({ target: this }); }
    dispatch(type, event = {}) {
      for (const listener of [...(this.listeners.get(type) ?? [])]) listener({ type, target: this, ...event });
    }
    getBoundingClientRect() {
      const height = this.style.getPropertyValue('height');
      return { height: height.endsWith('px') ? parseFloat(height) : 100 };
    }
  }
  doc = {
    documentElement: new Element('html'),
    queryCalls: 0,
    querySelectorAll(selector) { this.queryCalls++; return this.documentElement.querySelectorAll(selector); },
    querySelector(selector) { return this.documentElement.querySelector(selector); },
    createElement: tag => new Element(tag),
    createTextNode: text => new Text(text),
    createDocumentFragment: () => new Node(11),
    getElementById(id) { return this.querySelectorAll('[id]').find(node => node.getAttribute('id') === id) ?? null; },
  };
  class Observer {
    constructor(callback) { this.callback = callback; this.records = []; observers.push(this); }
    observe(target, options) { this.target = target; this.options = options; this.active = true; }
    takeRecords() { return this.records.splice(0); }
    disconnect() { this.active = false; this.records.length = 0; }
  }
  // Mutations are delivered explicitly, one deterministic observer turn at a
  // time. Stage writes intentionally do not generate unrelated fake records.
  function mutate(target, type, extra = {}) {
    for (const observer of [...observers]) {
      if (!observer.active || !observer.options[type]) continue;
      if (observer.target !== target && !(observer.options.subtree && observer.target.contains(target))) continue;
      if (type === 'attributes' && observer.options.attributeFilter && !observer.options.attributeFilter.includes(extra.attributeName)) continue;
      observer.callback([{ target, type, ...extra }]);
    }
  }
  function queueMutation(target, type, extra = {}) {
    // Each observer owns its queue. takeRecords() on the body must not consume
    // the document observer's copy, and newly attached observers see no history.
    for (const observer of [...observers]) {
      if (!observer.active || !observer.options[type]) continue;
      if (observer.target !== target && !(observer.options.subtree && observer.target.contains(target))) continue;
      if (type === 'attributes' && observer.options.attributeFilter && !observer.options.attributeFilter.includes(extra.attributeName)) continue;
      observer.records.push({ target, type, ...extra });
    }
  }
  function flushMutations() {
    const deliveries = [...observers].map(observer => [observer, observer.takeRecords()]);
    // Disconnect during an earlier callback cancels its old generation's later
    // delivery, while source takeRecords never steals global pending records.
    for (const [observer, records] of deliveries) {
      if (observer.active && records.length) observer.callback(records);
    }
  }
  function commitReact() {
    const commits = reactCommits.splice(0);
    for (const commit of commits) commit();
  }
  const listeners = new Set();
  const store = {
    getSnapshot: () => settings,
    subscribe(listener) { listeners.add(listener); return () => listeners.delete(listener); },
  };
  function setTimer(callback, delay = 0) {
    const id = ++nextTimer;
    const timer = { id, callback, scheduledAt: time, delay: Math.max(0, Number(delay) || 0), due: time + Math.max(0, Number(delay) || 0), canceled: false, fired: false };
    timers.set(id, timer);
    timerHistory.push(timer);
    return id;
  }
  function clearTimer(id) {
    const timer = timers.get(id);
    if (timer) timer.canceled = true;
    timers.delete(id);
  }
  function elapse(milliseconds) {
    assert(Number.isFinite(milliseconds) && milliseconds >= 0);
    const target = time + milliseconds;
    let deliveries = 0;
    for (;;) {
      const due = [...timers.values()].filter(timer => timer.due <= target).sort((a, b) => a.due - b.due || a.id - b.id)[0];
      if (!due) break;
      assert(++deliveries < 1000, 'controlled timer queue must not spin on zero-delay rescheduling');
      time = due.due;
      timers.delete(due.id);
      due.fired = true;
      due.callback();
    }
    time = target;
  }
  const env = {
    document: doc,
    setTimeout: setTimer,
    clearTimeout: clearTimer,
    now: () => time,
    MutationObserver: Observer,
    requestAnimationFrame(callback) { pending.set(++nextFrame, callback); return nextFrame; },
    cancelAnimationFrame(id) { pending.delete(id); },
    window: { getComputedStyle: element => { fontReads++; return { lineHeight: '20px', fontSize: '14px', display: element.style.getPropertyValue('display') || 'block', ...element.computed }; } },
  };
  function advance(frames = 1, dt = 16) {
    for (let index = 0; index < frames; index++) {
      elapse(dt);
      const callbacks = [...pending.values()];
      pending.clear();
      for (const callback of callbacks) callback(time);
    }
  }
  // DSH 0.2.2 ReasoningRow -> primitive DisclosureRow -> header + body. Unlike
  // the legacy fixture, data-expanded/data-open are presence attributes and the
  // body has no invented data-disclosure-content or aria-controls shortcut.
  function nativeFixture({ state = 'running', open = false, asyncReact = true, mountBody = open, text = 'R'.repeat(420), lineHeight = '20px' } = {}) {
    const root = new Element();
    root.className = 'ReasoningRow_thinkRoot__fixture';
    root.setAttribute('data-variant', 'think');
    root.setAttribute('data-state', state);
    const primitive = root.appendChild(new Element());
    primitive.className = 'DisclosureRow_root__fixture';
    const header = primitive.appendChild(new Element());
    header.setAttribute('data-disclosure-header', '');
    const misleadingRegion = header.appendChild(new Element('span'));
    misleadingRegion.setAttribute('role', 'region');
    misleadingRegion.appendChild(new Text('Header-only status, never reasoning'));
    const row = header.appendChild(new Element('button'));
    row.setAttribute('data-disclosure-row', '');
    row.appendChild(new Text('Thinking'));
    const body = new Element();
    body.className = 'ReasoningRow_thinkBody__fixture';
    body.computed = { lineHeight };
    const markdown = body.appendChild(new Element());
    markdown.className = 'Markdown_compact__fixture';
    markdown.setAttribute('data-markdown-variant', 'compact');
    markdown.computed = { lineHeight };
    const paragraph = markdown.appendChild(new Element('p'));
    const textNode = paragraph.appendChild(new Text(text));
    if (mountBody) primitive.appendChild(body);
    function expanded(value, queue = true) {
      if (value) {
        root.setAttribute('data-expanded', '');
        primitive.setAttribute('data-open', '');
        if (!body.parentNode) {
          primitive.appendChild(body);
          if (queue) queueMutation(primitive, 'childList', { addedNodes: [body], removedNodes: [] });
        }
      } else {
        root.removeAttribute('data-expanded');
        primitive.removeAttribute('data-open');
      }
      row.setAttribute('aria-expanded', String(value));
      if (queue) {
        queueMutation(root, 'attributes', { attributeName: 'data-expanded' });
        queueMutation(primitive, 'attributes', { attributeName: 'data-open' });
        queueMutation(row, 'attributes', { attributeName: 'aria-expanded' });
      }
    }
    expanded(open, false);
    doc.documentElement.appendChild(root);
    const clickLog = [];
    let nextOpen = open;
    row.onclick = () => {
      nextOpen = !nextOpen;
      clickLog.push({
        time, opening: nextOpen, nativeRoot: root.getAttribute('data-mx-think-native-root'),
        unbounded: root.getAttribute('data-mx-think-unbounded'), height: body.style.getPropertyValue('height'),
      });
      const value = nextOpen;
      if (asyncReact) reactCommits.push(() => expanded(value));
      else expanded(value);
    };
    return {
      root, primitive, header, row, body, markdown, paragraph, text: textNode, misleadingRegion, clickLog,
      get clicks() { return clickLog.length; },
      mountBody() { if (!body.parentNode) { primitive.appendChild(body); queueMutation(primitive, 'childList', { addedNodes: [body], removedNodes: [] }); } },
      state(value) { root.setAttribute('data-state', value); queueMutation(root, 'attributes', { attributeName: 'data-state' }); },
    };
  }
  return {
    doc, env, store, nativeFixture, advance, elapse, timers, timerHistory, mutate, queueMutation, flushMutations, commitReact, pending, observers, listeners,
    get allocations() { return allocations; },
    get fontReads() { return fontReads; },
    get time() { return time; },
    Element,
    update(patch) { settings = { ...settings, ...patch }; for (const listener of [...listeners]) listener(); },
  };
}

function noArtificialView(live) {
  assert.equal(live.root.querySelector('[data-mx-think-stage]'), null, 'never mount a replacement body');
  assert.equal(live.root.getAttribute('data-mx-think-staged'), null);
  assert.equal(live.body.getAttribute('data-mx-think-source-hidden'), null);
  assert.notEqual(live.body.style.getPropertyValue('display'), 'none');
}
function released(live) {
  noArtificialView(live);
  for (const key of ['data-mx-think-native-root', 'data-mx-think-unbounded']) assert.equal(live.root.getAttribute(key), null);
  assert.equal(live.body.getAttribute('data-mx-think-native'), null);
  for (const key of ['--mx-think-max-lines', '--mx-think-max-height']) assert.equal(live.body.style.getPropertyValue(key), '');
}
function cleanup(h, mounted, originalMarkers = false) {
  mounted.dispose(); mounted.dispose();
  assert.equal(h.pending.size, 0); assert.equal(h.timers.size, 0); assert.equal(h.listeners.size, 0);
  assert(h.observers.every(observer => !observer.active));
  if (!originalMarkers) for (const node of h.doc.querySelectorAll('*')) for (const name of node.attributes.keys()) {
    assert(!name.startsWith('data-mx-think-'), 'owned marker survives disposal: ' + name);
  }
}
function openNative(h, live, mounted) {
  h.advance(); h.commitReact(); h.flushMutations();
  assert(live.body.isConnected); noArtificialView(live);
  return mounted;
}
function ready(settings = {}, options = {}) {
  const h = createHarness(settings), live = h.nativeFixture({ text: 'whole native reasoning 😀𠮷', ...options });
  live.body.scrollHeight = live.body.clientHeight = 100; live.body.scrollTop = 0;
  const mounted = mountThinkPreview(h.store, h.env);
  openNative(h, live, mounted);
  live.state('ok'); h.flushMutations();
  for (let frame = 0; frame < 20 && !h.timers.size && !live.body.style.getPropertyValue('height') && live.clicks < 2; frame++) h.advance();
  const timer = [...h.timers.values()][0];
  assert(timer || live.body.style.getPropertyValue('height') || live.clicks === 2, 'reach delay or direct collapse');
  return { h, live, mounted, timer };
}
function waiting(h, timer) {
  assert(timer); assert.equal(h.timers.size, 1); assert.equal([...h.timers.values()][0], timer);
  if (h.pending.size) h.advance(1, 0);
  assert.equal(h.pending.size, 0, 'delay uses a timeout, never a persistent frame loop');
}
function styleSnapshot(node, keys) { return keys.map(key => [key, node.style.getPropertyValue(key), node.style.getPropertyPriority(key)]); }
function assertStyle(node, snapshot) { for (const [key, value, priority] of snapshot) { assert.equal(node.style.getPropertyValue(key), value, key); assert.equal(node.style.getPropertyPriority(key), priority, key); } }
function replaceBody(h, live, text = live.body.textContent) {
  const body = new h.Element(); body.className = live.body.className;
  body.scrollHeight = live.body.scrollHeight; body.clientHeight = live.body.clientHeight; body.scrollTop = live.body.scrollTop;
  const markdown = body.appendChild(new h.Element()); markdown.setAttribute('data-markdown-variant', 'compact');
  const node = markdown.appendChild(h.doc.createTextNode(text));
  const old = live.body; old.remove(); live.primitive.appendChild(body);
  live.body = body; live.markdown = markdown; live.text = node;
  h.queueMutation(live.primitive, 'childList', { addedNodes: [body], removedNodes: [old] });
  return old;
}

check('native module exposes one entry and never replaces or clips the React-owned body', () => {
  const h = createHarness(), live = h.nativeFixture({ open: true, text: '😀𠮷 native text '.repeat(80) });
  const body = live.body, paragraph = live.paragraph, text = live.text, content = body.textContent;
  const listener = () => {}; paragraph.addEventListener('fixture', listener);
  const allocations = h.allocations;
  const mounted = mountThinkPreview(h.store, h.env);
  assert.equal(live.body, body); assert.equal(body.childNodes[0].childNodes[0], paragraph);
  assert.equal(paragraph.firstChild, text); assert.equal(text.data, content);
  assert.equal(live.body.getAttribute('data-mx-think-native'), '1'); noArtificialView(live);
  assert.equal(h.allocations, allocations, 'ownership attaches no replacement DOM at all');
  const more = ' immediate append 😀𠮷'.repeat(40);
  text.data += more;
  assert.equal(body.textContent, content + more, 'new native text is already complete before any observer or frame');
  h.queueMutation(text, 'characterData'); h.flushMutations();
  assert.equal(body.textContent, content + more); assert.equal(paragraph.firstChild, text);
  assert(paragraph.listeners.get('fixture').has(listener)); noArtificialView(live);
  cleanup(h, mounted);
  assert(paragraph.listeners.get('fixture').has(listener));
});

check('real nested disclosures pre-cap before auto-open and bind newly committed native bodies in the observer checkpoint', () => {
  const h = createHarness(), live = h.nativeFixture({ text: 'first native commit'.repeat(30) });
  const mounted = mountThinkPreview(h.store, h.env);
  h.advance();
  assert.equal(live.clicks, 1); assert.equal(live.clickLog[0].nativeRoot, '1');
  assert.equal(live.body.isConnected, false);
  h.commitReact();
  const at = h.time; h.flushMutations(); assert.equal(h.time, at);
  assert.equal(live.body.getAttribute('data-mx-think-native'), '1');
  assert.equal(live.markdown.getAttribute('data-mx-think-native'), null);
  assert.equal(live.header.getAttribute('data-mx-think-native'), null);
  assert.equal(live.body.textContent, live.text.data); noArtificialView(live);
  const added = h.nativeFixture({ open: true });
  h.queueMutation(h.doc.documentElement, 'childList', { addedNodes: [added.root], removedNodes: [] });
  h.flushMutations();
  assert.equal(added.body.getAttribute('data-mx-think-native'), '1', 'a newly inserted live think binds without waiting for paint');
  cleanup(h, mounted);
});

check('disabled, auto-expand-off, hidden and composer roots never receive unsolicited native open clicks', () => {
  for (const kind of ['disabled', 'auto-off', 'hidden', 'composer']) {
    const h = createHarness(kind === 'disabled' ? { thinkEnabled: false } : kind === 'auto-off' ? { thinkAutoExpand: false } : {});
    const live = h.nativeFixture();
    if (kind === 'hidden') live.root.setAttribute('hidden', '');
    if (kind === 'composer') { const seat = new h.Element(); seat.setAttribute('data-composer-seat', ''); h.doc.documentElement.appendChild(seat); seat.appendChild(live.root); }
    const mounted = mountThinkPreview(h.store, h.env); h.advance(100);
    assert.equal(live.clicks, 0, kind); assert.equal(live.body.getAttribute('data-mx-think-native'), null);
    assert.equal(h.pending.size, 0); assert.equal(h.timers.size, 0);
    cleanup(h, mounted);
  }
});

check('line limits use configured lines and valid pixel height while repeated native feedback reads no typography', () => {
  for (const lineHeight of ['20px', '22px', 'normal', '1.65', '0px']) {
    const h = createHarness(), live = h.nativeFixture({ open: true, lineHeight });
    live.body.scrollHeight = live.body.clientHeight = 100;
    const mounted = mountThinkPreview(h.store, h.env); h.advance();
    assert.equal(live.body.style.getPropertyValue('--mx-think-max-lines'), '24');
    assert.equal(live.body.style.getPropertyValue('--mx-think-max-height'), lineHeight === '20px' ? '488px' : lineHeight === '22px' ? '536px' : '');
    const reads = h.fontReads;
    for (let index = 0; index < 30; index++) {
      h.queueMutation(live.body, 'attributes', { attributeName: 'style' });
      h.queueMutation(live.root, 'attributes', { attributeName: 'aria-expanded' });
      h.flushMutations(); h.advance();
    }
    assert.equal(h.fontReads, reads, 'ordinary source/root feedback uses cached typography');
    h.update({ thinkMaxLines: 30 });
    assert.equal(live.body.style.getPropertyValue('--mx-think-max-lines'), '30');
    if (lineHeight === '20px') assert.equal(live.body.style.getPropertyValue('--mx-think-max-height'), '608px');
    cleanup(h, mounted);
  }
});

check('always-expanded opens visible live/history natively, removes limits, and leaves manual folds authoritative', () => {
  for (const state of ['running', 'ok']) {
    const h = createHarness({ thinkAlwaysExpanded: true }), live = h.nativeFixture({ state });
    const mounted = mountThinkPreview(h.store, h.env); openNative(h, live, mounted);
    assert.equal(live.root.hasAttribute('data-expanded'), true);
    assert.equal(live.body.style.getPropertyValue('--mx-think-max-height'), '');
    assert.equal(live.body.style.getPropertyValue('--mx-think-max-lines'), '');
    noArtificialView(live);
    live.state('ok'); h.flushMutations(); h.advance(400);
    assert.equal(live.root.hasAttribute('data-expanded'), true); assert.equal(live.clicks, 1); assert.equal(h.timers.size, 0);
    live.row.click(); h.commitReact(); h.flushMutations();
    assert.equal(live.root.hasAttribute('data-expanded'), false);
    h.update({ thinkMaxLines: 33, thinkAlwaysExpanded: true }); h.advance(200);
    assert.equal(live.clicks, 2); assert.equal(live.root.hasAttribute('data-expanded'), false);
    cleanup(h, mounted);
  }
});

check('native following coalesces sixty source batches into at most one direct bottom frame each, then stays idle', () => {
  const h = createHarness(), live = h.nativeFixture({ open: true });
  const mounted = mountThinkPreview(h.store, h.env); h.advance();
  assert.equal(live.body.scrollTop, live.body.scrollHeight - live.body.clientHeight); assert.equal(h.pending.size, 0);
  const reads = h.fontReads, queries = h.doc.queryCalls;
  const originalBody = live.body, originalText = live.text;
  for (let update = 0; update < 60; update++) {
    live.body.scrollHeight += 50; live.text.data += ' native batch ' + update;
    const allocations = h.allocations;
    for (let record = 0; record < 3; record++) h.queueMutation(live.text, 'characterData');
    h.flushMutations();
    assert(h.pending.size <= 1); assert.equal(live.body.textContent, live.text.data);
    h.advance();
    assert.equal(live.body.scrollTop, live.body.scrollHeight - live.body.clientHeight);
    assert.equal(h.pending.size, 0); assert.equal(h.allocations, allocations);
    assert.equal(h.doc.queryCalls, queries); assert.equal(h.fontReads, reads);
    assert.equal(live.body, originalBody); assert.equal(live.text, originalText);
    noArtificialView(live);
  }
  h.advance(300); assert.equal(h.pending.size, 0); assert.equal(h.fontReads, reads);
  cleanup(h, mounted);
});

check('cumulative upward input over 25px pauses native following until the reader returns to the real bottom', () => {
  const h = createHarness(), live = h.nativeFixture({ open: true });
  const mounted = mountThinkPreview(h.store, h.env); h.advance();
  for (let index = 0; index < 3; index++) { live.body.scrollTop -= 10; live.body.dispatch('scroll'); }
  const held = live.body.scrollTop;
  live.body.scrollHeight += 500; live.text.data += ' visible without following';
  h.queueMutation(live.text, 'characterData'); h.flushMutations(); h.advance(100);
  assert.equal(live.body.scrollTop, held); assert.equal(h.pending.size, 0);
  live.body.scrollTop = live.body.scrollHeight - live.body.clientHeight; live.body.dispatch('scroll');
  live.body.scrollHeight += 200; h.queueMutation(live.text, 'characterData'); h.flushMutations(); h.advance();
  assert.equal(live.body.scrollTop, live.body.scrollHeight - live.body.clientHeight); assert.equal(h.pending.size, 0);
  cleanup(h, mounted);
});

check('React body replacement preserves paused reader position and releases the old body listener/styles', () => {
  const h = createHarness(), live = h.nativeFixture({ open: true });
  const mounted = mountThinkPreview(h.store, h.env); h.advance();
  live.body.scrollTop -= 80; live.body.dispatch('scroll'); const held = live.body.scrollTop;
  const old = replaceBody(h, live, live.body.textContent + ' replacement is immediately complete');
  h.flushMutations(); h.advance(100);
  assert.equal(live.body.getAttribute('data-mx-think-native'), '1'); assert.equal(live.body.scrollTop, held);
  assert.equal(old.getAttribute('data-mx-think-native'), null); assert.equal(old.listeners.get('scroll')?.size, 0);
  live.body.scrollHeight += 400; h.queueMutation(live.text, 'characterData'); h.flushMutations(); h.advance(50);
  assert.equal(live.body.scrollTop, held); assert.equal(h.pending.size, 0); noArtificialView(live);
  cleanup(h, mounted);
});

check('default delay is 1500ms with exactly one timeout and no delay-time frame polling', () => {
  const { h, live, mounted, timer } = ready(); waiting(h, timer);
  assert.equal(timer.delay, 1500); h.elapse(1499); waiting(h, timer);
  assert.equal(live.body.style.getPropertyValue('height'), ''); assert.equal(live.clicks, 1);
  h.elapse(1); h.advance(); assert.notEqual(live.body.style.getPropertyValue('height'), '');
  cleanup(h, mounted);
});

check('delay is strict numeric, rounded and clamped; zero enters collapse without scheduling a timeout', () => {
  for (const [configured, expected] of [[undefined, 1500], [null, 1500], ['2000', 1500], [NaN, 1500], [Infinity, 1500], [-10, 0], [0, 0], [12.6, 13], [2000, 2000], [9000, 5000]]) {
    const { h, live, mounted, timer } = ready({ thinkCollapseDelayMs: configured });
    if (expected === 0) { assert.equal(timer, undefined); assert.equal(h.timerHistory.length, 0); assert(live.body.style.getPropertyValue('height')); }
    else { waiting(h, timer); assert.equal(timer.delay, expected); h.elapse(expected - 1); waiting(h, timer); assert.equal(live.body.style.getPropertyValue('height'), ''); }
    cleanup(h, mounted);
  }
});

check('editing delay replans the original ready time and immediately expires an already overdue edited deadline', () => {
  const { h, live, mounted, timer } = ready({ thinkCollapseDelayMs: 2000 });
  h.elapse(500); h.update({ thinkCollapseDelayMs: 5000 });
  let next = [...h.timers.values()][0]; waiting(h, next);
  assert.equal(timer.canceled, true); assert.equal(next.due, timer.scheduledAt + 5000); assert.equal(next.delay, 4500);
  timer.callback(); waiting(h, next);
  h.elapse(1000); h.update({ thinkCollapseDelayMs: 1000 });
  assert.equal(h.timers.size, 0); h.advance(); assert(live.body.style.getPropertyValue('height'));
  cleanup(h, mounted);
});

check('finished native text waits for the actual bottom and a paused reader never causes timer or frame polling', () => {
  const h = createHarness(), live = h.nativeFixture({ open: true });
  const mounted = mountThinkPreview(h.store, h.env); h.advance();
  live.body.scrollTop -= 70; live.body.dispatch('scroll');
  live.state('ok'); h.flushMutations(); h.advance(200);
  assert.equal(h.timers.size, 0); assert.equal(h.pending.size, 0); assert.equal(live.clicks, 0);
  live.body.scrollTop = live.body.scrollHeight - live.body.clientHeight; live.body.dispatch('scroll'); h.advance();
  const timer = [...h.timers.values()][0]; waiting(h, timer);
  live.body.scrollTop -= 50; live.body.dispatch('scroll');
  assert.equal(timer.canceled, true); assert.equal(h.timers.size, 0);
  h.advance(1, 0); h.elapse(5000); timer.callback();
  assert.equal(h.pending.size, 0); assert.equal(h.timers.size, 0); assert.equal(live.clicks, 0);
  live.body.scrollTop = live.body.scrollHeight - live.body.clientHeight; live.body.dispatch('scroll'); h.advance();
  const next = [...h.timers.values()][0]; waiting(h, next); assert.equal(next.delay, 1500);
  cleanup(h, mounted);
});

check('collapse duration rounds and clamps 0..400 while text remains whole through the height animation', () => {
  for (const [configured, duration] of [[0, 0], [-10, 0], [12.6, 13], [180, 180], [900, 400]]) {
    const { h, live, mounted } = ready({ thinkCollapseDelayMs: 0, thinkCollapseMs: configured });
    const start = h.time, text = live.text.data;
    for (let frame = 0; frame < 40 && live.clicks < 2; frame++) { h.advance(); assert.equal(live.body.textContent, text); noArtificialView(live); }
    assert.equal(live.clicks, 2); assert.equal(live.clickLog[1].height, '0px');
    assert(live.clickLog[1].time - start >= duration && live.clickLog[1].time - start < duration + 16);
    cleanup(h, mounted);
  }
});

check('manual/disable/dispose/hidden/always and body replacement cancel old timeout ownership without ghost closes', () => {
  for (const action of ['manual', 'disable', 'dispose', 'hidden', 'always', 'replace']) {
    const { h, live, mounted, timer } = ready({ thinkCollapseDelayMs: 2000 });
    h.elapse(300);
    if (action === 'manual') live.row.click();
    if (action === 'disable') h.update({ thinkEnabled: false });
    if (action === 'dispose') mounted.dispose();
    if (action === 'hidden') { live.root.setAttribute('hidden', ''); h.queueMutation(live.root, 'attributes', { attributeName: 'hidden' }); h.flushMutations(); }
    if (action === 'always') h.update({ thinkAlwaysExpanded: true });
    if (action === 'replace') { replaceBody(h, live, live.body.textContent + ' final replacement'); h.flushMutations(); }
    assert.equal(timer.canceled, true, action + ' cancels synchronously');
    assert.equal(h.timers.has(timer.id), false);
    const clicks = live.clicks, height = live.body.style.getPropertyValue('height');
    timer.callback(); assert.equal(live.clicks, clicks); assert.equal(live.body.style.getPropertyValue('height'), height);
    if (action !== 'replace') assert.equal(h.timers.size, 0);
    noArtificialView(live); cleanup(h, mounted);
  }
});

check('actual text, zero-text children and image attributes refresh the complete native pause; quiet self-style feedback does not', () => {
  for (const change of ['text', 'child', 'attribute']) {
    const { h, live, mounted, timer } = ready();
    h.elapse(300);
    live.body.style.setProperty('--fixture-feedback', '1'); h.queueMutation(live.body, 'attributes', { attributeName: 'style' }); h.flushMutations();
    waiting(h, timer); assert.equal(timer.canceled, false);
    if (change === 'text') { live.text.data = 'X'.repeat(live.text.data.length); h.queueMutation(live.text, 'characterData'); }
    else {
      const image = live.markdown.appendChild(new h.Element('img')); image.setAttribute('src', 'native-reasoning.svg');
      h.queueMutation(live.markdown, 'childList', { addedNodes: [image], removedNodes: [] });
      if (change === 'attribute') { h.flushMutations(); h.advance(); image.setAttribute('src', 'updated-reasoning.svg'); h.queueMutation(image, 'attributes', { attributeName: 'src' }); }
    }
    h.flushMutations(); assert.equal(timer.canceled, true); assert(!h.timers.has(timer.id));
    for (let frame = 0; frame < 5 && !h.timers.size; frame++) h.advance();
    const next = [...h.timers.values()][0]; waiting(h, next); assert.equal(next.delay, 1500);
    timer.callback(); waiting(h, next); noArtificialView(live);
    cleanup(h, mounted);
  }
});

check('the first body and ok state in one React commit stay fully native and still receive the completion pause', () => {
  const h = createHarness(), text = 'R'.repeat(500), live = h.nativeFixture({ text });
  live.body.scrollHeight = live.body.clientHeight = 100;
  const mounted = mountThinkPreview(h.store, h.env); h.advance();
  assert.equal(live.clicks, 1); assert.equal(live.body.isConnected, false);
  h.commitReact(); live.state('ok');
  assert.equal(live.body.textContent, text, 'there is no pending per-character representation');
  h.flushMutations();
  assert.equal(live.body.getAttribute('data-mx-think-native'), '1'); noArtificialView(live);
  for (let frame = 0; frame < 5 && !h.timers.size; frame++) h.advance();
  const timer = [...h.timers.values()][0]; waiting(h, timer); assert.equal(timer.delay, 1500);
  cleanup(h, mounted);
});

check('manual interruption restores borrowed axis shorthand, values, priorities and existing native ownership attributes exactly', () => {
  const h = createHarness({ thinkCollapseDelayMs: 0, thinkCollapseMs: 180 }), live = h.nativeFixture({ open: true });
  live.body.scrollHeight = live.body.clientHeight = 100;
  live.root.setAttribute('data-mx-think-native-root', 'host-root'); live.root.setAttribute('data-mx-think-unbounded', 'host-unbounded');
  live.body.setAttribute('data-mx-think-native', 'host-body'); live.body.setAttribute('data-mx-think-collapsing', 'host-collapse');
  live.root.style.setProperty('--mx-think-max-lines', '7', 'important');
  live.body.style.setProperty('height', '42px', 'important'); live.body.style.setProperty('min-height', '17px', 'important'); live.body.style.setProperty('overflow-x', 'auto', 'important');
  live.body.style.setProperty('overflow-y', 'scroll'); live.body.style.setProperty('display', 'grid', 'important');
  live.body.style.setProperty('--mx-think-max-lines', '8', 'important'); live.body.style.setProperty('--mx-think-max-height', '99px', 'important');
  const keys = ['height', 'min-height', 'overflow-x', 'overflow-y', 'display', '--mx-think-max-lines', '--mx-think-max-height'];
  const body = styleSnapshot(live.body, keys), root = styleSnapshot(live.root, ['--mx-think-max-lines']);
  const foreign = () => {}; live.body.addEventListener('scroll', foreign);
  const mounted = mountThinkPreview(h.store, h.env); h.advance(); live.state('ok'); h.flushMutations();
  for (let frame = 0; frame < 10 && live.body.style.getPropertyValue('overflow') !== 'hidden'; frame++) h.advance();
  assert.equal(live.body.style.getPropertyValue('overflow-x'), 'hidden'); assert.equal(live.body.style.getPropertyPriority('overflow-x'), '');
  live.row.click();
  assertStyle(live.body, body); assertStyle(live.root, root);
  assert.equal(live.root.getAttribute('data-mx-think-native-root'), 'host-root');
  assert.equal(live.root.getAttribute('data-mx-think-unbounded'), 'host-unbounded'); assert.equal(live.body.getAttribute('data-mx-think-native'), 'host-body');
  assert.equal(live.clickLog.at(-1).height, '42px'); assert.equal(live.body.getAttribute('data-mx-think-collapsing'), 'host-collapse');
  cleanup(h, mounted, true); assertStyle(live.body, body); assertStyle(live.root, root);
  assert(live.body.listeners.get('scroll').has(foreign));
});

check('asynchronous React collapse keeps zero native height until actual closure and then clears its borrowed viewport', () => {
  const { h, live, mounted, timer } = ready({ thinkCollapseDelayMs: 120, thinkCollapseMs: 180 });
  h.elapse(timer.due - h.time);
  for (let frame = 0; frame < 20 && live.clicks < 2; frame++) h.advance();
  assert.equal(live.clicks, 2); assert.equal(live.root.hasAttribute('data-expanded'), true);
  assert.equal(live.body.style.getPropertyValue('height'), '0px'); noArtificialView(live);
  h.advance(100); assert.equal(h.pending.size, 0); assert.equal(live.clicks, 2);
  h.commitReact(); const at = h.time; h.flushMutations(); assert.equal(h.time, at);
  assert.equal(live.root.hasAttribute('data-expanded'), false); released(live); cleanup(h, mounted);
});

check('always-expanded defeats a delayed old close command while a subsequent manual fold still wins', () => {
  const { h, live, mounted } = ready({ thinkCollapseDelayMs: 0, thinkCollapseMs: 0 });
  assert.equal(live.clicks, 2); assert.equal(live.root.hasAttribute('data-expanded'), true);
  h.update({ thinkAlwaysExpanded: true }); h.advance();
  assert.equal(live.body.style.getPropertyValue('height'), ''); noArtificialView(live);
  h.commitReact(); h.flushMutations(); h.commitReact(); h.flushMutations(); h.advance(100);
  assert.equal(live.root.hasAttribute('data-expanded'), true); assert.equal(h.timers.size, 0);
  live.row.click(); h.commitReact(); h.flushMutations(); const clicks = live.clicks;
  h.update({ thinkMaxLines: 35, thinkAlwaysExpanded: true }); h.advance(100);
  assert.equal(live.root.hasAttribute('data-expanded'), false); assert.equal(live.clicks, clicks);
  cleanup(h, mounted);
});

check('saved callbacks invoked after disposal cannot mutate native source, register work or adopt a late row', () => {
  const { h, live, mounted, timer } = ready();
  const callbacks = h.observers.map(observer => observer.callback), store = [...h.listeners][0];
  const clicks = [...(live.root.listeners.get('click') ?? []), ...(live.row.listeners.get('click') ?? [])];
  mounted.dispose();
  const nativeStyle = live.body.style.cssText, attrs = JSON.stringify([...live.root.attributes]);
  const late = h.nativeFixture({ open: true });
  const records = [{ type: 'childList', target: h.doc.documentElement, addedNodes: [late.root], removedNodes: [] }];
  for (const callback of callbacks) assert.doesNotThrow(() => callback(records));
  if (store) store(); for (const callback of clicks) callback({ target: live.row }); timer.callback();
  assert.equal(live.body.style.cssText, nativeStyle); assert.equal(JSON.stringify([...live.root.attributes]), attrs);
  assert.equal(late.body.getAttribute('data-mx-think-native'), null); assert.equal(late.clicks, 0);
  cleanup(h, mounted);
});

check('composer roots remain untouched and migrating a previously owned row into composer restores its borrowed state', () => {
  for (const migrate of [false, true]) {
    const h = createHarness({ thinkAlwaysExpanded: true }), live = h.nativeFixture({ open: true });
    const seat = new h.Element(); seat.setAttribute('data-composer-seat', ''); h.doc.documentElement.appendChild(seat);
    const attrs = JSON.stringify([...live.root.attributes]), style = live.body.style.cssText;
    if (!migrate) seat.appendChild(live.root);
    const mounted = mountThinkPreview(h.store, h.env); h.advance();
    if (migrate) {
      const parent = live.root.parentNode; seat.appendChild(live.root);
      h.queueMutation(parent, 'childList', { addedNodes: [], removedNodes: [live.root] });
      h.queueMutation(seat, 'childList', { addedNodes: [live.root], removedNodes: [] }); h.flushMutations();
    }
    h.update({ thinkAlwaysExpanded: true, thinkMaxLines: 30 }); h.advance(100);
    assert.equal(live.body.style.cssText, style); assert.equal(JSON.stringify([...live.root.attributes]), attrs);
    assert.equal(live.clicks, 0); assert.equal(h.pending.size, 0); assert.equal(h.timers.size, 0); released(live);
    cleanup(h, mounted);
  }
});

check('ordinary assistant and tool SSE never triggers full-page discovery, typography reads or a native frame', () => {
  const h = createHarness(), live = h.nativeFixture({ open: true });
  live.body.scrollHeight = live.body.clientHeight = 100;
  const response = h.doc.documentElement.appendChild(new h.Element()); response.className = 'body';
  const tool = h.doc.documentElement.appendChild(new h.Element()); tool.setAttribute('data-tool', 'fixture');
  const mounted = mountThinkPreview(h.store, h.env); h.advance();
  const queries = h.doc.queryCalls, reads = h.fontReads;
  for (let update = 0; update < 120; update++) {
    const target = update % 2 ? response : tool, chunk = new h.Element('span'); chunk.appendChild(h.doc.createTextNode('ordinary ' + update));
    target.appendChild(chunk); h.queueMutation(target, 'childList', { addedNodes: [chunk], removedNodes: [] });
    chunk.setAttribute('aria-expanded', 'true'); h.queueMutation(chunk, 'attributes', { attributeName: 'aria-expanded' });
    h.flushMutations();
    assert.equal(h.doc.queryCalls, queries); assert.equal(h.fontReads, reads); assert.equal(h.pending.size, 0);
  }
  cleanup(h, mounted);
});

check('four expanded historical roots stay wholly native when a new message or stale running metadata arrives', () => {
  const h = createHarness(), roots = [0, 1, 2, 3].map(index => h.nativeFixture({ state: 'ok', open: true, text: 'history ' + index }));
  const mounted = mountThinkPreview(h.store, h.env); h.advance(50);
  for (const item of roots) { released(item); assert.equal(item.clicks, 0); }
  const message = h.doc.documentElement.appendChild(new h.Element()); message.setAttribute('data-chat-running', '');
  h.queueMutation(h.doc.documentElement, 'childList', { addedNodes: [message], removedNodes: [] });
  for (const item of roots) { item.root.setAttribute('data-state', 'running'); h.queueMutation(item.root, 'attributes', { attributeName: 'data-state' }); }
  h.flushMutations(); h.update({ thinkMaxLines: 35 }); h.advance(200);
  roots.forEach((item, index) => { released(item); assert.equal(item.body.textContent, 'history ' + index); assert.equal(item.clicks, 0); });
  assert.equal(h.pending.size, 0); assert.equal(h.timers.size, 0); cleanup(h, mounted);
});

check('React removes or replaces an owned root without leaving native styles, listeners, frames or timers behind', () => {
  for (const replace of [false, true]) {
    const { h, live, mounted, timer } = ready();
    const parent = live.root.parentNode; live.root.remove();
    const next = replace ? h.nativeFixture({ state: 'ok', open: true }) : null;
    h.queueMutation(parent, 'childList', { addedNodes: next ? [next.root] : [], removedNodes: [live.root] }); h.flushMutations();
    assert.equal(timer.canceled, true); released(live); assert.equal(live.body.listeners.get('scroll')?.size, 0);
    timer.callback(); assert.equal(h.timers.size, 0);
    if (next) { released(next); assert.equal(next.clicks, 0); }
    cleanup(h, mounted);
  }
});

function nativeRules(css) {
  return [...css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(match => ({
    selectors: splitSelectorList(match[1]),
    declarations: new Map(match[2].split(';').filter(part => part.trim()).map(part => {
      const colon = part.indexOf(':'), raw = part.slice(colon + 1).trim();
      return [part.slice(0, colon).trim(), { value: raw.replace(/\s*!important\s*$/i, '').replace(/\s+/g, ''), important: /!important\s*$/i.test(raw) }];
    })),
  }));
}
check('native CSS applies real capped header/row bodies and unbounded always-mode removes both fade masks', () => {
  const rules = nativeRules(featureCSS), cap = 'var(--mx-think-max-height,calc(var(--mx-think-max-lines,24)*(20px+var(--dsh-content-font-delta-secondary,0px))+8px))';
  const mask = 'linear-gradient(tobottom,transparent,#000min(20px,35%),#000max(calc(100%-20px),65%),transparent)';
  for (const endpoint of ['[data-mx-think-native="1"]', '[data-disclosure-header]', '[data-disclosure-row]']) {
    const capped = rules.filter(rule => rule.selectors.some(selector => selector.includes(endpoint) && !selector.includes('[data-mx-think-unbounded')));
    assert(capped.some(rule => rule.declarations.get('max-height')?.value === cap), 'native cap covers ' + endpoint);
    assert(capped.some(rule => rule.declarations.get('mask-image')?.value === mask));
    assert(capped.some(rule => rule.declarations.get('-webkit-mask-image')?.value === mask));
    const unbounded = rules.filter(rule => rule.selectors.some(selector => selector.includes(endpoint) && selector.includes('[data-mx-think-unbounded="1"]')));
    assert(unbounded.some(rule => rule.declarations.get('max-height')?.value === 'none' && rule.declarations.get('max-height')?.important));
    for (const property of ['mask-image', '-webkit-mask-image']) assert(unbounded.some(rule => rule.declarations.get(property)?.value === 'none'));
  }
});

check('collapse disconnects local observation, writes overflow/min-height once, and animation frames update only height', () => {
  const { h, live, mounted, timer } = ready({ thinkCollapseDelayMs: 120, thinkCollapseMs: 180 });
  const reads = h.fontReads;
  const prior = new Map(live.body.style.writes);
  assert(h.observers.some(observer => observer.active && observer.target === live.body));
  h.elapse(timer.due - h.time);
  if (live.body.getAttribute('data-mx-think-collapsing') !== '1') h.advance();
  assert.equal(live.body.getAttribute('data-mx-think-collapsing'), '1');
  assert(!h.observers.some(observer => observer.active && observer.target === live.body));
  assert.equal((live.body.style.writes.get('overflow') ?? 0) - (prior.get('overflow') ?? 0), 1);
  assert.equal((live.body.style.writes.get('min-height') ?? 0) - (prior.get('min-height') ?? 0), 1);
  const begin = new Map(live.body.style.writes);
  for (let frame = 0; frame < 5; frame++) {
    h.queueMutation(live.body, 'attributes', { attributeName: 'style' }); h.flushMutations();
    assert.equal(h.pending.size, 1, 'only the existing animation callback is pending');
    h.advance();
    assert.equal(h.fontReads, reads, 'the height-only animation never recomputes typography');
    for (const [key, count] of live.body.style.writes) if (key !== 'height') assert.equal(count, begin.get(key), 'animation rewrites non-height style ' + key);
  }
  assert((live.body.style.writes.get('height') ?? 0) > (begin.get('height') ?? 0));
  h.update({ thinkAlwaysExpanded: true }); h.advance();
  assert.equal(live.body.getAttribute('data-mx-think-collapsing'), null);
  assert.equal(live.body.style.getPropertyValue('height'), '');
  assert(h.observers.some(observer => observer.active && observer.target === live.body), 'cancelled native animation resumes local source observation');
  assert.equal(h.pending.size, 0); assert.equal(h.timers.size, 0);
  cleanup(h, mounted);
  const direct = ready({ thinkCollapseDelayMs: 0, thinkCollapseMs: 0 });
  assert.equal(direct.live.clicks, 2); assert(direct.h.pending.size <= 1, 'zero duration permits only one React acknowledgement check');
  const directWrites = direct.live.body.style.writes.get('height'), directReads = direct.h.fontReads;
  direct.h.advance();
  assert.equal(direct.h.pending.size, 0, 'zero duration has no animation frame loop');
  assert.equal(direct.live.body.style.writes.get('height'), directWrites, 'acknowledgement frame does not animate height');
  assert.equal(direct.h.fontReads, directReads);
  cleanup(direct.h, direct.mounted);
});

check('collapse CSS removes expensive masks and confines layout/paint to the native body', () => {
  const rules = nativeRules(featureCSS).filter(rule => rule.selectors.some(selector => selector.includes('html[data-dsh-matrix]') && selector.includes('[data-mx-think-collapsing="1"]')));
  for (const property of ['mask-image', '-webkit-mask-image']) assert(rules.some(rule => rule.declarations.get(property)?.value === 'none'));
  assert(rules.some(rule => { const contain = rule.declarations.get('contain')?.value ?? ''; return contain.includes('layout') && contain.includes('paint'); }));
});

console.log('native thinking: ' + passed + ' deterministic checks passed');
