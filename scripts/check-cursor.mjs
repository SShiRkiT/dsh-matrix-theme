// SPDX-License-Identifier: MIT
// Deterministic, dependency-free DOM regression checks for the clean-room cursor.
// Run with: node scripts/check-cursor.mjs
import strictAssert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInThisContext } from 'node:vm';

const source = readFileSync(new URL('../src/modules/smooth-cursor.js', import.meta.url), 'utf8');
const loaded = { exports: {} };
const execute = runInThisContext('(function(module) {\n' + source + '\n})', {
  filename: 'src/modules/smooth-cursor.js',
});
execute(loaded);
const cursorModule = loaded.exports;

let assertionCount = 0;
const assert = new Proxy(strictAssert, {
  get(target, key) {
    if (typeof target[key] !== 'function') return target[key];
    return (...args) => {
      assertionCount += 1;
      return target[key](...args);
    };
  },
});

class MockEvents {
  events = new Map();

  addEventListener(type, callback, capture) {
    this.events.set(type, [...(this.events.get(type) ?? []), { callback, capture }]);
  }

  removeEventListener(type, callback, capture) {
    this.events.set(type, (this.events.get(type) ?? [])
      .filter(listener => listener.callback !== callback || listener.capture !== capture));
  }

  fire(type, options = {}) {
    for (const { callback } of [...(this.events.get(type) ?? [])]) {
      callback({ target: this, relatedTarget: null, ...options });
    }
  }

  get listenerCount() {
    return [...this.events.values()].reduce((total, listeners) => total + listeners.length, 0);
  }
}

function rect(left = 0, top = 0, width = 200, height = 80) {
  return { left, top, width, height, right: left + width, bottom: top + height };
}

// Split only at top level, preserving attribute and functional-selector commas.
function splitSelector(selector, separator) {
  const result = [];
  let start = 0;
  let depth = 0;
  let quote = '';
  for (let index = 0; index < selector.length; index += 1) {
    const char = selector[index];
    if (quote) { if (char === quote) quote = ''; continue; }
    if (char === '"' || char === "'") { quote = char; continue; }
    if (char === '(' || char === '[') depth += 1;
    if (char === ')' || char === ']') depth -= 1;
    if (!depth && char === separator) {
      if (selector.slice(start, index).trim()) result.push(selector.slice(start, index).trim());
      start = index + 1;
    }
  }
  if (selector.slice(start).trim()) result.push(selector.slice(start).trim());
  return result;
}

function matchesComplex(element, selector) {
  const parts = splitSelector(selector, ' ');
  if (parts.length > 1) {
    if (!matchesComplex(element, parts.pop())) return false;
    for (let parent = element.parentElement; parent; parent = parent.parentElement) {
      if (matchesComplex(parent, parts.join(' '))) return true;
    }
    return false;
  }
  let remaining = selector;
  const tag = remaining.match(/^[a-z]+/i)?.[0];
  if (tag) {
    if (element.tagName !== tag.toUpperCase()) return false;
    remaining = remaining.slice(tag.length);
  }
  while (remaining) {
    if (remaining.startsWith('[')) {
      const attribute = remaining.match(/^\[([^=\]]+)(?:="([^"]*)")?\]/);
      if (!attribute || element.getAttribute(attribute[1]) === null
        || attribute[2] !== undefined && element.getAttribute(attribute[1]) !== attribute[2]) return false;
      remaining = remaining.slice(attribute[0].length);
    } else if (remaining.startsWith(':is(')) {
      let depth = 1;
      let end = 4;
      while (depth && end < remaining.length) {
        if (remaining[end] === '(') depth += 1;
        if (remaining[end] === ')') depth -= 1;
        end += 1;
      }
      if (depth || !splitSelector(remaining.slice(4, end - 1), ',').some(part => matchesComplex(element, part))) return false;
      remaining = remaining.slice(end);
    } else return false;
  }
  return true;
}

// Minimal balanced CSS block parsing: assertions inspect actual declarations,
// not an unrelated occurrence of the words "1s" or "reduced-motion" elsewhere.
function cssBlocks(text) {
  const blocks = [];
  let start = 0;
  for (let index = 0; index < text.length; index += 1) {
    if (text[index] !== '{') continue;
    const header = text.slice(start, index).trim();
    let depth = 1;
    let end = index + 1;
    let quote = '';
    for (; end < text.length && depth; end += 1) {
      const char = text[end];
      if (quote) { if (char === quote && text[end - 1] !== '\\') quote = ''; continue; }
      if (char === '"' || char === "'") { quote = char; continue; }
      if (char === '{') depth += 1;
      if (char === '}') depth -= 1;
    }
    if (depth) throw new Error('unbalanced feature CSS: ' + header);
    blocks.push({ header, body: text.slice(index + 1, end - 1) });
    index = end - 1;
    start = end;
  }
  return blocks;
}

function cssDeclarations(text) {
  return Object.fromEntries(splitSelector(text, ';').map(declaration => {
    const colon = declaration.indexOf(':');
    return [declaration.slice(0, colon).trim(), declaration.slice(colon + 1).trim()];
  }));
}

function cssStyleRules(text, context = []) {
  return cssBlocks(text).flatMap(block => {
    if (/^@(?:-webkit-)?keyframes\b/.test(block.header)) return [];
    if (block.header.startsWith('@')) return cssStyleRules(block.body, [...context, block.header]);
    return [{ ...block, context, declarations: cssDeclarations(block.body) }];
  });
}

const animationWrites = element => element.styleWrites.filter(write => write.property === 'animation').length;
function attachBlinkClock(element) {
  let time = 750;
  let queries = 0;
  const resets = [];
  const unrelatedWrites = [];
  let unrelatedTime = 321;
  const blink = {
    animationName: 'mx-cursor-blink',
    get currentTime() { return time; },
    set currentTime(value) { resets.push(value); time = value; },
  };
  const unrelated = {
    animationName: 'mx-unrelated-animation',
    get currentTime() { return unrelatedTime; },
    set currentTime(value) { unrelatedWrites.push(value); unrelatedTime = value; },
  };
  element.getAnimations = () => { queries += 1; return [unrelated, blink]; };
  return {
    blink, resets, unrelated, unrelatedWrites,
    get queries() { return queries; },
    elapse(value) { time = value; },
  };
}

function cursorPoint(element) {
  const match = element.style.transform.match(/^translate3d\(([-\d.]+)px, ([-\d.]+)px, 0\)$/);
  assert.ok(match, 'cursor transform must contain a finite viewport point');
  return { x: Number(match[1]), y: Number(match[2]) };
}

class MockElement extends MockEvents {
  nodeType = 1;
  styleWrites = [];
  style = new Proxy({}, {
    set: (target, property, value) => {
      this.styleWrites.push({ property, value });
      target[property] = value;
      return true;
    },
  });
  attrs = {};
  childNodes = [];
  parentElement = null;
  scrollTop = 0;
  scrollLeft = 0;
  clientTop = 0;
  get offsetWidth() { return this.layoutWidth ?? this.rect.width; }
  set offsetWidth(value) { this.layoutWidth = value; }
  get offsetHeight() { return this.layoutHeight ?? this.rect.height; }
  set offsetHeight(value) { this.layoutHeight = value; }
  get clientWidth() { return this.innerWidth ?? this.offsetWidth; }
  set clientWidth(value) { this.innerWidth = value; }
  get clientHeight() { return this.innerHeight ?? this.offsetHeight; }
  set clientHeight(value) { this.innerHeight = value; }
  rect = rect();

  constructor(tag, document) {
    super();
    this.tagName = tag.toUpperCase();
    this.ownerDocument = document;
  }

  get children() { return this.childNodes.filter(node => node.nodeType === 1); }
  get firstChild() { return this.childNodes[0] ?? null; }
  get isConnected() {
    return this === this.ownerDocument.documentElement || Boolean(this.parentElement?.isConnected);
  }
  get textContent() { return this.childNodes.map(node => node.textContent).join(''); }
  set textContent(text) {
    this.childNodes = [];
    if (text) this.appendChild(this.ownerDocument.createTextNode(text));
  }

  appendChild(node) {
    node.parentElement = this;
    this.childNodes.push(node);
    return node;
  }

  remove() {
    if (this.parentElement) {
      this.parentElement.childNodes = this.parentElement.childNodes.filter(node => node !== this);
    }
    this.parentElement = null;
  }

  contains(node) {
    for (; node; node = node.parentElement) if (node === this) return true;
    return false;
  }

