// SPDX-License-Identifier: MIT
// Deterministic public-DOM fixture, adapted from check-think's dependency-free mocks.
// No browser globals, external packages, wall-clock timers, or refresh shortcuts.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';

// Public feature modules are intentionally independent and have no hidden text
// rendering dependencies. Keep this fixture reusable by DOM/observer checks.
export async function loadModule(name, dependencies = {}) {
  const modules = new Set(['tool-disclosure', 'think-preview', 'smooth-scroll', 'turn-recycle']);
  if (!modules.has(name)) throw new Error('Unsupported public feature: ' + name);
  const url = new URL('../src/modules/' + name + '.js', import.meta.url);
  const source = await readFile(url, 'utf8'), module = { exports: {} };
  runInNewContext(source, { module, exports: module.exports, console, require(id) {
    if (Object.prototype.hasOwnProperty.call(dependencies, id)) return dependencies[id];
    throw new Error('Unexpected feature dependency: ' + id);
  } }, { filename: url.pathname });
  return module.exports;
}

class Style {
  values = new Map();
  get opacity() { return this.getPropertyValue('opacity'); }
  set opacity(value) { this.setProperty('opacity', String(value)); }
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

export function createHarness(settings = {}) {
  const nodes = new Set();
  const mutationLog = [];
  const observers = [];
  const pending = new Map();
  const timers = new Map();
  const timerHistory = [];
  let nextTimer = 0;
  let nextFrame = 0;
  let time = 0;
  let doc;
  const reactCommits = [];

  class Node {
    constructor(type) { this.nodeType = type; this.childNodes = []; this.parentNode = null; nodes.add(this); }
    get parentElement() { return this.parentNode?.nodeType === 1 ? this.parentNode : null; }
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
      queueMutation(this, 'childList', { addedNodes: [node], removedNodes: [] });
      return node;
    }
    insertBefore(node, before) {
      if (!before) return this.appendChild(node);
      const index = this.childNodes.indexOf(before);
      assert.notEqual(index, -1);
      node.remove();
      node.parentNode = this;
      this.childNodes.splice(index, 0, node);
      queueMutation(this, 'childList', { addedNodes: [node], removedNodes: [] });
      return node;
    }
    append(...nodes) { for (const node of nodes) this.appendChild(node); }
    replaceChildren(...nodes) {
      for (const child of [...this.childNodes]) child.remove();
      for (const child of nodes) this.appendChild(child);
    }
    remove() {
      if (!this.parentNode) return;
      const siblings = this.parentNode.childNodes;
      siblings.splice(siblings.indexOf(this), 1);
      const parent = this.parentNode;
      this.parentNode = null;
      queueMutation(parent, 'childList', { addedNodes: [], removedNodes: [this] });
    }
    contains(node) { return this === node || this.childNodes.some(child => child.contains(node)); }
    get textContent() { return this.nodeType === 3 ? this.data : this.childNodes.map(child => child.textContent).join(''); }
  }
  class Text extends Node {
    constructor(text) { super(3); this._data = String(text); }
    get data() { return this._data; }
    set data(value) { const oldValue = this._data; this._data = String(value); queueMutation(this, 'characterData', { oldValue }); }
    cloneNode() { return new Text(this.data); }
  }
  class Element extends Node {
    constructor(tag = 'div') {
      super(1);
      this.tagName = tag.toUpperCase();
      this.attributes = new Map();
      this.style = new Style();
      for (const method of ['setProperty', 'removeProperty']) {
        const original = this.style[method].bind(this.style);
        this.style[method] = (...args) => {
          const oldValue = this.style.cssText;
          const result = original(...args);
          if (this.style.cssText !== oldValue) queueMutation(this, 'attributes', { attributeName: 'style', oldValue });
          return result;
        };
      }
      this.listeners = new Map();
      this.scrollTop = 0;
      this.scrollHeight = 1200;
      this.clientHeight = 100;
      this.hidden = false;
    }
    get className() { return this.getAttribute('class') ?? ''; }
    set className(value) { this.setAttribute('class', value); }
    setAttribute(key, value) { const oldValue = this.getAttribute(key); this.attributes.set(key, String(value)); queueMutation(this, 'attributes', { attributeName: key, oldValue }); }
    getAttribute(key) { return this.attributes.get(key) ?? null; }
    hasAttribute(key) { return this.attributes.has(key); }
    removeAttribute(key) { if (!this.attributes.has(key)) return; const oldValue = this.getAttribute(key); this.attributes.delete(key); queueMutation(this, 'attributes', { attributeName: key, oldValue }); }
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
    querySelectorAll(selector) { return this.documentElement.querySelectorAll(selector); },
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
  // DOM setters enqueue real records automatically. flush() drains observer
  // microtasks (including plugin writes) explicitly, without advancing rAF.
  function queueMutation(target, type, extra = {}) {
    mutationLog.push({ target, type, ...extra });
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
    // Match native delivery: consume a given observer only when its callback
    // is reached. An earlier callback may takeRecords() or disconnect a later
    // one; pre-draining every queue would fabricate a stale terminal-holds race.
    for (const observer of [...observers]) {
      const records = observer.takeRecords();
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
    window: { getComputedStyle: element => ({ lineHeight: '20px', fontSize: '14px', display: element.style.getPropertyValue('display') || 'block', ...element.computed }) },
  };
  function advance(frames = 1, dt = 16) {
    for (let index = 0; index < frames; index++) {
      flush();
      elapse(dt);
      const callbacks = [...pending];
      for (const [id, callback] of callbacks) {
        if (!pending.delete(id)) continue;
        callback(time);
      }
      flush();
    }
  }
  // Explicit microtask checkpoints include asynchronously committed React clicks.
  // Unlike refresh(), they exercise each module's actual MutationObserver path.
  function flush() {
    for (let turn = 0; turn < 200; turn++) {
      commitReact();
      if (!observers.some(observer => observer.active && observer.records.length) && !reactCommits.length) return;
      flushMutations();
    }
    assert.fail('MutationObserver/React microtasks failed to settle');
  }
  function element(tag = 'div', attributes = {}, parent = null) {
    const node = new Element(tag);
    for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
    if (parent) parent.appendChild(node);
    return node;
  }
  function text(parent, value) { return parent.appendChild(new Text(value)); }
  function flow(parent = doc.documentElement) {
    return element('section', { 'data-slot': 'conversation.chat.flow' }, parent);
  }
  function item(parent, turn, kind, attributes = {}) {
    return element('div', { 'data-chat-flow-kind': kind, 'data-chat-turn': String(turn), ...attributes }, parent);
  }
  function group(parent, turn) {
    const root = element('section', { 'data-step-process': '', 'data-chat-turn': String(turn) }, parent);
    const header = element('header', {}, root);
    text(header, 'Tools');
    const body = element('div', { class: 'body' }, root);
    const content = element('div', { class: 'content' }, body);
    return { root, header, body, content };
  }
  function disclosure(parent, turn, { think = false, state = 'running', open = false, expandable = true,
    value = 'Reasoning '.repeat(20), title = 'Reading project files', asyncReact = true, mountBody = open } = {}) {
    const node = item(parent, turn, think ? 'assistant-step' : 'tool-call', think ? { 'data-chat-group-part': 'reasoning' } : {});
    const owner = think ? element('div', { class: 'assistantMarkdown' }, node) : node;
    const root = element('div', think ? { 'data-variant': 'think', 'data-state': state } : { 'data-tool': 'read', 'data-state': state }, owner);
    const wrapper = element('div', {}, root);
    const header = element('div', { 'data-disclosure-header': '' }, wrapper);
    const row = element('div', { 'data-disclosure-row': '', role: 'button', 'aria-expanded': String(open) }, header);
    if (!think && expandable) row.setAttribute('data-expandable', '');
    element('svg', { 'aria-hidden': 'true' }, row);
    const label = element('span', { class: 'title' }, row);
    const titleText = text(label, think ? 'Thinking' : title);
    const body = element('div', { class: think ? 'ReasoningRow_thinkBody__fixture' : 'ToolCallCard_details__fixture' });
    body.style.setProperty('display', 'grid');
    const markdown = element('div', { class: 'Markdown_compact__fixture', 'data-markdown-variant': 'compact' }, body);
    const paragraph = element('p', {}, markdown);
    const contentText = text(paragraph, value);
    const clickLog = [];
    let nextOpen = open;
    function expanded(value) {
      if (value) {
        root.setAttribute('data-expanded', '');
        wrapper.setAttribute('data-open', '');
        if (!body.parentNode) wrapper.appendChild(body);
      } else {
        root.removeAttribute('data-expanded');
        wrapper.removeAttribute('data-open');
      }
      row.setAttribute('aria-expanded', String(value));
    }
    if (mountBody) wrapper.appendChild(body);
    expanded(open);
    row.onclick = () => {
      if (!think && !row.hasAttribute('data-expandable')) return;
      nextOpen = !nextOpen;
      clickLog.push({ time, open: nextOpen });
      const value = nextOpen;
      if (asyncReact) reactCommits.push(() => expanded(value));
      else expanded(value);
    };
    return { item: node, root, wrapper, header, row, label, titleText, body, markdown, text: contentText, clickLog,
      get stage() { return root.querySelector('[data-mx-think-stage]'); },
      get clicks() { return clickLog.length; },
      state(value) { root.setAttribute('data-state', value); },
      expandable(value = true) { if (value) row.setAttribute('data-expandable', ''); else row.removeAttribute('data-expandable'); },
      append(value) { contentText.data += value; },
    };
  }
  function response(parent, turn, { value = 'Final response '.repeat(20), streaming = true, real = false } = {}) {
    const root = item(parent, turn, 'assistant-step', { 'data-chat-group-part': 'response' });
    const assistant = element('div', { class: real ? 'a91f_root' : 'assistantMarkdown', ...(streaming ? { 'data-streaming': '' } : {}) }, root);
    const body = element('div', { class: real ? 'a91f_body' : 'body' }, assistant);
    body.style.setProperty('display', 'flow-root');
    const markdown = element('div', { class: 'Markdown_root__fixture' }, body);
    const paragraph = element('p', {}, markdown);
    const contentText = text(paragraph, value);
    const link = element('a', { href: '#evidence' }, markdown);
    text(link, 'Source');
    let interactions = 0;
    link.onclick = () => interactions++;
    return { item: root, assistant, body, markdown, paragraph, text: contentText, link,
      get interactions() { return interactions; },
      append(value) { contentText.data += value; },
      finish() { assistant.removeAttribute('data-streaming'); },
    };
  }
  return {
    doc, env, store, advance, elapse, flush, flushMutations, queueMutation, commitReact,
    timers, pending, observers, listeners, nodes, mutationLog, element, text, flow, item, group, disclosure, response,
    get time() { return time; },
    get eventListenerCount() { return [...nodes].reduce((sum, node) => sum + [...(node.listeners?.values() ?? [])].reduce((n, set) => n + set.size, 0), 0); },
    update(patch) { settings = { ...settings, ...patch }; for (const listener of [...listeners]) listener(); },
  };
}

export function snapshotTree(root) {
  return [root.nodeType, root.nodeType === 3 ? root.data : [...root.attributes].sort(), root.style?.cssText ?? '', root.childNodes.map(snapshotTree)];
}
