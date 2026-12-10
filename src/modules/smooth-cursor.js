// SPDX-License-Identifier: MIT
// Independent clean-room implementation. No third-party cursor code is used.

// Exactly the four native-caret hiding targets in features.css. A composer
// wrapper passes its inherited caret color to its textarea/editable descendants.
const EDITOR_SELECTORS = Object.freeze([
  'textarea[data-phase]',
  '[data-composer-input]',
  '[data-question-key] textarea',
  '[data-question-scroll] textarea',
]);
const EDITOR_SELECTOR = EDITOR_SELECTORS.join(',');
const MIRROR_SELECTOR = '[data-composer-mirror],[data-textarea-mirror],[data-caret-mirror],[data-phase-mirror],[data-mirror]';

// Mirror layout/typography, including explicit word-breaking and variable fonts.
// Wrap at clientWidth, not offsetWidth: a textarea scrollbar consumes line space.
const MIRROR_PROPERTIES = [
  'boxSizing', 'width', 'borderTopWidth', 'borderRightWidth',
  'borderBottomWidth', 'borderLeftWidth', 'paddingTop', 'paddingRight',
  'paddingBottom', 'paddingLeft', 'fontFamily', 'fontSize', 'fontWeight',
  'fontStyle', 'fontVariant', 'lineHeight', 'letterSpacing', 'wordSpacing',
  'textIndent', 'textTransform', 'textAlign', 'direction', 'tabSize',
  'wordBreak', 'fontStretch', 'fontKerning', 'fontFeatureSettings',
  'fontVariationSettings', 'textRendering', 'unicodeBidi',
];
const mounts = new WeakMap();
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const number = (value, fallback = 0) => Number.isFinite(parseFloat(value)) ? parseFloat(value) : fallback;

/** Normalize the store's public cursor settings without modifying its snapshot. */
function normalizeCursorSettings(snapshot = {}) {
  const source = snapshot?.settings ?? snapshot ?? {};
  const tau = Number(source.cursorSmoothness ?? 45);
  const size = source.cursorSize;
  return {
    cursorEnabled: source.cursorEnabled !== false,
    cursorSmoothness: Number.isFinite(tau) ? clamp(tau, 15, 120) : 45,
    cursorBlink: source.cursorBlink !== false,
    cursorSize: size === 'small' || size === 'large' ? size : 'medium',
    width: size === 'small' ? 1.5 : size === 'large' ? 2.5 : 2,
  };
}

/** Frame-rate-independent exponential smoothing; dt and tau are milliseconds. */
function smoothingAlpha(dt, tau = 45) {
  const delta = Number.isFinite(dt) ? clamp(dt, 0, 50) : 16;
  const duration = Number.isFinite(tau) ? clamp(tau, 15, 120) : 45;
  return 1 - Math.exp(-delta / duration);
}

function context(element, env = {}) {
  const document = env.document ?? element?.ownerDocument ?? env.window?.document ?? globalThis.document;
  const window = env.window ?? document?.defaultView ?? globalThis.window;
  return {
    document, window,
    style: env.getComputedStyle ?? (window?.getComputedStyle ? window.getComputedStyle.bind(window) : () => ({})),
  };
}

function usableRect(rect) {
  return rect && Number.isFinite(rect.left) && Number.isFinite(rect.top) && rect.height > 0;
}

function rangeRect(range) {
  try {
    const rects = range.getClientRects?.();
    for (const rect of Array.from(rects ?? [])) if (usableRect(rect)) return rect;
    const rect = range.getBoundingClientRect?.();
    return usableRect(rect) ? rect : null;
  } catch {
    return null;
  }
}

function lineHeight(style) {
  return number(style.lineHeight, number(style.fontSize, 16) * 1.2);
}

function caret(rect, x = rect.left, height = rect.height) {
  return { x, y: rect.top, height: Math.max(1, height) };
}

function textPoint(root, offset, document) {
  const walker = document.createTreeWalker(root, 4); // SHOW_TEXT, without a browser-global NodeFilter.
  let remaining = offset;
  let last = null;
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    last = node;
    if (remaining <= node.data.length) return [node, remaining];
    remaining -= node.data.length;
  }
  return last ? [last, last.data.length] : null;
}