  setAttribute(key, value) { this.attrs[key] = String(value); }
  getAttribute(key) { return this.attrs[key] ?? null; }
  removeAttribute(key) { delete this.attrs[key]; }
  getBoundingClientRect() { return this.rect; }
  getClientRects() { return this.tagName === 'SPAN' ? [] : [this.rect]; }

  // A deliberately small selector engine, including grouped :is alternatives.
  // Browser layout is not simulated; the geometry cases below supply exact rects.
  matches(selector) { return splitSelector(selector, ',').some(part => matchesComplex(this, part)); }

  closest(selector) {
    for (let node = this; node; node = node.parentElement) if (node.matches(selector)) return node;
    return null;
  }
}

const document = new MockEvents();
document.documentElement = new MockElement('html', document);
document.body = document.documentElement.appendChild(new MockElement('body', document));
document.head = document.documentElement.appendChild(new MockElement('head', document));
document.fonts = new MockEvents();
document.hidden = false;
document.hasFocus = () => true;
const createdElements = [];
document.createElement = tag => {
  const element = new MockElement(tag, document);
  createdElements.push(element);
  return element;
};
document.createTextNode = data => ({
  nodeType: 3, data, parentElement: null,
  get textContent() { return this.data; },
  set textContent(value) { this.data = value; },
});
document.createTreeWalker = root => {
  const nodes = [];
  function walk(node) {
    for (const child of node.childNodes ?? []) {
      if (child.nodeType === 3) nodes.push(child);
      else walk(child);
    }
  }
  walk(root);
  let index = 0;
  return { nextNode: () => nodes[index++] ?? null };
};

let measurementCount = 0;
let glyphWidth = 8; // A font can finish loading without changing computed CSS or the editor box.
let rangeMode = 'normal';
document.createRange = () => {
  let node;
  let offset = 0;
  let end = null;
  let selected;
  return {
    setStart(value, index) { node = value; offset = index; end = null; selected = null; },
    collapse() { end = null; },
    setEnd(value, index) { end = index; },
    selectNode(value) { selected = value; },
    selectNodeContents(value) { node = value.firstChild ?? value; offset = 0; },
    getClientRects() {
      measurementCount += 1;
      if (rangeMode === 'throw') throw new Error('mock layout unavailable');
      if (rangeMode === 'none' || rangeMode === 'glyph' && end === null) return [];
      if (selected) return [selected.getBoundingClientRect()];
      const parent = node?.parentElement;
      const temporaryMirror = parent?.parentElement?.attrs['data-mx-cursor-measure']
        ? parent.parentElement : null;
      if (temporaryMirror) return [rect(temporaryMirror.firstChild.data.length * glyphWidth, 2, 0, 20)];
      const bounds = parent?.getBoundingClientRect();
      return bounds ? [rect(bounds.left + offset * glyphWidth, bounds.top + 2, end === null ? 0 : glyphWidth, 20)] : [];
    },
    getBoundingClientRect() { return rect(0, 0, 0, 0); },
  };
};

const window = new MockEvents();
window.innerWidth = 1000;
window.innerHeight = 800;
window.performance = { now: () => time };
window.visualViewport = Object.assign(new MockEvents(), {
  offsetTop: 0, offsetLeft: 0, width: 1000, height: 800,
});
document.defaultView = window;
window.document = document;
const computedStyle = {
  display: 'block', boxSizing: 'border-box', width: '200px', fontSize: '16px',
  lineHeight: '20px', paddingLeft: '0', paddingTop: '0', borderLeftWidth: '0',
  borderTopWidth: '0', whiteSpace: 'pre-wrap', direction: 'ltr', overflowY: 'visible',
};
window.getComputedStyle = element => ({
  ...computedStyle, display: ['BR', 'SPAN'].includes(element.tagName) ? 'inline' : 'block', ...element.computed,
});

// Explicitly stepped rAF: no wall-clock waits, background jobs, or browser needed.
let frameId = 0;
let time = 0;
const frames = new Map();
window.requestAnimationFrame = callback => {
  frames.set(++frameId, callback);
  return frameId;
};
window.cancelAnimationFrame = id => frames.delete(id);
function step() {
  time += 16;
  for (const [id, callback] of [...frames]) {
    frames.delete(id);
    callback(time);
  }
}
function flush() {
  let steps = 0;
  while (frames.size && steps++ < 200) step();
  assert.ok(steps < 200, 'rAF must converge and stop while idle');
}

class MockObserver {
  static all = [];
  constructor(callback) {
    this.callback = callback;
    this.disconnected = false;
    MockObserver.all.push(this);
  }
  observe(target, options) { this.target = target; this.options = options; }
  disconnect() { this.disconnected = true; }
}
window.MutationObserver = window.ResizeObserver = MockObserver;

const textarea = document.body.appendChild(new MockElement('textarea', document));
textarea.setAttribute('data-phase', 'input');
Object.assign(textarea, {
  value: 'abcdef', selectionStart: 1, selectionEnd: 4,
  selectionDirection: 'forward', rect: rect(100, 100),
});
const mirror = document.body.appendChild(new MockElement('div', document));
mirror.setAttribute('data-composer-mirror', 'true');
mirror.textContent = textarea.value;
mirror.rect = rect(100, 100);
document.activeElement = textarea;
let snapshot = {};
const subscribers = new Set();
const store = {
  getSnapshot: () => snapshot,
  subscribe(callback) {
    subscribers.add(callback);
    return () => subscribers.delete(callback);
  },
};
function update(next) {
  snapshot = next;
  for (const callback of subscribers) callback();
}

// Settings defaults, size mapping, clamps, and the exact smoothing formula.
assert.deepEqual(cursorModule.normalizeCursorSettings(), {
  cursorEnabled: true, cursorSmoothness: 45, cursorBlink: true, cursorSize: 'medium', width: 2,
});
assert.equal(cursorModule.normalizeCursorSettings({ cursorSmoothness: 0 }).cursorSmoothness, 15);
assert.equal(cursorModule.normalizeCursorSettings({ cursorSmoothness: 999 }).cursorSmoothness, 120);
assert.equal(cursorModule.normalizeCursorSettings({ cursorSmoothness: NaN }).cursorSmoothness, 45);
assert.equal(cursorModule.normalizeCursorSettings({ cursorSize: 'small' }).width, 1.5);
assert.equal(cursorModule.normalizeCursorSettings({ cursorSize: 'large' }).width, 2.5);
assert.equal(cursorModule.smoothingAlpha(0), 0);
assert.equal(cursorModule.smoothingAlpha(999), 1 - Math.exp(-50 / 45));


