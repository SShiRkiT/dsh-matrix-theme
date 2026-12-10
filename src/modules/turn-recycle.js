// SPDX-License-Identifier: MIT
// Independently implemented using public DOM APIs; no third-party source.

/** Keep turn nodes in place; only skip painting cold, distant, inactive turns. */
function mountTurnRecycle(store, env = {}) {
  const win = env.window ?? globalThis.window;
  const doc = env.document ?? win?.document ?? globalThis.document;
  const now = env.now ?? (() => win?.performance?.now?.() ?? Date.now());
  const later = env.setTimeout ?? win?.setTimeout?.bind(win) ?? globalThis.setTimeout;
  const clear = env.clearTimeout ?? win?.clearTimeout?.bind(win) ?? globalThis.clearTimeout;
  const raf = env.requestAnimationFrame ?? win?.requestAnimationFrame?.bind(win)
    ?? ((fn) => later(() => fn(now()), 16));
  const caf = env.cancelAnimationFrame ?? win?.cancelAnimationFrame?.bind(win) ?? clear;
  const Mutation = env.MutationObserver ?? win?.MutationObserver ?? globalThis.MutationObserver;
  const Intersection = env.IntersectionObserver ?? win?.IntersectionObserver ?? globalThis.IntersectionObserver;
  const Resize = env.ResizeObserver ?? win?.ResizeObserver ?? globalThis.ResizeObserver;
  const scrollSelector = '[data-conversation-scroll]';
  const realTurnSelector = '[data-chat-flow-kind][data-chat-turn]';
  const turnSelector = realTurnSelector + ', [data-turn-id], [data-conversation-turn], [data-turn]';
  const strongSelector = realTurnSelector + ', [data-turn-id], [data-conversation-turn]';
  const flowSelector = '[data-chat-flow], [data-slot="conversation.chat.flow"]';
  const activeStates = new Set(['running', 'pending', 'streaming', 'loading', 'working', 'in-progress', 'in_progress']);
  const structuralAttributes = ['data-conversation-scroll', 'data-chat-flow', 'data-chat-flow-kind', 'data-chat-turn',
    'data-turn-id', 'data-conversation-turn', 'data-turn', 'data-state', 'data-streaming', 'data-status', 'aria-busy', 'hidden', 'inert', 'aria-hidden'];
  const properties = ['content-visibility', 'contain-intrinsic-size', '--mx-turn-h'];
  const groups = new Map();
  const records = new Map();
  const listeners = [];
  let disposed = false;
  let enabled = false;
  let keepTurns = 4;
  let coldTime = 5 * 60000;
  let frame = null;
  let timer = null;
  let mutation;
  let resize;

  function bounded(value, fallback, low, high) {
    return typeof value === 'number' && Number.isFinite(value)
      ? Math.max(low, Math.min(high, Math.round(value))) : fallback;
  }
  function listen(target, type, fn, options) {
    target?.addEventListener?.(type, fn, options);
    listeners.push(() => target?.removeEventListener?.(type, fn, options));
  }
  function restore(record) {
    if (!record.saved) return;
    const node = record.node;
    for (const [name, value, priority] of record.saved.styles) {
      if (value) node.style.setProperty(name, value, priority);
      else node.style.removeProperty(name);
    }
    if (record.saved.hadMarker) node.setAttribute('data-mx-turn-skip', record.saved.marker);
    else node.removeAttribute('data-mx-turn-skip');
    record.saved = null;
    record.ownedStyle = record.node.style.cssText;
  }
  function hide(record, height) {
    if (record.saved) return;
    const node = record.node;
    record.saved = {
      styles: properties.map((name) => [name, node.style.getPropertyValue(name), node.style.getPropertyPriority(name)]),
      hadMarker: node.hasAttribute('data-mx-turn-skip'), marker: node.getAttribute('data-mx-turn-skip'),
    };
    // The intrinsic placeholder is essential: content-visibility alone would
    // collapse an auto-height turn. This is a measured size, never a guessed one.
    node.style.setProperty('--mx-turn-h', height + 'px');
    node.style.setProperty('contain-intrinsic-size', 'auto var(--mx-turn-h)');
    node.style.setProperty('content-visibility', 'hidden');
    node.setAttribute('data-mx-turn-skip', '1');
    record.ownedStyle = node.style.cssText;
  }
  function realPart(node) {
    return node.hasAttribute('data-chat-flow-kind') && node.hasAttribute('data-chat-turn');
  }
  function selectTurns(root) {
    const candidates = [...root.querySelectorAll(turnSelector)].filter((node) => node.closest(scrollSelector) === root);
    // Prefer real DSH flow items to legacy list wrappers. A turn can consist of
    // several sibling message/tool/reasoning parts, not one DOM container.
    const possible = candidates.filter((node) => realPart(node)
      || (!node.querySelector(realTurnSelector) && (node.matches(strongSelector)
        || (!node.querySelector(strongSelector) && node.querySelectorAll(turnSelector).length <= 1))));
    const set = new Set(possible);
    return possible.filter((node) => {
      for (let parent = node.parentElement; parent && parent !== root; parent = parent.parentElement) {
        if (set.has(parent)) return false;
      }
      return true;
    });
  }
  function synchronize() {
    const retired = [];
    const roots = new Set(doc.querySelectorAll(scrollSelector));
    for (const [root, group] of groups) {
      if (roots.has(root)) continue;
      group.io?.disconnect();
      root.removeEventListener('scroll', schedule);
      resize?.unobserve?.(root);
      groups.delete(root);
    }
    for (const root of roots) {
      if (groups.has(root)) continue;
      const group = { root, io: null, turns: [], rounds: [], flows: new Map(), kept: new Set(), width: null };
      if (Intersection) group.io = new Intersection((entries) => {
        if (!enabled || disposed) return;
        const time = now();
        for (const entry of entries) {
          const record = records.get(entry.target);
          if (!record || record.group !== group) continue;
          record.intersecting = entry.isIntersecting;
          if (entry.isIntersecting) touch(record, time);
        }
        schedule();
      }, { root, rootMargin: '600px 0px 600px 0px', threshold: 0 });
      root.addEventListener('scroll', schedule, { passive: true });
      resize?.observe(root);
      groups.set(root, group);
    }
    const found = new Set();
    for (const [root, group] of groups) {
      group.turns = selectTurns(root);
      const flows = new Map();
      for (const node of group.turns) {
        const scope = node.closest(flowSelector) ?? root;
        let rounds = flows.get(scope);
        if (!rounds) { rounds = new Map(); flows.set(scope, rounds); }
        // Keep legacy containers independent; only real DSH parts share an
        // opaque chat-turn key, and only within their nearest flow element.
        const key = realPart(node) ? node.getAttribute('data-chat-turn') : node;
        let round = rounds.get(key);
        if (!round) {
          round = { nodes: [], hot: group.flows.get(scope)?.get(key)?.hot ?? -Infinity };
          rounds.set(key, round);
        }
        round.nodes.push(node);
        found.add(node);
        let record = records.get(node);
        if (record && record.group !== group) {
          record.group.io?.unobserve(node);
          record.group = group;
          record.hot = now();
          record.intersecting = false;
          record.remeasure = !!record.saved;
          group.io?.observe(node);
        }
        if (!record) {
          record = { node, group, hot: now(), intersecting: false, saved: null, height: 0, width: 0 };
          records.set(node, record);
          group.io?.observe(node);
          resize?.observe(node);
        }
        record.round = round;
        round.hot = Math.max(round.hot, record.hot);
      }
      group.flows = flows;
      group.rounds = [...flows.values()].flatMap((rounds) => [...rounds.values()]);
      group.kept = new Set([...flows.values()].flatMap((rounds) => [...rounds.values()].slice(-keepTurns)));
    }
    for (const [node, record] of records) {
      if (found.has(node)) continue;
      retired.push(record);
      record.group.io?.unobserve(node);
      resize?.unobserve?.(node);
      records.delete(node);
    }
    return retired;
  }
  function touch(record, time) {
    record.hot = time;
    if (record.round) record.round.hot = Math.max(record.round.hot, time);
  }
  function containingRecord(target) {
    for (let node = target.nodeType === 1 ? target : target.parentElement; node; node = node.parentElement) {
      const record = records.get(node);
      if (record) return record;
    }
    return null;
  }
  function markedSubtree(nodes, viewportOnly = false) {
    const pending = [...nodes];
    while (pending.length) {
      const node = pending.pop();
      if (node?.nodeType !== 1) continue;
      if (viewportOnly ? groups.has(node) || node.hasAttribute('data-conversation-scroll')
        : structuralAttributes.some((name) => node.hasAttribute(name))
          || node.getAttribute('data-slot') === 'conversation.chat.flow') return true;
      for (const child of node.children ?? node.childNodes ?? []) pending.push(child);
    }
    return false;
  }
  function relevantRoot(entry, changed) {
    const target = entry.target.nodeType === 1 ? entry.target : entry.target.parentElement;
    for (let node = target; node; node = node.parentElement) {
      if (groups.has(node) || node.hasAttribute?.('data-conversation-scroll')) return true;
    }
    if (entry.type === 'attributes') {
      for (const root of groups.keys()) if (target?.contains?.(root)) return true;
    }
    return markedSubtree(changed, true);
  }
  function activeNode(node) {
    const value = node.getAttribute('data-streaming');
    if (value != null && !['false', '0', 'off'].includes(value.toLowerCase())) return true;
    return activeStates.has(node.getAttribute('data-state')) || activeStates.has(node.getAttribute('data-status'))
      || node.getAttribute('aria-busy') === 'true';
  }
  function protectedTurn(node, selection) {
    if (doc.activeElement && node.contains(doc.activeElement)) return true;
    if (node.hidden || node.closest('[hidden], [inert], [aria-hidden="true"]')
      || node.querySelector('[hidden="until-found"]')) return true;
    const boundary = node.closest(flowSelector) ?? node.closest(scrollSelector);
    for (let parent = node; parent && parent !== boundary; parent = parent.parentElement) {
      if (activeNode(parent)) return true;
    }
    // Preserve legacy streaming-ancestor protection even when the flag lives on
    // the flow/scroller itself, but do not treat a chat-wide running state as
    // activity of every historical turn.
    for (let parent = boundary; parent; parent = parent.parentElement) {
      const value = parent.getAttribute?.('data-streaming');
      if (value != null && !['false', '0', 'off'].includes(value.toLowerCase())) return true;
    }
    if ([...node.querySelectorAll('[data-streaming], [data-state], [data-status], [aria-busy]')].some(activeNode)) return true;
    if (!selection || selection.isCollapsed) return false;
    if (node.contains(selection.anchorNode) || node.contains(selection.focusNode)) return true;
    for (let index = 0; index < selection.rangeCount; index++) {
      try { if (selection.getRangeAt(index).intersectsNode(node)) return true; }
      catch { return true; } // Unknown selection geometry is safer left rendered.
    }
    return false;
  }
  function evaluate() {
    frame = null;
    if (!enabled || disposed) return;
    if (timer !== null) clear(timer);
    timer = null;
    const retired = synchronize();
    const retiredHidden = retired.some((record) => !!record.saved);
    const time = now();
    const selection = doc.getSelection?.() ?? win?.getSelection?.();
    const plans = [];
    let earliest = Infinity;
    let needsMeasurement = retiredHidden;
    // Read every rectangle first. No turn style is changed during this phase.
    for (const group of groups.values()) {
      const viewport = group.root.getBoundingClientRect();
      const resized = group.width !== null && group.width !== viewport.width;
      group.width = viewport.width;
      for (const round of group.rounds) {
        const parts = round.nodes.map((node) => {
          const record = records.get(node);
          const rect = node.getBoundingClientRect();
          return {
            record, rect, valid: Number.isFinite(rect.height) && rect.height > 0,
            near: rect.bottom >= viewport.top - 800 && rect.top <= viewport.bottom + 800,
            protectedNow: protectedTurn(node, selection),
          };
        });
        // A logical turn is protected as a whole. New/visible/active/focused
        // parts also keep their siblings warm, even when far outside the viewport.
        const hot = parts.some((part) => part.near || part.record.intersecting || part.protectedNow);
        const latest = hot ? time : parts.reduce((latest, part) => Math.max(latest, part.record.hot), round.hot);
        round.hot = latest;
        const refreshing = retiredHidden || parts.some(({ record }) => (resized || record.remeasure) && !!record.saved);
        const eligible = !hot && !refreshing && !group.kept.has(round) && parts.every((part) => part.valid);
        const due = latest + coldTime;
        const skip = eligible && time >= due;
        if (eligible && !skip) earliest = Math.min(earliest, due);
        if (refreshing) needsMeasurement = true;
        for (const { record, rect, valid } of parts) {
          record.hot = latest;
          record.remeasure = false;
          if (!record.saved && valid) { record.height = rect.height; record.width = rect.width; }
          plans.push({ record, skip, height: record.height });
        }
      }
    }
    // All measurements have completed; now commit rendering-only changes.
    for (const record of retired) restore(record);
    for (const { record, skip, height } of plans) {
      if (skip && height > 0) hide(record, height);
      else restore(record);
    }
    if (Number.isFinite(earliest)) timer = later(() => {
      timer = null;
      schedule();
    }, Math.max(1, Math.ceil(earliest - now())));
    if (needsMeasurement) schedule();
  }
  function schedule() {
    if (enabled && !disposed && frame === null) frame = raf(evaluate);
  }
  function stop() {
    mutation?.disconnect();
    resize?.disconnect();
    mutation = undefined;
    resize = undefined;
    if (frame !== null) caf(frame);
    if (timer !== null) clear(timer);
    frame = null;
    timer = null;
    for (const remove of listeners.splice(0)) remove();
    for (const group of groups.values()) {
      group.io?.disconnect();
      group.root.removeEventListener('scroll', schedule);
    }
    for (const record of records.values()) restore(record);
    records.clear();
    groups.clear();
  }
  function start() {
    if (Resize) {
      const activeResize = new Resize((entries) => {
        if (resize !== activeResize || !enabled || disposed) return;
        if (!entries?.length) { schedule(); return; }
        const time = now();
        let wake = false;
        for (const entry of entries) {
          if (groups.has(entry.target)) { wake = true; continue; }
          const record = records.get(entry.target);
          if (!record) continue;
          const box = Array.isArray(entry.borderBoxSize) ? entry.borderBoxSize[0] : entry.borderBoxSize;
          const height = box?.blockSize ?? entry.contentRect?.height;
          const width = box?.inlineSize ?? entry.contentRect?.width;
          const boxKind = box ? 'border' : 'content';
          const priorWidth = record.boxKind === boxKind ? record.observedWidth : record.width;
          const sameWidth = Number.isFinite(width) && width === priorWidth;
          // Content-box widths can differ from the cached border rectangle due
          // to padding. Learn each observer box kind once, not once per frame.
          if (Number.isFinite(width)) { record.boxKind = boxKind; record.observedWidth = width; }
          // Same-width native part resizing needs no global scan, including
          // collapse shrinkage and repeated unchanged observer notifications.
          // The observer supplies its box; never synchronously read layout here.
          if (!record.saved && record.height > 0 && Number.isFinite(height) && height > 0
            && sameWidth) {
            record.height = height;
            touch(record, time);
            continue;
          }
          record.remeasure = !!record.saved;
          wake = true;
        }
        if (wake) schedule();
      });
      resize = activeResize;
    }
    if (Mutation && doc.documentElement) {
      const active = new Mutation((entries) => {
        if (mutation !== active || !enabled || disposed) return;
        const time = now();
        let wake = false;
        for (const entry of entries) {
          const record = containingRecord(entry.target);
          const changed = [...(entry.addedNodes ?? []), ...(entry.removedNodes ?? [])];
          if (record?.saved && entry.type === 'attributes' && entry.attributeName === 'style'
            && entry.target === record.node && record.node.style.cssText === record.ownedStyle) continue;
          // Pure native Markdown updates only refresh warmth. Marker-bearing
          // structure, lifecycle state, and recycled content still need a sweep.
          const ordinary = entry.type === 'characterData'
            || (entry.type === 'childList' && changed.length && !markedSubtree(changed));
          const cosmetic = entry.type === 'attributes' && ['style', 'class'].includes(entry.attributeName);
          if (record && !record.saved && (ordinary || cosmetic)) { touch(record, time); continue; }
          if (!record && !relevantRoot(entry, changed)) continue;
          if (record) {
            touch(record, time);
            record.remeasure = !!record.saved;
          }
          wake = true;
        }
        if (wake) schedule();
      });
      mutation = active;
      mutation.observe(doc.documentElement, {
        childList: true, subtree: true, characterData: true, attributes: true,
        attributeFilter: ['data-conversation-scroll', 'data-turn-id', 'data-conversation-turn', 'data-turn',
          'data-chat-flow', 'data-slot', 'data-chat-flow-kind', 'data-chat-turn', 'data-streaming',
          'data-state', 'data-status', 'aria-busy', 'hidden', 'inert', 'aria-hidden', 'style', 'class'],
      });
    }
    listen(doc, 'focusin', schedule);
    listen(doc, 'focusout', schedule);
    listen(doc, 'selectionchange', schedule);
    listen(win, 'resize', schedule, { passive: true });
    evaluate();
  }
  function update() {
    if (disposed) return;
    const settings = store.getSnapshot() ?? {};
    keepTurns = bounded(settings.turnRecycleKeepTurns, 4, 1, 50);
    coldTime = bounded(settings.turnRecycleMinutes, 5, 0, 120) * 60000;
    const next = settings.turnRecycleEnabled !== false;
    if (!doc) return;
    if (next !== enabled) {
      enabled = next;
      if (enabled) start();
      else stop();
    } else if (enabled) {
      if (frame !== null) caf(frame);
      frame = null;
      evaluate(); // Settings changes restore affected turns synchronously.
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

module.exports = { mountTurnRecycle };