function officialMirror(textarea, style, document, computed) {
  const parent = textarea.parentElement;
  if (!parent) return null;
  const value = textarea.value ?? '';
  const siblings = Array.from(parent.children).filter(node => node !== textarea);
  const candidates = siblings.filter(node => node.matches?.(MIRROR_SELECTOR));
  // Older official composers use an unlabelled, aria-hidden sibling mirror.
  candidates.push(...siblings.filter(node => !candidates.includes(node) && node.getAttribute?.('aria-hidden') === 'true'));
  for (const mirror of candidates) {
    const mirrorStyle = style(mirror);
    const typography = MIRROR_PROPERTIES.filter(property => !/^(boxSizing|width|border|padding)/.test(property));
    if (typography.some(property => (mirrorStyle[property] ?? '') !== (computed[property] ?? ''))) continue;
    const contentWidth = textarea.clientWidth - number(computed.paddingLeft) - number(computed.paddingRight);
    const mirrorWidth = mirror.clientWidth - number(mirrorStyle.paddingLeft) - number(mirrorStyle.paddingRight);
    if (Math.abs(contentWidth - mirrorWidth) > 1) continue;
    if (!mirror.matches?.(MIRROR_SELECTOR) && !/^(pre|pre-wrap|break-spaces)$/.test(mirrorStyle.whiteSpace ?? '')) continue;
    const text = mirror.textContent ?? '';
    if (!text.startsWith(value) || !/^[\n\r\u200b\ufeff]*$/.test(text.slice(value.length))) continue;
    const rect = mirror.getBoundingClientRect();
    if (!(rect.width > 0) || !(rect.height > 0)) continue;
    // A collapsed range at a terminal newline is inconsistent between engines;
    // the temporary mirror's trailing text sentinel handles that case instead.
    const offset = textarea.selectionDirection === 'backward' ? textarea.selectionStart : textarea.selectionEnd;
    if (offset > 0 && value[offset - 1] === '\n') continue;
    const point = textPoint(mirror, clamp(offset ?? 0, 0, value.length), document);
    if (!point) continue;
    const range = document.createRange();
    range.setStart(...point);
    range.collapse(true);
    const measured = rangeRect(range);
    if (measured) return { rect: measured, mirror, mirrorRect: rect, mirrorStyle };
  }
  return null;
}