// Exactly the parent-owned CSS targets; a standalone Lexical editor stays native.
assert.deepEqual(cursorModule.EDITOR_SELECTORS, [
  'textarea[data-phase]', '[data-composer-input]', '[data-question-key] textarea', '[data-question-scroll] textarea',
]);
assert.equal(Object.isFrozen(cursorModule.EDITOR_SELECTORS), true);
const featureCSS = readFileSync(new URL('../src/styles/features.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const nativeCaretRule = featureCSS.match(/([^{}]+)\{[^{}]*caret-color\s*:\s*transparent\s*!important\s*;[^{}]*\}/);
assert.ok(nativeCaretRule, 'native caret hiding remains CSS-owned');
const nativeCaretSelectors = splitSelector(nativeCaretRule[1], ',').map(selector => selector.replace(
  /^html\[data-dsh-matrix\](?:\[data-mx-cursor-active="true"\]){1,2}\s+body\s+/, '',
));
assert.deepEqual(nativeCaretSelectors, cursorModule.EDITOR_SELECTORS, 'module and scoped CSS must have the same four targets');

// The blink itself belongs to CSS: one-second, step-end, half-on/half-off.
const styleRules = cssStyleRules(featureCSS);
const cursorBaseRule = styleRules.find(rule => splitSelector(rule.header, ',').some(selector => /\.mx-cursor$/.test(selector)));
assert.ok(cursorBaseRule, 'a scoped cursor base style exists');
const animation = cursorBaseRule.declarations.animation ?? '';
assert.ok(/(?:^|\s)mx-cursor-blink(?:\s|$)/.test(animation));
assert.ok(/(?:^|\s)(?:1s|1000ms)(?:\s|$)/.test(animation), 'CSS blink duration is exactly one second');
assert.ok(/(?:^|\s)step-end(?:\s|$)/.test(animation));
assert.ok(/(?:^|\s)infinite(?:\s|$)/.test(animation));
const blinkFrames = cssBlocks(featureCSS).find(block => /^@(?:-webkit-)?keyframes\s+mx-cursor-blink$/.test(block.header));
assert.ok(blinkFrames, 'scoped stylesheet defines blink keyframes');
const opacityStops = cssBlocks(blinkFrames.body).flatMap(block => splitSelector(block.header, ',').map(offset => ({
  at: offset === 'from' ? 0 : offset === 'to' ? 1 : Number.parseFloat(offset) / 100,
  opacity: Number(cssDeclarations(block.body).opacity),
}))).sort((left, right) => left.at - right.at);
for (const [phase, expected] of [[0, 1], [0.25, 1], [0.499, 1], [0.5, 0], [0.75, 0], [0.999, 0]]) {
  const stop = opacityStops.filter(frame => frame.at <= phase).at(-1);
  assert.equal(stop?.opacity, expected, 'step-end opacity at ' + phase + ' of the blink cycle');
}
const reducedMotionOverrides = styleRules.filter(rule => rule.context.some(header => /prefers-reduced-motion\s*:\s*reduce/.test(header))
  && /\.mx-cursor|\[data-mx-cursor/.test(rule.header)
  && Object.keys(rule.declarations).some(property => /^(?:animation(?:-|$)|opacity$|visibility$)/.test(property)));
assert.deepEqual(reducedMotionOverrides, [], 'reduced-motion CSS must not disable or replace cursor blinking');
assert.ok(!/(?:\.style\.opacity\s*=|["']?opacity["']?\s*:)/.test(source), 'cursor module must not own inline opacity');

for (const [tag, attrs, wrapperAttrs, expected] of [
  ['textarea', { 'data-phase': 'input' }, null, true],
  ['textarea', { 'data-composer-input': '' }, null, true],
  ['textarea', {}, { 'data-composer-input': '' }, true],
  ['textarea', {}, { 'data-question-key': 'answer' }, true],
  ['textarea', {}, { 'data-question-scroll': '' }, true],
  ['div', { 'data-lexical-editor': '', contenteditable: 'true' }, null, false],
  ['div', { 'data-lexical-editor': '', contenteditable: 'plaintext-only' }, null, false],
  ['div', { 'data-lexical-editor': '', contenteditable: 'true' }, { 'data-composer-input': '' }, true],
  ['div', { 'data-composer-input': '', contenteditable: 'true' }, null, true],
  ['div', { 'data-composer-input': '', contenteditable: 'plaintext-only' }, null, true],
  ['div', { contenteditable: 'true' }, { 'data-composer-input': '' }, true],
  ['div', { contenteditable: 'plaintext-only' }, { 'data-composer-input': '' }, true],
  ['textarea', {}, null, false],
  ['input', { 'data-phase': 'input' }, null, false],
  ['div', { contenteditable: 'true' }, null, false],
  ['div', { 'data-lexical-editor': '', contenteditable: 'false' }, null, false],
]) {
  const wrapper = document.body.appendChild(new MockElement('section', document));
  Object.assign(wrapper.attrs, wrapperAttrs);
  const input = wrapper.appendChild(new MockElement(tag, document));
  Object.assign(input.attrs, attrs);
  input.textContent = 'abc';
  Object.assign(input, { value: 'abc', selectionStart: 1, selectionEnd: 1 });
  document.activeElement = input;
  const fixture = cursorModule.mountSmoothCursor(store, {
    document, window, getSelection: () => ({ focusNode: input.firstChild, focusOffset: 1 }),
  });
  step();
  assert.equal(document.documentElement.getAttribute('data-mx-cursor-active') === 'true', expected,
    JSON.stringify({ tag, attrs, wrapperAttrs }));
  fixture.dispose();
  wrapper.remove();
}
document.activeElement = textarea;
assert.equal(cursorModule.smoothingAlpha(-50), 0);
assert.equal(cursorModule.smoothingAlpha(NaN), 1 - Math.exp(-16 / 45));
assert.equal(cursorModule.smoothingAlpha(10, 0), 1 - Math.exp(-10 / 15));
for (const fps of [30, 60, 120]) {
  let error = 1;
  for (let index = 0; index < fps / 10; index += 1) error *= 1 - cursorModule.smoothingAlpha(1000 / fps);
  assert.ok(Math.abs(error - Math.exp(-100 / 45)) < 1e-12, 'equal elapsed time at ' + fps + ' FPS');
}
assert.deepEqual(cursorModule.normalizeCursorSettings({ cursorColor: 'red', cursorAccent: '#000' }),
  cursorModule.normalizeCursorSettings(), 'color is not a configurable cursor setting');

// Incompatible host mirrors must not silently distort typography or line wraps.
const mirrorsBefore = () => createdElements.filter(node => node.attrs['data-mx-cursor-measure']).length;
let mirrorBaseline = mirrorsBefore();
mirror.computed = { fontWeight: 'bold' };
assert.equal(cursorModule.measureTextareaCaret(textarea).x, 132);
assert.equal(mirrorsBefore(), mirrorBaseline + 1);
mirror.computed = {};
mirror.clientWidth = 150;
mirrorBaseline = mirrorsBefore();
assert.equal(cursorModule.measureTextareaCaret(textarea).x, 132);
assert.equal(mirrorsBefore(), mirrorBaseline + 1);
mirror.clientWidth = 200;
const measuredMirror = createdElements.at(-2);
assert.equal(measuredMirror.style.all, 'initial');
assert.equal(measuredMirror.style.display, 'block');
assert.equal(document.body.children.some(node => node.attrs['data-mx-cursor-measure']), false);

// Official sibling mirror and both active-selection directions.
assert.equal(cursorModule.measureTextareaCaret(textarea).x, 132);
textarea.selectionDirection = 'backward';
assert.equal(cursorModule.measureTextareaCaret(textarea).x, 108);
textarea.selectionDirection = 'forward';
const handle = cursorModule.mountSmoothCursor(store, { document, window });
const cursor = document.body.children.find(element => element.id === 'dsh-matrix-cursor');
assert.ok(cursor);
assert.equal(cursor.style.visibility, 'hidden', 'initial display is visibility-owned until the first measured frame');
for (const event of ['input', 'compositionstart', 'compositionupdate', 'compositionend', 'keydown', 'pointerdown', 'click']) {
  assert.ok(document.events.get(event)?.some(listener => listener.capture === true || listener.capture?.capture === true),
    event + ' uses capture so a Lexical stopPropagation cannot suppress caret state updates');
}
assert.equal(document.head.children.length, 0, 'do not inject duplicate stylesheets/keyframes');
assert.equal(frames.size, 1);
step();
assert.equal(cursor.style.transform, 'translate3d(132.000px, 102.000px, 0)');
assert.equal(cursor.getAttribute('data-moving'), 'false');
assert.equal(cursor.getAttribute('data-composing'), 'false');
assert.equal(cursor.getAttribute('data-blink'), 'true');
assert.equal(cursor.style.animation, '', 'idle blinking belongs to the scoped Matrix stylesheet');
assert.equal(frames.size, 0);
assert.equal(cursor.style.background, 'var(--mx-accent,#c6ffd5)');
assert.equal(cursor.getAttribute('aria-hidden'), 'true');

// Coalesce events, interpolate without remeasurement, and stop after settling.
const beforeMove = measurementCount;
textarea.selectionEnd = 6;
document.fire('selectionchange');
document.fire('input');
assert.equal(frames.size, 1);
step();
assert.equal(cursor.getAttribute('data-moving'), 'true');
assert.equal(cursor.style.animation, 'none');
assert.notEqual(cursor.style.transform, 'translate3d(148.000px, 102.000px, 0)');
flush();
assert.equal(cursor.style.transform, 'translate3d(148.000px, 102.000px, 0)');
assert.equal(measurementCount, beforeMove + 1);

// A repeated textarea composition snapshot may schedule a frame, but it must
// not perform another Range/mirror measurement once its cached signature settles.
document.fire('compositionstart', { target: textarea, data: '' });
step();
flush();
const beforeIME = measurementCount;
for (let index = 0; index < 8; index += 1) {
  document.fire('compositionupdate', { target: textarea, data: '' });
  document.fire('input', { target: textarea, isComposing: true, data: '', inputType: 'insertCompositionText' });
  document.fire('selectionchange');
}
assert.equal(frames.size, 1, 'composition events coalesce, not freeze');
step();
assert.equal(measurementCount, beforeIME, 'unchanged textarea composition snapshots reuse their measured caret');
assert.equal(frames.size, 0);
assert.equal(cursor.getAttribute('data-composing'), 'true');
assert.equal(cursor.style.animation, 'none');
document.fire('compositionend', { target: textarea, data: textarea.value });
document.fire('input', { target: textarea, isComposing: false, data: textarea.value, inputType: 'insertCompositionText' });
flush();
update({ cursorBlink: false, cursorSize: 'small' });
flush();
assert.equal(cursor.style.width, '1.5px');
assert.equal(cursor.getAttribute('data-blink'), 'false');
update({ cursorEnabled: false });
assert.equal(cursor.style.visibility, 'hidden');
assert.equal(document.documentElement.getAttribute('data-mx-cursor-active'), null);
update({ cursorEnabled: true, cursorSize: 'large' });
flush();
assert.equal(cursor.style.width, '2.5px');

// Mirror placement is normalized; scrolling clips only the drawn vertical segment.
mirror.rect = rect(100, 88);
document.fire('focusin');
flush();
assert.equal(cursor.style.transform, 'translate3d(148.000px, 102.000px, 0)',
  'coordinates must be independent of sibling mirror placement');
textarea.scrollTop = 12;
document.fire('scroll');
flush();
assert.equal(cursor.style.transform, 'translate3d(148.000px, 100.000px, 0)');
assert.equal(cursor.style.height, '10px');
assert.equal(cursor.style.clipPath, undefined, 'direct clipping does not use clip-path');
textarea.scrollLeft = 9999;
document.fire('scroll');
flush();
assert.equal(cursor.style.visibility, 'hidden', 'hide a horizontally offscreen caret');
textarea.scrollLeft = 0;
textarea.scrollTop = 0;
document.fire('scroll');
flush();
assert.equal(cursor.style.visibility, 'visible');

// No official mirror for this second input: use and immediately remove the fallback.
const second = document.body.appendChild(new MockElement('textarea', document));
second.setAttribute('data-phase', 'question');
Object.assign(second, {
  value: 'abc', selectionStart: 0, selectionEnd: 2,
  selectionDirection: 'forward', rect: rect(400, 300),
});
document.activeElement = second;
document.fire('focusin');
step();
assert.equal(cursor.style.transform, 'translate3d(416.000px, 302.000px, 0)',
  'new focus must snap in one frame, never interpolate from the old editor');
assert.equal(frames.size, 0);
assert.equal(document.body.children.some(element => element.attrs['data-mx-cursor-measure']), false,
  'temporary mirror must be removed after successful measurement');
window.fire('blur');
update({ cursorBlink: true });
assert.equal(frames.size, 0);
assert.equal(cursor.style.visibility, 'hidden');
window.fire('focus');
flush();
document.fire('input');
assert.equal(frames.size, 1);

// Dispose must cancel pending work, remove every listener/observer/subscription,
// remove cursor DOM and root state, and be safe when called a second time.
handle.dispose();
handle.dispose();
assert.equal(frames.size, 0);
assert.equal(document.listenerCount + window.listenerCount
  + window.visualViewport.listenerCount + document.fonts.listenerCount, 0);
assert.equal(subscribers.size, 0);
assert.equal(document.documentElement.getAttribute('data-mx-cursor-active'), null);
assert.equal(document.body.children.includes(cursor), false);
assert.ok(MockObserver.all.every(observer => observer.disconnected));

// A failed fallback measurement must also leave no temporary DOM behind.
mirror.remove();
document.activeElement = textarea;
rangeMode = 'none';
const childrenBeforeFailure = document.body.children.length;
assert.equal(cursorModule.measureTextareaCaret(textarea), null);
assert.equal(document.body.children.length, childrenBeforeFailure);

// Lexical selection focus (backward selection), glyph fallback, empty editor,
// BR-only paragraph, and a composer contenteditable without a Lexical attribute.
rangeMode = 'normal';
const lexical = document.body.appendChild(new MockElement('div', document));
lexical.setAttribute('data-composer-input', 'true');
lexical.setAttribute('contenteditable', 'true');
lexical.rect = rect(100, 100, 200, 60);
lexical.textContent = 'abc';
const selection = {
  focusNode: lexical.firstChild, focusOffset: 1,
  anchorNode: lexical.firstChild, anchorOffset: 3,
};
const env = { document, window, getSelection: () => selection };
assert.equal(cursorModule.measureLexicalCaret(lexical, env).x, 108);
rangeMode = 'glyph';
assert.equal(cursorModule.measureLexicalCaret(lexical, env).x, 108);
rangeMode = 'none';
lexical.textContent = '';
selection.focusNode = lexical;
selection.focusOffset = 0;
assert.deepEqual(cursorModule.measureLexicalCaret(lexical, env), { x: 100, y: 100, height: 20 });
const paragraph = lexical.appendChild(new MockElement('p', document));
paragraph.rect = rect(100, 125, 200, 20);
const br = paragraph.appendChild(new MockElement('br', document));
br.rect = rect(100, 125, 0, 20);
selection.focusNode = paragraph;
assert.deepEqual(cursorModule.measureLexicalCaret(lexical, env), { x: 100, y: 125, height: 20 });
document.activeElement = lexical;
rangeMode = 'normal';
const lexicalHandle = cursorModule.mountSmoothCursor(store, env);
step();
assert.equal(document.documentElement.getAttribute('data-mx-cursor-active'), 'true',
  'recognize a composer contenteditable without data-lexical-editor');
lexicalHandle.dispose();
// Each non-mutating Lexical fallback is exercised independently.
rangeMode = 'none';
selection.focusNode = lexical;
selection.focusOffset = 1;
assert.deepEqual(cursorModule.measureLexicalCaret(lexical, env), { x: 100, y: 125, height: 20 },
  'root boundary retains the adjacent paragraph instead of jumping to editor origin');
paragraph.textContent = '';
const span = paragraph.appendChild(new MockElement('span', document));
span.rect = rect(100, 125, 200, 20);
const nestedBR = span.appendChild(new MockElement('br', document));
nestedBR.rect = rect(100, 125, 0, 20);
selection.focusNode = paragraph;
selection.focusOffset = 1;
assert.deepEqual(cursorModule.measureLexicalCaret(lexical, env), { x: 100, y: 125, height: 20 },
  'a nested lone BR is a placeholder, not an extra line');
selection.focusNode = nestedBR;
selection.focusOffset = 0;
assert.deepEqual(cursorModule.measureLexicalCaret(lexical, env), { x: 100, y: 125, height: 20 });
paragraph.textContent = 'text';
const lineBR = paragraph.appendChild(new MockElement('br', document));
lineBR.rect = rect(100, 125, 0, 20);
selection.focusNode = paragraph;
selection.focusOffset = 2;
assert.deepEqual(cursorModule.measureLexicalCaret(lexical, env), { x: 100, y: 145, height: 20 },
  'a real line break advances after the preceding line');

paragraph.textContent = '';
span.textContent = 'abc';
paragraph.appendChild(span);
selection.focusNode = paragraph;
selection.focusOffset = 1;
rangeMode = 'glyph';
assert.equal(cursorModule.measureLexicalCaret(lexical, env).x, 124,
  'an element boundary descends to an inline text glyph');
span.computed = { direction: 'rtl' };
selection.focusNode = span.firstChild;
selection.focusOffset = 1;
assert.equal(cursorModule.measureLexicalCaret(lexical, env).x, 100, 'RTL glyph uses the opposite edge');
span.computed = {};
selection.focusOffset = 0;
assert.equal(cursorModule.measureLexicalCaret(lexical, env).x, 100, 'forward glyph at offset zero');
span.textContent = 'a\nb';
selection.focusNode = span.firstChild;
selection.focusOffset = 2;
assert.equal(cursorModule.measureLexicalCaret(lexical, env).x, 116,
  'when the previous character is a newline, use the next glyph');
rangeMode = 'none';
span.textContent = 'abc';
const following = paragraph.appendChild(new MockElement('span', document));
following.textContent = 'def';
paragraph.rect = rect(100, 125, 200, 60);
selection.focusNode = span.firstChild;
selection.focusOffset = 3;
assert.equal(cursorModule.measureLexicalCaret(lexical, env).y, 125,
  'a local text end is not the end of a multi-span block');
selection.focusNode = following.firstChild;
selection.focusOffset = 3;
assert.equal(cursorModule.measureLexicalCaret(lexical, env).y, 165);
selection.focusNode = new MockElement('div', document);
assert.equal(cursorModule.measureLexicalCaret(lexical, env), null, 'ignore selections outside the editor');

// Scaled, padded, scrolled empty roots use CSS-pixel geometry in layer five.
const scaled = document.body.appendChild(new MockElement('div', document));
scaled.rect = rect(300, 200, 400, 120);
scaled.offsetWidth = 200;
scaled.offsetHeight = 60;
scaled.computed = { paddingLeft: '4px', paddingTop: '3px', borderLeftWidth: '2px', borderTopWidth: '1px' };
scaled.scrollTop = 2;
selection.focusNode = scaled;
selection.focusOffset = 0;
assert.deepEqual(cursorModule.measureLexicalCaret(scaled, env), { x: 312, y: 204, height: 40 });
scaled.remove();
rangeMode = 'normal';

function assertClean() {
  assert.equal(frames.size, 0, 'no rAF survives cleanup');
  assert.equal(document.listenerCount + window.listenerCount
    + window.visualViewport.listenerCount + document.fonts.listenerCount, 0, 'no event listener survives cleanup');
  assert.equal(subscribers.size, 0, 'no store subscriber survives cleanup');
  assert.equal(document.documentElement.getAttribute('data-mx-cursor-active'), null);
  assert.equal(document.body.children.some(node => node.id === 'dsh-matrix-cursor'
    || node.attrs['data-mx-cursor-measure']), false, 'no cursor or mirror DOM survives cleanup');
  assert.ok(MockObserver.all.every(observer => observer.disconnected), 'all observers disconnect');
}
assertClean();

// Chromium/Lexical pinyin workflow: follow the pre-edit Range focus every frame,
// including noncollapsed backward selections, then smoothly return to Chinese.
const pinyinEditor = document.body.appendChild(new MockElement('div', document));
pinyinEditor.setAttribute('data-composer-input', 'true');
pinyinEditor.setAttribute('data-lexical-editor', 'true');
pinyinEditor.setAttribute('contenteditable', 'true');
pinyinEditor.rect = rect(100, 200, 300, 80);
const pinyinParagraph = pinyinEditor.appendChild(new MockElement('p', document));
pinyinParagraph.rect = rect(100, 200, 300, 60);
const pinyinSpan = pinyinParagraph.appendChild(new MockElement('span', document));
pinyinSpan.rect = rect(100, 200, 300, 20);
const pinyinText = pinyinSpan.appendChild(document.createTextNode(''));
const pinyinSelection = {
  focusNode: pinyinText, focusOffset: 0, anchorNode: pinyinText, anchorOffset: 0,
  rangeCount: 1, isCollapsed: true,
};
function setPreedit(value, focus = value.length, anchor = focus) {
  pinyinText.data = value;
  Object.assign(pinyinSelection, {
    focusOffset: focus, anchorOffset: anchor, isCollapsed: focus === anchor,
  });
}
document.activeElement = pinyinEditor;
const pinyinHandle = cursorModule.mountSmoothCursor(store, {
  document, window, getSelection: () => pinyinSelection,
});
const pinyinCursor = document.body.children.find(node => node.id === 'dsh-matrix-cursor');
const pinyinClock = attachBlinkClock(pinyinCursor);
step();
assert.deepEqual(pinyinClock.resets, [0], 'entering initial blink resets only its own WAAPI clock');
assert.deepEqual(pinyinClock.unrelatedWrites, []);
assert.equal(cursorPoint(pinyinCursor).x, 100);
assert.equal(pinyinCursor.style.visibility, 'visible');
const lexicalMirrors = mirrorsBefore();
document.fire('compositionstart', { target: pinyinEditor, data: '' });
for (const preedit of ['z', 'zh', 'zhe', 'zhen', 'zheng', "zheng'", "zheng'z", "zheng'za",
  "zheng'zai", "zheng'zai'", "zheng'zai's", "zheng'zai'sh", "zheng'zai'shu",
  "zheng'zai'shu'", "zheng'zai'shu'r", "zheng'zai'shu'ru"]) {
  const from = cursorPoint(pinyinCursor).x;
  const before = measurementCount;
  setPreedit(preedit);
  document.fire('compositionupdate', { target: pinyinEditor, data: preedit });
  document.fire('input', { target: pinyinEditor, data: preedit, isComposing: true, inputType: 'insertCompositionText' });
  document.fire('selectionchange');
  document.fire('selectionchange');
  assert.equal(frames.size, 1, 'coalesce pre-edit events for ' + preedit);
  assert.equal(measurementCount, before, 'Range measurement waits for rAF, not a synchronous IME reflow');
  step();
  const point = cursorPoint(pinyinCursor);
  assert.equal(measurementCount, before + 1, 'measure the live focus exactly once for ' + preedit);
  assert.ok(point.x > from && point.x < 100 + preedit.length * 8, 'smoothly pursue, never freeze or snap, for ' + preedit);
  assert.equal(pinyinCursor.getAttribute('data-composing'), 'true');
  assert.equal(pinyinCursor.style.animation, 'none');
  assert.equal(pinyinCursor.style.visibility, 'visible');
  assert.equal(mirrorsBefore(), lexicalMirrors, 'Lexical composition uses Range, never a textarea mirror');
}
const lastPreeditMeasurements = measurementCount;
flush();
assert.equal(cursorPoint(pinyinCursor).x, 100 + pinyinText.data.length * 8);
assert.equal(measurementCount, lastPreeditMeasurements, 'interpolation frames do not remeasure unchanged DOM');
assert.equal(frames.size, 0, 'a stationary pre-edit caret also stops rAF');
const composingAnimationWrites = animationWrites(pinyinCursor);
setPreedit(pinyinText.data, 2, pinyinText.data.length);
const beforeBackward = measurementCount;
document.fire('selectionchange');
step();
assert.equal(measurementCount, beforeBackward + 1);
assert.ok(cursorPoint(pinyinCursor).x > 116 && cursorPoint(pinyinCursor).x < 100 + pinyinText.data.length * 8,
  'backward selection follows focusOffset, not the normalized range end');
flush();
assert.equal(cursorPoint(pinyinCursor).x, 116);
setPreedit(pinyinText.data, pinyinText.data.length, 0);
document.fire('selectionchange');
step();
assert.ok(cursorPoint(pinyinCursor).x > 116 && cursorPoint(pinyinCursor).x < 100 + pinyinText.data.length * 8);
flush();
assert.equal(cursorPoint(pinyinCursor).x, 100 + pinyinText.data.length * 8);
assert.equal(animationWrites(pinyinCursor), composingAnimationWrites, 'steady composition must not rewrite animation on each frame');
const beforeCommitPoint = cursorPoint(pinyinCursor).x;
const beforeCommitMeasurements = measurementCount;
setPreedit('正在输入');
document.fire('compositionend', { target: pinyinEditor, data: '正在输入' });
// Chromium may retain insertCompositionText on the final, non-composing input.
document.fire('input', { target: pinyinEditor, data: '正在输入', isComposing: false, inputType: 'insertCompositionText' });
document.fire('selectionchange');
assert.equal(frames.size, 1);
step();
assert.equal(measurementCount, beforeCommitMeasurements + 1);
assert.equal(pinyinCursor.getAttribute('data-composing'), 'false');
assert.ok(cursorPoint(pinyinCursor).x > 132 && cursorPoint(pinyinCursor).x < beforeCommitPoint,
  'compositionend requests smooth pursuit back to 正在输入, not an instant jump');
assert.equal(pinyinCursor.style.animation, 'none', 'moving after commit remains steadily lit');
flush();
assert.equal(cursorPoint(pinyinCursor).x, 132);
assert.equal(pinyinCursor.style.animation, '', 'steady -> blink clears the inline none exactly once');
assert.equal(animationWrites(pinyinCursor), composingAnimationWrites + 1);
for (let index = 0; index < 4; index += 1) {
  const resets = pinyinClock.resets.length;
  pinyinClock.elapse(750);
  document.fire('input', { target: pinyinEditor, data: '正在输入', isComposing: false, inputType: 'insertCompositionText' });
  document.fire('selectionchange');
  step();
  assert.equal(pinyinCursor.getAttribute('data-composing'), 'false', 'trailing insertCompositionText cannot re-enter IME');
  assert.equal(pinyinCursor.style.animation, '', 'real input restores blinking from the bright phase');
  assert.equal(pinyinClock.resets.length, resets + 1);
  assert.equal(pinyinClock.blink.currentTime, 0);
  assert.equal(frames.size, 0);
}

// Quiet layout/selection notifications are not keyboard activity. They must not
// rewrite identical DOM styles or restart either CSS or WAAPI animation clocks.
const quietMutation = MockObserver.all.at(-1);
const quietResize = MockObserver.all.at(-2);
const quietAnimationWrites = animationWrites(pinyinCursor);
const quietStyleWrites = pinyinCursor.styleWrites.length;
const quietClockQueries = pinyinClock.queries;
const quietClockResets = pinyinClock.resets.length;
pinyinClock.elapse(750);
for (let index = 0; index < 5; index += 1) {
  document.fire('selectionchange');
  window.fire('resize');
  quietResize.callback([]);
  quietMutation.callback([{ type: 'characterData', target: pinyinText }]);
  assert.equal(frames.size, 1);
  step();
  assert.equal(animationWrites(pinyinCursor), quietAnimationWrites, 'quiet MO/resize cannot rewrite animation');
  assert.equal(pinyinCursor.styleWrites.length, quietStyleWrites, 'quiet redraw is style-idempotent');
  assert.equal(pinyinClock.queries, quietClockQueries, 'quiet redraw does not query/restart WAAPI');
  assert.equal(pinyinClock.resets.length, quietClockResets);
  assert.equal(pinyinClock.blink.currentTime, 750);
  assert.equal(frames.size, 0);
}
const beforeStationaryKeyReset = pinyinClock.resets.length;
document.fire('keydown', { target: pinyinEditor, key: 'Shift', isComposing: false });
assert.equal(pinyinCursor.style.animation, 'none', 'a real key lights the caret immediately, even without movement');
step();
assert.equal(pinyinClock.resets.length, beforeStationaryKeyReset + 1);
assert.equal(pinyinClock.blink.currentTime, 0, 'the same-paint stationary key returns from the bright keyframe');
assert.equal(pinyinCursor.style.animation, '');
assert.deepEqual(pinyinClock.unrelatedWrites, [], 'unrelated animations retain their own timeline');
assert.equal(pinyinClock.unrelated.currentTime, 321);
const getPinyinAnimations = pinyinCursor.getAnimations;
pinyinCursor.getAnimations = () => { throw new Error('WAAPI unavailable'); };
document.fire('keydown', { target: pinyinEditor, key: 'Shift', isComposing: false });
assert.doesNotThrow(() => step(), 'CSS blink still works when getAnimations throws');
assert.equal(pinyinCursor.style.animation, '');
pinyinCursor.getAnimations = getPinyinAnimations;

// Missing compositionend must not deadlock the controller. Only isComposing=true
// enters on input; compositionupdate enters independently of compositionstart.
for (const [entry, entryOptions, exit, exitOptions] of [
  ['input', { isComposing: true, inputType: 'insertCompositionText' }, 'input', { isComposing: false, inputType: 'insertCompositionText' }],
  ['compositionupdate', {}, 'keydown', { key: 'a', code: 'KeyA', isComposing: false }],
  ['compositionstart', {}, 'pointerdown', {}],
  ['compositionupdate', {}, 'click', {}],
]) {
  setPreedit('ni');
  document.fire(entry, { target: pinyinEditor, data: 'ni', ...entryOptions });
  document.fire('selectionchange');
  step();
  assert.equal(pinyinCursor.getAttribute('data-composing'), 'true', entry + ' enters composition');
  flush();
  assert.equal(cursorPoint(pinyinCursor).x, 116);
  document.fire('keydown', { target: pinyinEditor, key: 'Process', isComposing: true });
  step();
  assert.equal(pinyinCursor.getAttribute('data-composing'), 'true', 'a genuinely composing key must not force an exit');
  setPreedit('正在输入');
  document.fire(exit, { target: pinyinEditor, data: '正在输入', ...exitOptions });
  document.fire('selectionchange');
  step();
  assert.equal(pinyinCursor.getAttribute('data-composing'), 'false', exit + ' safely exits even if compositionend is missing');
  flush();
  assert.equal(cursorPoint(pinyinCursor).x, 132);
  assert.equal(pinyinCursor.style.animation, '', exit + ' restores CSS blinking after convergence');
  assert.equal(frames.size, 0);
}
// Focus/visibility/settings safety exits cannot retain an abandoned IME mode.
for (const reason of ['blur', 'hidden', 'disable']) {
  setPreedit('ni');
  document.fire('input', { target: pinyinEditor, data: 'ni', isComposing: true, inputType: 'insertCompositionText' });
  step();
  assert.equal(pinyinCursor.getAttribute('data-composing'), 'true');
  const previousSnapshot = snapshot;
  if (reason === 'blur') window.fire('blur');
  else if (reason === 'hidden') { document.hidden = true; document.fire('visibilitychange'); }
  else update({ ...snapshot, cursorEnabled: false });
  assert.equal(pinyinCursor.getAttribute('data-composing'), 'false', reason + ' clears abandoned composition');
  assert.equal(pinyinCursor.style.visibility, 'hidden');
  assert.equal(frames.size, 0);
  setPreedit('正在输入');
  if (reason === 'blur') window.fire('focus');
  else if (reason === 'hidden') { document.hidden = false; document.fire('visibilitychange'); }
  else update(previousSnapshot);
  flush();
  assert.equal(pinyinCursor.getAttribute('data-composing'), 'false');
  assert.equal(pinyinCursor.style.visibility, 'visible');
  assert.equal(cursorPoint(pinyinCursor).x, 132);
  assert.equal(pinyinCursor.style.animation, '');
}
assert.equal(mirrorsBefore(), lexicalMirrors);
pinyinHandle.dispose();
pinyinEditor.remove();
assertClean();

// Textarea IME can start before the first frame. Cache the cheap signature;
// subsequent animation/duplicate events must not construct another mirror.
document.activeElement = second;
Object.assign(second, { value: '', selectionStart: 0, selectionEnd: 0, selectionDirection: 'forward' });
const earlyIME = cursorModule.mountSmoothCursor(store, { document, window });
const imeCursor = document.body.children.find(node => node.id === 'dsh-matrix-cursor');
const textareaClock = attachBlinkClock(imeCursor);
const mirrorsBeforeEarlyIME = mirrorsBefore();
document.fire('compositionstart', { target: second, data: '' });
assert.equal(frames.size, 1, 'compositionstart schedules the initial caret instead of freezing it');
step();
assert.equal(mirrorsBefore(), mirrorsBeforeEarlyIME + 1);
assert.equal(imeCursor.style.visibility, 'visible');
assert.equal(imeCursor.getAttribute('data-composing'), 'true');
const measuredInitialIME = measurementCount;
const cachedInitialIME = mirrorsBefore();
for (let index = 0; index < 8; index += 1) {
  document.fire('compositionupdate', { target: second, data: '' });
  document.fire('input', { target: second, data: '', isComposing: true, inputType: 'insertCompositionText' });
  document.fire('selectionchange');
}
assert.equal(frames.size, 1);
step();
assert.equal(mirrorsBefore(), cachedInitialIME, 'same value/selection/composition data reuses the mirror measurement');
assert.equal(measurementCount, measuredInitialIME);
assert.equal(frames.size, 0);
// The same literal pre-edit string as the desktop report also works in the
// legacy textarea/question-card path, with a single mirror per changed state.
for (const preedit of ['z', 'zheng', "zheng'zai'shu'ru"]) {
  const from = cursorPoint(imeCursor).x;
  const before = mirrorsBefore();
  Object.assign(second, { value: preedit, selectionStart: preedit.length, selectionEnd: preedit.length, selectionDirection: 'forward' });
  document.fire('compositionupdate', { target: second, data: preedit });
  document.fire('input', { target: second, data: preedit, isComposing: true, inputType: 'insertCompositionText' });
  document.fire('selectionchange');
  assert.equal(frames.size, 1);
  step();
  assert.equal(mirrorsBefore(), before + 1);
  assert.ok(cursorPoint(imeCursor).x > from && cursorPoint(imeCursor).x < 400 + preedit.length * 8);
  assert.equal(imeCursor.getAttribute('data-composing'), 'true');
  assert.equal(imeCursor.style.animation, 'none');
  flush();
  assert.equal(cursorPoint(imeCursor).x, 400 + preedit.length * 8);
  assert.equal(mirrorsBefore(), before + 1, 'no mirror rebuilds while the pre-edit caret converges');
  document.fire('compositionupdate', { target: second, data: preedit });
  document.fire('input', { target: second, data: preedit, isComposing: true, inputType: 'insertCompositionText' });
  step();
  assert.equal(mirrorsBefore(), before + 1, 'duplicate literal pinyin notifications reuse the textarea signature');
  assert.equal(frames.size, 0);
}
const textareaPinyinEnd = cursorPoint(imeCursor).x;
Object.assign(second, { value: '正在输入', selectionStart: 4, selectionEnd: 4 });
document.fire('compositionend', { target: second, data: '正在输入' });
document.fire('input', { target: second, data: '正在输入', isComposing: false, inputType: 'insertCompositionText' });
step();
assert.ok(cursorPoint(imeCursor).x > 432 && cursorPoint(imeCursor).x < textareaPinyinEnd, 'Han commit smoothly returns from the longer textarea pinyin');
flush();
assert.equal(cursorPoint(imeCursor).x, 432);
assert.equal(imeCursor.getAttribute('data-composing'), 'false');
assert.equal(imeCursor.style.animation, '');
// Restore the empty composing fixture before exercising each signature field.
Object.assign(second, { value: '', selectionStart: 0, selectionEnd: 0 });
document.fire('compositionstart', { target: second, data: '' });
flush();
function expectTextareaMirror(label, change, invalidate = () => document.fire('selectionchange')) {
  const before = mirrorsBefore();
  change();
  invalidate();
  assert.equal(frames.size, 1, label + ' schedules one frame');
  step();
  assert.equal(mirrorsBefore(), before + 1, label + ' invalidates the textarea measurement');
  const measured = measurementCount;
  flush();
  assert.equal(mirrorsBefore(), before + 1, label + ' does not rebuild mirrors during interpolation');
  assert.equal(measurementCount, measured, label + ' does not repeat Range layout while converging');
}
expectTextareaMirror('compositionData', () => {}, () => document.fire('compositionupdate', { target: second, data: 'draft' }));
expectTextareaMirror('value/selectionEnd', () => { second.value = 'abc'; second.selectionEnd = 2; });
assert.equal(cursorPoint(imeCursor).x, 416, 'textarea pre-edit movement is visible during composition');
expectTextareaMirror('selectionStart', () => { second.selectionStart = 1; });
expectTextareaMirror('selectionDirection', () => { second.selectionDirection = 'backward'; });
assert.equal(cursorPoint(imeCursor).x, 408);
expectTextareaMirror('equal-length value replacement', () => { second.value = 'xyz'; });
expectTextareaMirror('value.length', () => { second.value = 'xyzw'; });
expectTextareaMirror('scrollTop', () => { second.scrollTop = 4; });
expectTextareaMirror('scrollLeft', () => { second.scrollLeft = 4; });
expectTextareaMirror('clientWidth', () => { second.clientWidth = 180; });
const cacheMutation = MockObserver.all.at(-1);
expectTextareaMirror('resize layout revision', () => { second.computed = { lineHeight: '24px' }; }, () => window.fire('resize'));
assert.equal(createdElements.at(-2).style.lineHeight, '24px');
expectTextareaMirror('mutation layout revision', () => { second.computed = { lineHeight: '24px', fontWeight: 'bold' }; }, () => {
  cacheMutation.callback([{ type: 'attributes', attributeName: 'style', target: second }]);
});
const cachedChangingIME = mirrorsBefore();
const animationBeforeDuplicateIME = animationWrites(imeCursor);
for (let index = 0; index < 4; index += 1) {
  document.fire('compositionupdate', { target: second, data: 'draft' });
  document.fire('input', { target: second, data: 'draft', isComposing: true, inputType: 'insertCompositionText' });
  document.fire('selectionchange');
  step();
  assert.equal(mirrorsBefore(), cachedChangingIME, 'unchanged repeated textarea IME events do not create mirrors');
  assert.equal(frames.size, 0);
  assert.equal(animationWrites(imeCursor), animationBeforeDuplicateIME, 'repeated IME events retain the same steady mode');
}
Object.assign(second, {
  value: 'abc', selectionStart: 0, selectionEnd: 3, selectionDirection: 'forward',
  scrollTop: 0, scrollLeft: 0, clientWidth: 200, computed: {},
});
document.fire('compositionend', { target: second, data: 'abc' });
document.fire('input', { target: second, data: 'abc', isComposing: false, inputType: 'insertCompositionText' });
step();
assert.equal(imeCursor.getAttribute('data-composing'), 'false');
assert.ok(cursorPoint(imeCursor).x < 424, 'textarea commit remains interpolated rather than snapping');
flush();
assert.equal(cursorPoint(imeCursor).x, 424);
assert.equal(imeCursor.style.animation, '');
const cachedCommittedIME = mirrorsBefore();
for (let index = 0; index < 4; index += 1) {
  const resets = textareaClock.resets.length;
  textareaClock.elapse(750);
  document.fire('input', { target: second, data: 'abc', isComposing: false, inputType: 'insertCompositionText' });
  document.fire('selectionchange');
  step();
  assert.equal(imeCursor.getAttribute('data-composing'), 'false');
  assert.equal(mirrorsBefore(), cachedCommittedIME, 'duplicate non-composing inputs do not construct textarea mirrors');
  assert.equal(textareaClock.resets.length, resets + 1, 'real duplicate input restarts the bright phase once, without layout');
  assert.equal(imeCursor.style.animation, '');
  assert.equal(frames.size, 0);
}
const idleAnimationWrites = animationWrites(imeCursor);
for (let index = 0; index < 4; index += 1) {
  document.fire('selectionchange');
  step();
  assert.equal(imeCursor.getAttribute('data-composing'), 'false');
  assert.equal(mirrorsBefore(), cachedCommittedIME, 'duplicate committed inputs reuse the textarea signature');
  assert.equal(animationWrites(imeCursor), idleAnimationWrites, 'stationary duplicates do not restart CSS blink');
  assert.equal(frames.size, 0);
}

// Font metrics can change while all cheap signature inputs remain identical.
// loadingdone is the explicit invalidation signal; quiet events still reuse cache.
const fontSnapshot = JSON.stringify({
  value: second.value, start: second.selectionStart, end: second.selectionEnd,
  direction: second.selectionDirection, scrollTop: second.scrollTop, scrollLeft: second.scrollLeft,
  clientWidth: second.clientWidth, clientHeight: second.clientHeight,
  bounds: second.getBoundingClientRect(), computed: window.getComputedStyle(second),
});
const mirrorsBeforeFont = mirrorsBefore();
glyphWidth = 10;
document.fire('selectionchange');
step();
assert.equal(mirrorsBefore(), mirrorsBeforeFont, 'an unchanged signature does not force speculative mirror layout');
assert.equal(cursorPoint(imeCursor).x, 424);
document.fonts.fire('loadingdone');
assert.equal(frames.size, 1);
step();
assert.equal(mirrorsBefore(), mirrorsBeforeFont + 1, 'font loading invalidates otherwise identical cached typography');
flush();
assert.equal(cursorPoint(imeCursor).x, 430, 'new glyph metrics move the caret to the newly measured width');
assert.equal(JSON.stringify({
  value: second.value, start: second.selectionStart, end: second.selectionEnd,
  direction: second.selectionDirection, scrollTop: second.scrollTop, scrollLeft: second.scrollLeft,
  clientWidth: second.clientWidth, clientHeight: second.clientHeight,
  bounds: second.getBoundingClientRect(), computed: window.getComputedStyle(second),
}), fontSnapshot, 'font completion must not need a changed CSS declaration, box, value or selection');
glyphWidth = 8;
document.fonts.fire('loadingdone');
flush();
assert.equal(cursorPoint(imeCursor).x, 424);
assert.equal(mirrorsBefore(), mirrorsBeforeFont + 2);

// Unchanged textarea geometry under observer/resize noise neither rebuilds its
// mirror nor touches the blink timeline; this differs from real input activity.
const quietTextareaMirrors = mirrorsBefore();
const quietTextareaAnimationWrites = animationWrites(imeCursor);
const quietTextareaStyleWrites = imeCursor.styleWrites.length;
const quietTextareaClockResets = textareaClock.resets.length;
const quietTextareaQueries = textareaClock.queries;
textareaClock.elapse(750);
for (let index = 0; index < 4; index += 1) {
  window.fire('resize');
  cacheMutation.callback([{ type: 'attributes', attributeName: 'style', target: second }]);
  assert.equal(frames.size, 1);
  step();
  assert.equal(mirrorsBefore(), quietTextareaMirrors);
  assert.equal(animationWrites(imeCursor), quietTextareaAnimationWrites);
  assert.equal(imeCursor.styleWrites.length, quietTextareaStyleWrites);
  assert.equal(textareaClock.resets.length, quietTextareaClockResets);
  assert.equal(textareaClock.queries, quietTextareaQueries);
  assert.equal(textareaClock.blink.currentTime, 750);
  assert.equal(frames.size, 0);
}
assert.deepEqual(textareaClock.unrelatedWrites, []);

// Observe external layout/selector changes, but ignore our own mirror and styles.
const mutation = MockObserver.all.at(-1);
assert.ok(mutation.options.attributeFilter.includes('contenteditable'));
const ownMirror = new MockElement('div', document);
ownMirror.setAttribute('data-mx-cursor-measure', 'true');
mutation.callback([{ type: 'childList', target: document.body, addedNodes: [ownMirror], removedNodes: [] }]);
mutation.callback([{ type: 'attributes', target: imeCursor }]);
assert.equal(frames.size, 0, 'mirror/cursor mutations cannot create a self-sustaining rAF loop');
mutation.callback([{ type: 'childList', target: document.body, addedNodes: [new MockElement('p', document)] }]);
assert.equal(frames.size, 1, 'an ancestor layout mutation invalidates the cached point');
flush();
second.rect = rect(400.09, 300);
document.fire('input');
step();
assert.equal(imeCursor.style.transform, 'translate3d(424.090px, 302.000px, 0)');
assert.equal(frames.size, 0, 'sub-0.1px error snaps exactly and stops rAF');
second.rect = rect(400, 300);
second.removeAttribute('data-phase');
mutation.callback([{ type: 'attributes', target: second }]);
assert.equal(imeCursor.style.visibility, 'hidden');
assert.equal(frames.size, 0, 'unrecognized focused inputs must remain native');
second.setAttribute('data-phase', 'question');
document.fire('focusin');
step();
const button = lexical.appendChild(new MockElement('button', document));
document.activeElement = button;
document.fire('focusin');
assert.equal(imeCursor.style.visibility, 'hidden', 'a focusable child is not itself an editor');
assert.equal(frames.size, 0);
earlyIME.dispose();
mutation.callback([{ type: 'attributes', target: document.body }]);
assertClean();

// Vertical clipping combines a scaled overflow ancestor and visual viewport.
const scroller = document.body.appendChild(new MockElement('section', document));
scroller.rect = rect(0, 0, 1000, 100);
scroller.offsetHeight = 50;
scroller.clientHeight = 40;
scroller.clientTop = 2;
scroller.computed = { overflowY: 'hidden' };
const clipped = scroller.appendChild(new MockElement('textarea', document));
clipped.setAttribute('data-phase', 'input');
Object.assign(clipped, { value: 'abc', selectionStart: 1, selectionEnd: 1, rect: rect(200, 70, 200, 40) });
document.activeElement = clipped;
const clippedHandle = cursorModule.mountSmoothCursor(store, { document, window });
const clippedCursor = document.body.children.find(node => node.id === 'dsh-matrix-cursor');
step();
assert.equal(clippedCursor.style.transform, 'translate3d(208.000px, 72.000px, 0)');
assert.equal(clippedCursor.style.height, '12px');
window.visualViewport.offsetTop = 75;
window.visualViewport.height = 10;
window.visualViewport.fire('resize');
flush();
assert.equal(clippedCursor.style.transform, 'translate3d(208.000px, 75.000px, 0)');
assert.equal(clippedCursor.style.height, '9px');
window.visualViewport.offsetTop = 90;
window.visualViewport.fire('scroll');
flush();
assert.equal(clippedCursor.style.visibility, 'hidden', 'fully vertically clipped caret restores native rendering');
clippedHandle.dispose();
window.visualViewport.offsetTop = 0;
window.visualViewport.height = 800;
scroller.remove();
assertClean();

// Fallback mirrors retain terminal-newline sentinels, active ends and scrollbar width.
second.value = 'a\n';
second.selectionStart = second.selectionEnd = 2;
cursorModule.measureTextareaCaret(second);
assert.equal(createdElements.at(-1).textContent, '\u200b');
second.value = 'abc';
second.selectionStart = 1;
second.selectionEnd = 3;
second.selectionDirection = 'backward';
assert.equal(cursorModule.measureTextareaCaret(second).x, 408);
second.selectionDirection = 'forward';
second.clientWidth = 180;
second.computed = { borderLeftWidth: '2px', borderRightWidth: '2px', wordBreak: 'break-all' };
second.wrap = 'off';
cursorModule.measureTextareaCaret(second);
const scrollbarMirror = createdElements.at(-2);
assert.equal(scrollbarMirror.style.width, '184px', 'only client width plus borders is mirrored');
assert.equal(scrollbarMirror.style.whiteSpace, 'pre');
assert.equal(scrollbarMirror.style.wordBreak, 'break-all');
second.clientWidth = 200;
second.computed = {};
second.wrap = 'soft';
assertClean();
assert.throws(() => cursorModule.mountSmoothCursor({}), /getSnapshot/);
cursorModule.mountSmoothCursor(store, { document: null, window: null }).dispose();
assertClean();

// Mount failures, throwing measurements, remounts and object subscriptions clean up.
document.activeElement = second;
const makeRange = document.createRange;
document.createRange = () => { throw new Error('range construction failed'); };
const beforeThrow = document.body.children.length;
assert.throws(() => cursorModule.measureTextareaCaret(second), /range construction failed/);
assert.equal(document.body.children.length, beforeThrow, 'finally removes a failed temporary mirror');
document.createRange = makeRange;
assert.throws(() => cursorModule.mountSmoothCursor(store, {
  document, window, ResizeObserver: class { constructor() { throw new Error('resize unavailable'); } },
}), /resize unavailable/);
assertClean();
class BadResize extends MockObserver {
  observe() { throw new Error('cannot observe'); }
}
assert.throws(() => cursorModule.mountSmoothCursor(store, { document, window, ResizeObserver: BadResize }), /cannot observe/);
assertClean();
assert.throws(() => cursorModule.mountSmoothCursor({
  getSnapshot: () => ({}), subscribe() { throw new Error('subscribe failed'); },
}, { document, window }), /subscribe failed/);
assertClean();
const firstMount = cursorModule.mountSmoothCursor(store, { document, window });
const replacedCursor = document.body.children.find(node => node.id === 'dsh-matrix-cursor');
const secondMount = cursorModule.mountSmoothCursor(store, { document, window });
step();
assert.equal(subscribers.size, 1);
assert.equal(document.body.children.includes(replacedCursor), false);
firstMount.dispose();
assert.equal(document.documentElement.getAttribute('data-mx-cursor-active'), 'true', 'stale disposal cannot hide a newer cursor');
secondMount.dispose();
assertClean();
let objectUnsubscribed = false;
const objectSubscription = cursorModule.mountSmoothCursor({
  getSnapshot: () => ({}), subscribe: () => ({ unsubscribe() { objectUnsubscribed = true; } }),
}, { document, window });
objectSubscription.dispose();
assert.equal(objectUnsubscribed, true);
assertClean();
const throwingSubscription = cursorModule.mountSmoothCursor({
  getSnapshot: () => ({}), subscribe: () => () => { throw new Error('unsubscribe failed'); },
}, { document, window });
step();
assert.throws(() => throwingSubscription.dispose(), /unsubscribe failed/);
throwingSubscription.dispose();
assertClean();
assert.equal(createdElements.some(node => node.tagName === 'CANVAS'), false, 'cursor rendering is DOM-only');
for (const element of createdElements.filter(node => node.id === 'dsh-matrix-cursor')) {
  assert.deepEqual(element.styleWrites.filter(write => write.property === 'opacity'), [],
    'no lifecycle, IME, focus or clipping path may write cursor inline opacity');
}
assert.ok(!/cursorColor|cursorAccent|setInterval|setTimeout/.test(source), 'no color configuration or JS blink timer');

assert.ok(!source.includes('clipPath'), 'implementation must use direct vertical clipping');
assert.ok(!source.includes('@keyframes'), 'reuse Matrix CSS instead of injecting global keyframes');

console.log('PASS cursor: ' + assertionCount + ' assertions (Node built-ins; deterministic DOM mocks)');
