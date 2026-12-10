// SPDX-License-Identifier: MIT
// Independently implemented using public DOM APIs; no third-party source.

/** Smooth host follow-scroll without taking wheel/touch scrolling away from readers. */
function mountSmoothScroll(store, env = {}) {
  const win = env.window ?? globalThis.window;
  const doc = env.document ?? win?.document ?? globalThis.document;
  const now = env.now ?? (() => win?.performance?.now?.() ?? Date.now());
  const later = env.setTimeout ?? win?.setTimeout?.bind(win) ?? globalThis.setTimeout;
  const clear = env.clearTimeout ?? win?.clearTimeout?.bind(win) ?? globalThis.clearTimeout;
  const raf = env.requestAnimationFrame ?? win?.requestAnimationFrame?.bind(win)
    ?? ((fn) => later(() => fn(now()), 16));
  const caf = env.cancelAnimationFrame ?? win?.cancelAnimationFrame?.bind(win) ?? clear;
  const Observer = env.MutationObserver ?? win?.MutationObserver ?? globalThis.MutationObserver;
  const Resize = env.ResizeObserver ?? win?.ResizeObserver ?? globalThis.ResizeObserver;
  const selector = '[data-conversation-scroll]';
  const roots = new Map();
  let enabled = false;
  let disposed = false;
  let observer;
  let scanFrame = null;

  function containsMarker(node, name) {
    if (!node || node.nodeType !== 1) return false;
    if (node.hasAttribute?.(name)) return true;
    return [...(node.children ?? [])].some(child => containsMarker(child, name));
  }
  function attach(element) {
    const ownTop = Object.getOwnPropertyDescriptor(element, 'scrollTop');
    let descriptor = ownTop;
    for (let proto = Object.getPrototypeOf(element); !descriptor && proto; proto = Object.getPrototypeOf(proto)) {
      descriptor = Object.getOwnPropertyDescriptor(proto, 'scrollTop');
    }
    if (!descriptor || ownTop?.configurable === false) return null;
    let value = descriptor.value;
    const read = descriptor.get ? () => descriptor.get.call(element) : () => value;
    const write = descriptor.set ? next => descriptor.set.call(element, next)
      : descriptor.writable ? next => { value = next; } : null;
    if (!write) return null;
    const originalMethods = new Map();
    const anchor = element.style.getPropertyValue('overflow-anchor');
    const anchorPriority = element.style.getPropertyPriority('overflow-anchor');
    const behavior = element.style.getPropertyValue('scroll-behavior');
    const behaviorPriority = element.style.getPropertyPriority('scroll-behavior');
    const listeners = [];
    let live = true, frame = null, releaseTimer = null;
    let held = false, intentUntil = -Infinity, touchY = null;
    let flow = null, spacer = null, resize, contentObserver;
    let lastFlowHeight = null;
    let bindingsDirty = true, growthPending = false, moving = false, exponential = false;
    let target = 0, lastTime = now();
    let lastTop = read();
    let lastMax = Math.max(0, element.scrollHeight - element.clientHeight);
    let following = lastMax - lastTop <= 25;

    function measure() {
      // One read phase. No geometry getter is called after writeNative in a tick.
      const scrollHeight = element.scrollHeight;
      const clientHeight = element.clientHeight;
      const current = read();
      return { max: Math.max(0, scrollHeight - clientHeight), current };
    }
    function compensation() {
      return !!flow?.hasAttribute?.('data-chat-motion')
        || (parseFloat(spacer?.style?.getPropertyValue('height') ?? spacer?.style?.height ?? '') || 0) > 0;
    }
    function cancelMotion() {
      if (frame !== null) caf(frame);
      frame = null;
      moving = growthPending = false;
    }
    function writeNative(next, max) {
      // next is already clamped using the read-phase snapshot. Remember the
      // calculated landing, not a forced-layout verification after the setter.
      lastTop = next;
      lastMax = max;
      write(next);
    }
    function queueFrame() {
      if (live && frame === null) { lastTime = now(); frame = raf(tick); }
    }
    function syncBindings() {
      bindingsDirty = false;
      let nextFlow = null, nextSpacer = null;
      const stack = [...(element.children ?? [])].reverse();
      while (stack.length) {
        const node = stack.pop();
        if (!node || node.nodeType !== 1 || node.hasAttribute?.('data-conversation-scroll')) continue;
        if (!nextFlow && node.hasAttribute?.('data-chat-flow')) nextFlow = node;
        if (!nextSpacer && node.hasAttribute?.('data-chat-turn-spacer')) nextSpacer = node;
        if (nextFlow && nextSpacer) break;
        const children = node.children ?? [];
        for (let index = children.length - 1; index >= 0; index--) stack.push(children[index]);
      }
      if (flow !== nextFlow) {
        if (flow) resize?.unobserve?.(flow);
        flow = nextFlow;
        lastFlowHeight = null;
        if (flow) resize?.observe(flow);
      }
      spacer = nextSpacer;
    }
    function tick() {
      frame = null;
      if (!live) return;
      if (bindingsDirty) syncBindings();
      if (held) { growthPending = false; return; }
      if (!moving && !(growthPending && following)) { growthPending = false; return; }
      const time = now();
      const dt = Math.max(1, Math.min(48, time - lastTime));
      lastTime = time;
      const metrics = measure();
      if (compensation()) { moving = growthPending = false; return; }
      if (growthPending && following) {
        target = metrics.max;
        exponential = moving ? exponential || target - metrics.current >= 800 : target - metrics.current >= 800;
        moving = target > metrics.current + 0.5;
      }
      growthPending = false;
      const destination = Math.min(metrics.max, Math.max(0, target));
      const distance = destination - metrics.current;
      // Growth smoothing is monotonic downward. Shrink/anchor compensation is
      // native work, never an asynchronous upward animation or a bounce to max.
      if (distance < -0.5) { moving = false; lastTop = metrics.current; lastMax = metrics.max; return; }
      if (distance <= 0.5) {
        moving = false;
        if (distance >= 0) writeNative(destination, metrics.max);
        else { lastTop = metrics.current; lastMax = metrics.max; }
        return;
      }
      const step = exponential ? distance * (1 - Math.exp(-dt / 130))
        : Math.min(distance * (1 - Math.exp(-dt / 70)), 1.2 * dt);
      const next = Math.min(destination, metrics.current + step);
      writeNative(next, metrics.max);
      frame = raf(tick);
    }
    function onResize(entries) {
      if (!live) return;
      if (!entries?.length) { onGrowth(); return; }
      let growth = false;
      for (const entry of entries) {
        if (entry.target === flow) {
          const height = entry.contentRect?.height;
          if (typeof height === 'number' && Number.isFinite(height) && height > 0) {
            const previous = lastFlowHeight;
            lastFlowHeight = height;
            // Collapse animation may report every frame. Cache its delivered
            // height only: no growth work, scroll metrics or new RAF for shrink.
            if (previous != null && height <= previous) continue;
          } else lastFlowHeight = null;
        }
        growth = true;
      }
      if (growth) onGrowth();
    }
    function onGrowth() {
      if (!live || held || !following) return;
      if (compensation()) { cancelMotion(); return; }
      growthPending = true;
      queueFrame();
    }
    function settle(metrics = measure()) {
      if (!live || now() < intentUntil || metrics.max - metrics.current > 45) return;
      held = false;
      following = true;
      if (compensation()) return;
      target = metrics.max;
      exponential = false;
      moving = target > metrics.current + 0.5;
      if (moving) queueFrame();
    }
    function readerIntent() {
      if (!live) return;
      held = true; following = false; intentUntil = now() + 700;
      cancelMotion();
      if (releaseTimer !== null) clear(releaseTimer);
      releaseTimer = later(() => { releaseTimer = null; if (live) settle(); }, 700);
    }
    function request(next, instant = false, relative = false) {
      if (!live) return;
      // Host fold code may create the spacer and write scrollTop in one stack,
      // before the MO checkpoint. Flush only our local queued records so the
      // synchronous compensation contract also holds for a newly mounted flow.
      const pending = contentObserver?.takeRecords?.() ?? [];
      if (pending.length) onContent(pending);
      if (bindingsDirty) syncBindings();
      const metrics = measure();
      const numeric = Number(next);
      const destination = Math.max(0, Math.min(metrics.max, (relative ? metrics.current : 0) + (Number.isFinite(numeric) ? numeric : 0)));
      const upward = destination < metrics.current - 0.5;
      const sync = upward || instant || compensation() || Math.abs(destination - metrics.current) <= 0.5;
      // Official jump/fold code writes and immediately reads scrollTop to size
      // its turn spacer. These paths must land synchronously, even while held.
      if (sync) {
        cancelMotion();
        following = !held && metrics.max - destination <= 25;
        writeNative(destination, metrics.max);
        return;
      }
      if (held && now() >= intentUntil && metrics.max - metrics.current <= 45) held = false;
      if (held) return;
      const tail = destination > metrics.current && metrics.max - destination <= 45;
      if (!tail) {
        cancelMotion(); following = false;
        writeNative(destination, metrics.max);
        return;
      }
      following = true;
      growthPending = false;
      target = destination;
      exponential = moving ? exponential || destination - metrics.current >= 800 : destination - metrics.current >= 800;
      moving = true;
      queueFrame();
    }
    function scrollMethod(relative, args) {
      if (!live) return;
      const options = args[0] !== null && typeof args[0] === 'object' ? args[0] : null;
      const left = options ? options.left : args[0];
      const top = options ? options.top : args[1];
      if (left !== undefined) {
        const number = Number(left);
        element.scrollLeft = (relative ? element.scrollLeft : 0) + (Number.isFinite(number) ? number : 0);
      }
      if (top !== undefined) request(top, options?.behavior === 'instant', relative);
    }
    function onScroll(event) {
      if (!live || (event?.target && event.target !== element)) return;
      const metrics = measure();
      const clamped = metrics.max < lastMax - 0.5 && lastTop > metrics.max - 0.5;
      const upward = metrics.current < lastTop - 0.5 && !clamped;
      const downward = metrics.current > lastTop + 0.5;
      lastTop = metrics.current; lastMax = metrics.max;
      if (upward) readerIntent();
      else if (metrics.max - metrics.current <= 45 && (downward || (held && now() >= intentUntil))) {
        held = false; intentUntil = -Infinity; settle(metrics);
      }
    }
    function onKey(event) {
      const active = doc.activeElement;
      if (!element.contains(event.target) && !element.contains(active) && event.target !== doc.body && event.target !== doc.documentElement) return;
      const input = event.target?.closest?.('input, textarea, select, [contenteditable]:not([contenteditable="false"])');
      if (input || event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
      if (['ArrowUp', 'PageUp', 'Home'].includes(event.key) || ((event.key === ' ' || event.key === 'Spacebar') && event.shiftKey)) readerIntent();
    }
    function listen(node, type, fn, options) {
      node?.addEventListener?.(type, fn, options);
      listeners.push(() => node?.removeEventListener?.(type, fn, options));
    }
    function onContent(changes) {
      if (!live) return;
      let real = false, rebind = !!flow && !element.contains(flow) || !!spacer && !element.contains(spacer);
      for (const change of changes) {
        const nodes = [...(change.addedNodes ?? []), ...(change.removedNodes ?? [])];
        real = true;
        if (change.type === 'attributes' && ['data-chat-flow', 'data-chat-turn-spacer'].includes(change.attributeName)) rebind = true;
        if (nodes.some(node => node === flow || node === spacer || node?.contains?.(flow) || node?.contains?.(spacer))) rebind = true;
        const search = !flow || change.target === element || change.target === flow || !flow.contains(change.target);
        if (search && nodes.some(node => containsMarker(node, 'data-chat-flow') || containsMarker(node, 'data-chat-turn-spacer'))) rebind = true;
      }
      if (rebind) { bindingsDirty = true; queueFrame(); }
      // RO owns established-flow growth. The no-RO/legacy fallback coalesces
      // source changes into the RAF read phase; this callback never reads layout.
      if (real && (!Resize || !flow) && following && !held) { growthPending = true; queueFrame(); }
    }
    function restore() {
      live = false; following = false;
      resize?.disconnect(); contentObserver?.disconnect(); flow = spacer = null;
      cancelMotion();
      if (releaseTimer !== null) clear(releaseTimer);
      releaseTimer = null;
      for (const remove of listeners) remove();
      for (const [name, original] of originalMethods) {
        if (original) Object.defineProperty(element, name, original); else delete element[name];
      }
      if (ownTop) Object.defineProperty(element, 'scrollTop', ownTop); else delete element.scrollTop;
      if (anchor) element.style.setProperty('overflow-anchor', anchor, anchorPriority); else element.style.removeProperty('overflow-anchor');
      if (behavior) element.style.setProperty('scroll-behavior', behavior, behaviorPriority); else element.style.removeProperty('scroll-behavior');
    }
    try {
      Object.defineProperty(element, 'scrollTop', { configurable: true, enumerable: descriptor.enumerable ?? true, get: read, set: next => request(next) });
      for (const [name, relative] of [['scrollTo', false], ['scrollBy', true]]) {
        originalMethods.set(name, Object.getOwnPropertyDescriptor(element, name));
        Object.defineProperty(element, name, { configurable: true, writable: true, enumerable: originalMethods.get(name)?.enumerable ?? false,
          value: function (...args) { scrollMethod(relative, args); } });
      }
      element.style.setProperty('overflow-anchor', 'none');
      element.style.setProperty('scroll-behavior', 'auto', 'important');
      listen(element, 'scroll', onScroll, { passive: true });
      listen(element, 'wheel', event => { if (event.deltaY) readerIntent(); }, { passive: true });
      listen(element, 'touchstart', event => { touchY = event.touches?.[0]?.clientY ?? null; if (touchY !== null) readerIntent(); }, { passive: true });
      listen(element, 'touchmove', event => { const next = event.touches?.[0]?.clientY ?? null; if (touchY !== null && next !== null && next !== touchY) readerIntent(); touchY = next; }, { passive: true });
      listen(element, 'touchend', () => { touchY = null; }, { passive: true });
      listen(element, 'touchcancel', () => { touchY = null; }, { passive: true });
      listen(doc, 'keydown', onKey);
      if (Resize) { resize = new Resize(onResize); resize.observe(element); }
      if (Observer) {
        contentObserver = new Observer(onContent);
        contentObserver.observe(element, { childList: true, subtree: true, characterData: !Resize, attributes: true,
          ...(Resize ? { attributeFilter: ['data-chat-flow', 'data-chat-turn-spacer'] } : {}) });
      }
      syncBindings();
    } catch { restore(); return null; }
    return restore;
  }
  function scan() {
    scanFrame = null;
    if (!enabled || disposed) return;
    const found = new Set(doc.querySelectorAll(selector));
    for (const [root, remove] of roots) {
      if (!found.has(root)) { remove(); roots.delete(root); }
    }
    for (const root of found) {
      if (roots.has(root)) continue;
      const remove = attach(root);
      if (remove) roots.set(root, remove);
    }
  }
  function stop() {
    observer?.disconnect();
    observer = undefined;
    if (scanFrame !== null) caf(scanFrame);
    scanFrame = null;
    for (const remove of roots.values()) remove();
    roots.clear();
  }
  function update() {
    if (disposed) return;
    const next = store.getSnapshot()?.smoothScrollEnabled !== false;
    if (next === enabled || !doc) return;
    enabled = next;
    if (!enabled) { stop(); return; }
    scan();
    if (Observer && doc.documentElement) {
      const active = new Observer(changes => {
        if (observer !== active || !enabled || disposed) return;
        const relevant = changes.some(change => {
          if (change.type === 'attributes') return change.attributeName === 'data-conversation-scroll';
          const nodes = [...(change.addedNodes ?? []), ...(change.removedNodes ?? [])];
          const owner = (change.target?.nodeType === 1 ? change.target : change.target?.parentElement)?.closest?.(selector);
          // The local root observer owns its flow. A Markdown tail replacement
          // inside an already attached scroller is not a document-root change.
          if (owner && roots.has(owner)) return nodes.some(node => node?.hasAttribute?.('data-conversation-scroll'));
          return nodes.some(node => containsMarker(node, 'data-conversation-scroll'));
        });
        if (relevant && scanFrame === null) scanFrame = raf(scan);
      });
      observer = active;
      observer.observe(doc.documentElement, {
        childList: true, subtree: true, attributes: true, attributeFilter: ['data-conversation-scroll'],
      });
    }
  }
  const unsubscribe = store.subscribe(update);
  update();
  return { dispose() {
    if (disposed) return;
    disposed = true;
    enabled = false;
    if (typeof unsubscribe === 'function') unsubscribe();
    stop();
  } };
}

module.exports = { mountSmoothScroll };