/** Measure the active end of a textarea selection, in viewport CSS pixels. */
function measureTextareaCaret(textarea, env = {}) {
  const { document, style } = context(textarea, env);
  if (!document?.createRange || !textarea?.getBoundingClientRect) return null;
  const computed = style(textarea);
  const bounds = textarea.getBoundingClientRect();
  if (!(bounds.width > 0) || !(bounds.height > 0)) return null;
  const scaleX = textarea.offsetWidth > 0 ? bounds.width / textarea.offsetWidth : 1;
  const scaleY = textarea.offsetHeight > 0 ? bounds.height / textarea.offsetHeight : 1;
  const official = officialMirror(textarea, style, document, computed);
  if (official) {
    const { rect, mirror, mirrorRect, mirrorStyle } = official;
    const mirrorScaleX = mirror.offsetWidth > 0 ? mirrorRect.width / mirror.offsetWidth : 1;
    const mirrorScaleY = mirror.offsetHeight > 0 ? mirrorRect.height / mirror.offsetHeight : 1;
    const localX = (rect.left - mirrorRect.left) / mirrorScaleX
      - number(mirrorStyle.borderLeftWidth) - number(mirrorStyle.paddingLeft) + (mirror.scrollLeft || 0);
    const localY = (rect.top - mirrorRect.top) / mirrorScaleY
      - number(mirrorStyle.borderTopWidth) - number(mirrorStyle.paddingTop) + (mirror.scrollTop || 0);
    return {
      x: bounds.left + (number(computed.borderLeftWidth) + number(computed.paddingLeft) + localX - textarea.scrollLeft) * scaleX,
      y: bounds.top + (number(computed.borderTopWidth) + number(computed.paddingTop) + localY - textarea.scrollTop) * scaleY,
      height: Math.max(1, rect.height / mirrorScaleY * scaleY),
    };
  }

  const mirror = document.createElement('div');
  mirror.setAttribute('data-mx-cursor-measure', 'true');
  mirror.style.all = 'initial';
  for (const property of MIRROR_PROPERTIES) mirror.style[property] = computed[property];
  Object.assign(mirror.style, {
    display: 'block', position: 'fixed', left: '0', top: '0', margin: '0', visibility: 'hidden',
    pointerEvents: 'none', zIndex: '-2147483647', borderStyle: 'solid',
    borderColor: 'transparent', boxSizing: 'border-box', height: 'auto',
    minHeight: '0', minWidth: '0', maxWidth: 'none', maxHeight: 'none',
    overflow: 'hidden', whiteSpace: textarea.wrap === 'off' ? 'pre' : 'pre-wrap',
    overflowWrap: textarea.wrap === 'off' ? 'normal' : 'break-word',
  });
  const border = number(computed.borderLeftWidth) + number(computed.borderRightWidth);
  mirror.style.width = (textarea.clientWidth + border) + 'px';
  const value = textarea.value ?? '';
  const activeEnd = textarea.selectionDirection === 'backward' ? textarea.selectionStart : textarea.selectionEnd;
  const offset = clamp(activeEnd ?? 0, 0, value.length);
  mirror.appendChild(document.createTextNode(value.slice(0, offset)));
  const marker = document.createElement('span');
  // Retain the suffix so wrapping at the active selection end remains faithful.
  marker.textContent = value.slice(offset) || '\u200b';
  mirror.appendChild(marker);
  try {
    (document.body ?? document.documentElement).appendChild(mirror);
    const range = document.createRange();
    range.setStart(marker.firstChild, 0);
    range.collapse(true);
    const measured = rangeRect(range) ?? Array.from(marker.getClientRects?.() ?? []).find(usableRect);
    if (!measured) return null;
    const origin = mirror.getBoundingClientRect();
    return {
      x: bounds.left + (measured.left - origin.left - textarea.scrollLeft) * scaleX,
      y: bounds.top + (measured.top - origin.top - textarea.scrollTop) * scaleY,
      height: Math.max(1, measured.height * scaleY),
    };
  } finally {
    mirror.remove();
  }
}

function closestBlock(root, node, style) {
  let element = node?.nodeType === 1 ? node : node?.parentElement;
  while (element && element !== root) {
    if (/^(block|list-item|table-cell|flex|grid|flow-root)$/.test(style(element).display ?? '')) return element;
    element = element.parentElement;
  }
  return root;
}

function contentOrigin(element, style, end = false) {
  const rect = element.getBoundingClientRect();
  if (!(rect.width > 0) || !(rect.height > 0)) return null;
  const computed = style(element);
  const scaleX = element.offsetWidth > 0 ? rect.width / element.offsetWidth : 1;
  const scaleY = element.offsetHeight > 0 ? rect.height / element.offsetHeight : 1;
  const height = Math.max(1, lineHeight(computed) * scaleY);
  const left = rect.left + (number(computed.borderLeftWidth) + number(computed.paddingLeft)) * scaleX;
  const right = rect.right - (number(computed.borderRightWidth) + number(computed.paddingRight)) * scaleX;
  const align = computed.textAlign;
  const x = (align === 'center' ? (left + right) / 2
    : align === 'right' || ((align === 'start' || !align) && computed.direction === 'rtl') ? right : left)
    - (element.scrollLeft || 0) * scaleX;
  const top = rect.top + (number(computed.borderTopWidth) + number(computed.paddingTop)) * scaleY;
  const bottom = rect.bottom - (number(computed.borderBottomWidth) + number(computed.paddingBottom)) * scaleY;
  return { x, y: (end ? Math.max(top, bottom - height) : top) - (element.scrollTop || 0) * scaleY, height };
}

function glyphCaret(range, node, offset, editor, style) {
  if (node?.nodeType !== 3) return null;
  // A preceding newline has no useful glyph edge; try the following glyph.
  for (const previous of [true, false]) {
    const index = previous ? offset - 1 : offset;
    if (index < 0 || index >= node.data.length || /[\r\n]/.test(node.data[index])) continue;
    range.setStart(node, index);
    range.setEnd(node, index + 1);
    const glyph = rangeRect(range);
    if (glyph) {
      const rtl = style(node.parentElement ?? editor).direction === 'rtl';
      return caret(glyph, previous !== rtl ? glyph.right : glyph.left);
    }
  }
  return null;
}

function boundaryLeaf(node, start) {
  while (node?.childNodes?.length) node = node.childNodes[start ? 0 : node.childNodes.length - 1];
  return node;
}

function atBlockEnd(block, node, offset) {
  if (offset !== (node.nodeType === 3 ? node.data.length : node.childNodes.length)) return false;
  for (let child = node; child && child !== block; child = child.parentElement) {
    const siblings = child.parentElement?.childNodes;
    if (!siblings || siblings[siblings.length - 1] !== child) return false;
  }
  return true;
}

function placeholderBR(block) {
  let count = 0;
  const pending = [block];
  while (pending.length) {
    const node = pending.pop();
    if (node.nodeType === 3 && /[^\s\u200b\ufeff]/.test(node.data)) return false;
    if (node.tagName === 'BR') count += 1;
    pending.push(...(node.childNodes ?? []));
  }
  return count === 1;
}

/**
 * Five non-mutating Lexical fallbacks: collapsed focus range, adjacent glyph,
 * element/BR boundary, enclosing line block, then editor content origin.
 * Selection.focusNode/focusOffset preserves backward as well as forward ranges.
 */
function measureLexicalCaret(editor, env = {}) {
  const { document, window, style } = context(editor, env);
  const selection = env.getSelection?.() ?? window?.getSelection?.() ?? document?.getSelection?.();
  const node = selection?.focusNode;
  const offset = selection?.focusOffset ?? 0;
  if (!node || !editor?.contains(node) || !document?.createRange) return null;
  const range = document.createRange();
  try {
    // Layer 1: collapse at the focus, never at Range.end for a backward selection.
    range.setStart(node, offset);
    range.collapse(true);
    const measured = rangeRect(range);
    if (measured) return caret(measured);

    // Layer 2: a neighboring glyph supplies an edge when collapsed rects vanish.
    const glyph = glyphCaret(range, node, offset, editor, style);
    if (glyph) return glyph;

    // Layer 3: descend through inline wrappers, including nested BR placeholders.
    let neighbor = null;
    let start = false;
    if (node.nodeType === 1) {
      start = node.tagName === 'BR' ? offset === 0 : Boolean(node.childNodes[offset]);
      neighbor = node.tagName === 'BR' ? node : node.childNodes[offset] ?? node.childNodes[offset - 1];
      neighbor = boundaryLeaf(neighbor, start);
      if (neighbor?.nodeType === 1 && neighbor.tagName === 'BR') {
        range.selectNode(neighbor);
        const br = rangeRect(range) ?? neighbor.getBoundingClientRect();
        const block = closestBlock(editor, neighbor, style);
        const origin = contentOrigin(block, style);
        if (usableRect(br) && origin) {
          return { x: origin.x, y: br.top + (!start && !placeholderBR(block) ? origin.height : 0), height: origin.height };
        }
      } else if (neighbor?.nodeType === 3) {
        const edgeOffset = start ? 0 : neighbor.data.length;
        range.setStart(neighbor, edgeOffset);
        range.collapse(true);
        const edge = rangeRect(range);
        if (edge) return caret(edge);
        const adjacent = glyphCaret(range, neighbor, edgeOffset, editor, style);
        if (adjacent) return adjacent;
      }
    }

    // Layer 4: retain the adjacent paragraph even if the focus is the editor root.
    const block = closestBlock(editor, neighbor ?? node, style);
    if (block !== editor) {
      const end = neighbor ? !start : atBlockEnd(block, node, offset);
      const origin = contentOrigin(block, style, Boolean(block.textContent) && end);
      if (origin) return origin;
    }
    // Layer 5: an empty Lexical root, for which browsers may expose no Range rect.
    return contentOrigin(editor, style);
  } catch {
    return null;
  }
}

function clippingBounds(editor, style, window) {
  let top = 0;
  let bottom = window.innerHeight ?? editor.ownerDocument.documentElement.clientHeight;
  const viewport = window.visualViewport;
  if (viewport) {
    top = Math.max(top, viewport.offsetTop || 0);
    bottom = Math.min(bottom, (viewport.offsetTop || 0) + viewport.height);
  }
  for (let element = editor; element; element = element.parentElement) {
    const computed = style(element);
    if (element === editor && editor.tagName === 'TEXTAREA' || /^(auto|scroll|hidden|clip)$/.test(computed.overflowY ?? computed.overflow ?? '')) {
      const rect = element.getBoundingClientRect();
      const scale = element.offsetHeight > 0 ? rect.height / element.offsetHeight : 1;
      const innerTop = rect.top + (element.clientTop || number(computed.borderTopWidth)) * scale;
      top = Math.max(top, innerTop);
      bottom = Math.min(bottom, innerTop + element.clientHeight * scale);
    }
  }
  return { top, bottom };
}

/**
 * Mount one cursor per document. env can inject window, document,
 * getComputedStyle, getSelection, requestAnimationFrame, cancelAnimationFrame,
 * MutationObserver and ResizeObserver for browser/DOM tests. SSR is a no-op.
 */
function mountSmoothCursor(store, env = {}) {
  if (!store || typeof store.getSnapshot !== 'function' || typeof store.subscribe !== 'function') {
    throw new TypeError('mountSmoothCursor requires getSnapshot() and subscribe(callback)');
  }
  const { document, window, style } = context(null, env);
  if (!document?.createElement || !window) return { dispose() {} };
  const raf = env.requestAnimationFrame ?? env.raf ?? window.requestAnimationFrame?.bind(window);
  const caf = env.cancelAnimationFrame ?? env.caf ?? window.cancelAnimationFrame?.bind(window);
  const now = env.now ?? window.performance?.now?.bind(window.performance);
  if (!raf || !caf) return { dispose() {} };
  mounts.get(document)?.dispose();

  let settings = normalizeCursorSettings(store.getSnapshot());
  let disposed = false;
  let editor = null;
  let composing = false;
  let compositionData = '';
  let textareaCache = null;
  let frame = null;
  let dirty = false;
  let snap = true;
  let target = null;
  let position = null;
  let lastTime = null;
  let blinkMode = null;
  let focused = typeof document.hasFocus === 'function' ? document.hasFocus() : true;
  const listeners = [];
  const cursor = document.createElement('div');
  cursor.id = 'dsh-matrix-cursor';
  cursor.className = 'mx-cursor';
  cursor.setAttribute('data-mx-cursor', 'true');
  cursor.setAttribute('aria-hidden', 'true');
  Object.assign(cursor.style, {
    position: 'fixed', left: '0', top: '0', width: settings.width + 'px', height: '1px',
    margin: '0', padding: '0', border: '0', borderRadius: '0', pointerEvents: 'none',
    background: 'var(--mx-accent,#c6ffd5)', zIndex: '2147483647', visibility: 'hidden',
    transform: 'translate3d(0px, 0px, 0)', transformOrigin: '0 0',
  });
  // Matrix's scoped stylesheet owns blink keyframes and native-caret hiding.
  // Do not inject a second, globally named animation or unscoped caret rule.
  (document.body ?? document.documentElement).appendChild(cursor);
  const html = document.documentElement;
  const Resize = env.ResizeObserver ?? window.ResizeObserver;
  const Mutation = env.MutationObserver ?? window.MutationObserver;
  let resizeObserver = null;
  let mutationObserver = null;
  let unsubscribe;

  function ownNode(node) {
    return node === cursor || cursor.contains(node)
      || node?.nodeType === 1 && node.getAttribute('data-mx-cursor-measure') === 'true';
  }
  function ownMutation(record) {
    if (ownNode(record.target)) return true;
    const nodes = [...(record.addedNodes ?? []), ...(record.removedNodes ?? [])];
    return record.type === 'childList' && nodes.length > 0 && nodes.every(ownNode);
  }
  function onMutation(records) {
    if (disposed || !editor) return;
    if (!editor.isConnected || activeEditor() !== editor) { requestUpdate(true); return; }
    if (records.some(record => !ownMutation(record) && (editor.contains(record.target)
      || record.target.contains?.(editor) || record.target.matches?.(MIRROR_SELECTOR)))) requestUpdate();
  }

  function listen(object, event, callback, capture = false) {
    if (!object?.addEventListener) return;
    object.addEventListener(event, callback, capture);
    listeners.push(() => object.removeEventListener(event, callback, capture));
  }
  function cancel() {
    if (frame !== null) caf(frame);
    frame = null;
    lastTime = null;
  }
  function setStyle(property, value) {
    if (cursor.style[property] !== value) cursor.style[property] = value;
  }
  function state(moving = false) {
    // No repeated attribute writes: external animation observers must not see
    // an endless stream of identical cursor mutations while it is stationary.
    for (const [name, value] of [['data-moving', moving], ['data-composing', composing], ['data-blink', settings.cursorBlink]]) {
      const text = String(value);
      if (cursor.getAttribute(name) !== text) cursor.setAttribute(name, text);
    }
  }
  function hide() {
    state();
    setStyle('visibility', 'hidden');
    setStyle('animation', 'none');
    blinkMode = null;
    if (html.getAttribute('data-mx-cursor-active') !== null) html.removeAttribute('data-mx-cursor-active');
  }
  function pauseBlink() {
    if (blinkMode === 'blink') {
      setStyle('animation', 'none');
      blinkMode = 'steady';
    }
  }
  function activeEditor() {
    const active = document.activeElement;
    // Resolve only the actual editing host, never a focusable wrapper/button.
    if (!active || active.isConnected === false) return null;
    const editable = active.matches?.('[contenteditable="true"],[contenteditable="plaintext-only"]');
    if (active.tagName !== 'TEXTAREA' && !editable) return null;
    return active.matches?.(EDITOR_SELECTOR) || active.closest?.('[data-composer-input]') ? active : null;
  }
  function setEditor(next) {
    if (editor === next) return;
    editor = next;
    composing = false;
    compositionData = '';
    textareaCache = null;
    target = position = null;
    snap = true;
    cancel();
    hide();
    resizeObserver?.disconnect();
    if (editor) {
      for (let element = editor; element; element = element.parentElement) resizeObserver?.observe(element);
    }
  }
  function schedule() {
    if (!disposed && frame === null && settings.cursorEnabled && focused && editor && !document.hidden) {
      if (lastTime === null && position && !snap) {
        const time = now?.();
        if (Number.isFinite(time)) lastTime = time;
      }
      frame = raf(tick);
    }
  }
  function requestUpdate(instant = false, activity = false) {
    if (disposed) return;
    setEditor(activeEditor());
    if (!settings.cursorEnabled || !focused || !editor || document.hidden) { cancel(); hide(); return; }
    dirty = true;
    snap ||= instant;
    if (activity) pauseBlink();
    // Composition events are notifications, not a reason to freeze the caret.
    // rAF coalesces compositionupdate/input/selectionchange after the DOM commit.
    schedule();
  }
  function measureTextarea() {
    const value = editor.value ?? '';
    const bounds = editor.getBoundingClientRect();
    const computed = style(editor);
    // Read-only, small signature. Value equality also catches equal-length edits;
    // geometry and typography catch reflow/zoom/scroll without rebuilding a mirror
    // for repeated observer notifications whose actual layout is unchanged.
    const signature = JSON.stringify([
      editor.selectionStart, editor.selectionEnd, editor.selectionDirection, value.length,
      compositionData, editor.scrollTop, editor.scrollLeft, editor.clientWidth, editor.clientHeight,
      editor.offsetWidth, editor.offsetHeight, editor.wrap,
      bounds.left, bounds.top, bounds.width, bounds.height,
      ...MIRROR_PROPERTIES.map(property => computed[property] ?? ''),
    ]);
    if (textareaCache?.signature === signature && textareaCache.value === value) return textareaCache.point;
    const point = measureTextareaCaret(editor, env);
    textareaCache = point ? { signature, value, point } : null;
    return point;
  }
  function measure() {
    try {
      const point = editor.tagName === 'TEXTAREA' ? measureTextarea() : measureLexicalCaret(editor, env);
      if (!point || !Number.isFinite(point.x) || !Number.isFinite(point.y) || !(point.height > 0)) return null;
      return { ...point, clip: clippingBounds(editor, style, window) };
    } catch {
      return null;
    }
  }
  function draw(moving) {
    if (!settings.cursorEnabled || !focused || document.hidden || !position || !target) { hide(); return; }
    const visibleTop = Math.max(position.y, target.clip.top);
    const visibleBottom = Math.min(position.y + target.height, target.clip.bottom);
    const viewport = window.visualViewport;
    const viewportLeft = viewport?.offsetLeft || 0;
    const viewportRight = viewportLeft + (viewport?.width ?? window.innerWidth ?? html.clientWidth);
    if (visibleBottom <= visibleTop || position.x < viewportLeft || position.x + settings.width > viewportRight) { hide(); return; }
    state(moving);
    setStyle('width', settings.width + 'px');
    // Direct vertical clipping: retain the true animation position internally,
    // drawing only its visible segment. CSS alone owns the blinking opacity.
    setStyle('height', (visibleBottom - visibleTop) + 'px');
    setStyle('transform', 'translate3d(' + position.x.toFixed(3) + 'px, ' + visibleTop.toFixed(3) + 'px, 0)');
    setStyle('visibility', 'visible');
    if (html.getAttribute('data-mx-cursor-active') !== 'true') html.setAttribute('data-mx-cursor-active', 'true');
    const mode = settings.cursorBlink && !moving && !composing ? 'blink' : 'steady';
    if (mode !== blinkMode) {
      setStyle('animation', mode === 'blink' ? '' : 'none');
      blinkMode = mode;
      if (mode === 'blink') {
        // A key with no coordinate change can disable/re-enable CSS in one paint.
        // Reset only this opacity animation's clock, never force layout via width.
        // Quiet MO/Resize callbacks keep the same mode and do not restart blinking.
        try {
          for (const animation of cursor.getAnimations?.() ?? []) {
            if (animation.animationName === 'mx-cursor-blink') animation.currentTime = 0;
          }
        } catch { /* CSS starts from its bright keyframe on hosts without WAAPI. */ }
      }
    }
  }
  function tick(time) {
    frame = null;
    if (disposed) return;
    const next = activeEditor();
    if (next !== editor) { setEditor(next); dirty = true; }
    if (!settings.cursorEnabled || !focused || !editor?.isConnected || document.hidden) { cancel(); hide(); return; }
    if (dirty) {
      target = measure();
      dirty = false;
      if (!target) { position = null; lastTime = null; hide(); return; }
    }
    if (!target) return;
    if (snap || !position) {
      position = { x: target.x, y: target.y };
      snap = false;
    } else {
      const alpha = smoothingAlpha(lastTime === null ? 16 : time - lastTime, settings.cursorSmoothness);
      position.x += (target.x - position.x) * alpha;
      position.y += (target.y - position.y) * alpha;
    }
    const moving = Math.hypot(target.x - position.x, target.y - position.y) >= 0.1;
    if (!moving) position = { x: target.x, y: target.y };
    lastTime = moving ? time : null;
    draw(moving);
    if (moving) schedule();
  }
  function clearComposition() {
    composing = false;
    compositionData = '';
    state(cursor.getAttribute('data-moving') === 'true');
  }
  function compositionStart(event) {
    if (disposed || !settings.cursorEnabled || !focused || document.hidden) return;
    setEditor(activeEditor());
    if (!editor) return;
    composing = true;
    if (typeof event?.data === 'string') compositionData = event.data;
    state(cursor.getAttribute('data-moving') === 'true');
    requestUpdate(false, true);
  }
  function compositionEnd() {
    clearComposition();
    // Committed Han text can be narrower than its pre-edit pinyin. Glide back
    // from the current painted point instead of snapping across the input.
    requestUpdate(false, true);
  }
  function onFocusOut(event) {
    if (editor?.contains(event.relatedTarget)) return;
    setEditor(null);
  }
  function onSettings() {
    if (disposed) return;
    settings = normalizeCursorSettings(store.getSnapshot());
    cursor.style.width = settings.width + 'px';
    if (!settings.cursorEnabled) { clearComposition(); cancel(); hide(); snap = true; return; }
    requestUpdate();
  }

  listen(document, 'focusin', () => requestUpdate(true));
  listen(document, 'focusout', onFocusOut);
  for (const name of ['selectionchange', 'keyup', 'pointerup']) listen(document, name, () => requestUpdate());
  listen(document, 'keydown', event => {
    if (event.isComposing === false) clearComposition();
    requestUpdate(false, true);
  }, true);
  for (const name of ['pointerdown', 'click']) listen(document, name, event => {
    if (event.isComposing !== true) clearComposition();
    requestUpdate(false, true);
  }, true);
  listen(document, 'input', event => {
    // Chromium/Lexical can emit insertCompositionText *after* compositionend.
    // Explicit isComposing=false is authoritative; inputType never reopens IME.
    if (event.isComposing === true) compositionStart(event);
    else if (event.isComposing === false) clearComposition();
    requestUpdate(false, true);
  }, true);
  // Capture observes native IME notifications even if Lexical stops bubbling;
  // geometry is still read later, after the editor has committed its DOM update.
  listen(document, 'compositionstart', compositionStart, true);
  listen(document, 'compositionupdate', compositionStart, true);
  listen(document, 'compositionend', compositionEnd, true);
  listen(document, 'scroll', () => requestUpdate(), true);
  listen(window, 'scroll', () => requestUpdate(), true);
  listen(window, 'resize', () => requestUpdate());
  listen(window, 'blur', () => { focused = false; clearComposition(); cancel(); hide(); });
  listen(window, 'focus', () => { focused = true; requestUpdate(true); });
  listen(document, 'visibilitychange', () => {
    if (document.hidden) clearComposition();
    requestUpdate(true);
  });
  listen(window.visualViewport, 'resize', () => requestUpdate());
  listen(window.visualViewport, 'scroll', () => requestUpdate());
  listen(document.fonts, 'loadingdone', () => {
    // A loaded face can change glyph metrics without changing any computed CSS
    // string or textarea box size (fallback -> webfont). Invalidate explicitly.
    textareaCache = null;
    requestUpdate();
  });
  const handle = { dispose };
  try {
    resizeObserver = Resize ? new Resize(() => requestUpdate()) : null;
    mutationObserver = Mutation ? new Mutation(onMutation) : null;
    mutationObserver?.observe(document.documentElement, {
      childList: true, characterData: true, subtree: true, attributes: true,
      attributeFilter: ['class', 'style', 'hidden', 'dir', 'contenteditable', 'data-phase',
        'data-composer-input', 'data-question-key', 'data-question-scroll', 'data-lexical-editor'],
    });
    if (editor) for (let element = editor; element; element = element.parentElement) resizeObserver?.observe(element);
    unsubscribe = store.subscribe(onSettings);
    mounts.set(document, handle);
    requestUpdate(true);
  } catch (error) {
    dispose();
    throw error;
  }
  function dispose() {
    if (disposed) return;
    disposed = true;
    cancel();
    for (const remove of listeners.splice(0)) remove();
    resizeObserver?.disconnect();
    mutationObserver?.disconnect();
    try {
      if (typeof unsubscribe === 'function') unsubscribe();
      else unsubscribe?.unsubscribe?.();
    } finally {
      hide();
      cursor.remove();
      if (mounts.get(document)?.dispose === dispose) mounts.delete(document);
      editor = target = position = null;
      textareaCache = null;
      compositionData = '';
      composing = false;
    }
  }
  return handle;
}

module.exports = {
  EDITOR_SELECTORS, mountSmoothCursor, normalizeCursorSettings, smoothingAlpha,
  measureTextareaCaret, measureLexicalCaret,
};
