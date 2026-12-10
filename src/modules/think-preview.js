// SPDX-License-Identifier: MIT
// React owns the disclosure and every original content node.
const DEFAULTS = Object.freeze({
  thinkEnabled: true, thinkAutoExpand: true, thinkAlwaysExpanded: false,
  thinkMaxLines: 24, thinkCollapseDelayMs: 1500, thinkCollapseMs: 180,
});
const NATIVE = 'data-mx-think-native';
const ROOT = 'data-mx-think-native-root';
const UNBOUNDED = 'data-mx-think-unbounded';
const USER = 'data-mx-think-user-toggled';
const COLLAPSING = 'data-mx-think-collapsing';
const STYLES = ['--mx-think-max-height', '--mx-think-max-lines', 'height', 'min-height', 'overflow', 'overflow-x', 'overflow-y'];
const RUNNING = new Set(['running', 'thinking', 'streaming']);
const ABORTED = new Set(['abort', 'aborted', 'interrupt', 'interrupted', 'error', 'failed', 'cancelled', 'canceled', 'stopped']);
const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
function configuration(snapshot) {
  const input = snapshot?.config ?? snapshot?.settings ?? snapshot ?? {};
  const config = { ...DEFAULTS };
  for (const key of ['thinkEnabled', 'thinkAutoExpand', 'thinkAlwaysExpanded']) if (typeof input[key] === 'boolean') config[key] = input[key];
  for (const [key, low, high] of [['thinkMaxLines', 8, 40], ['thinkCollapseDelayMs', 0, 5000], ['thinkCollapseMs', 0, 400]]) {
    if (typeof input[key] === 'number' && Number.isFinite(input[key])) config[key] = clamp(Math.round(input[key]), low, high);
  }
  return config;
}

function mountThinkPreview(store, env = {}) {
  const doc = env.document ?? globalThis.document;
  const win = env.window ?? doc?.defaultView ?? globalThis;
  const raf = env.requestAnimationFrame ?? win.requestAnimationFrame?.bind(win);
  const caf = env.cancelAnimationFrame ?? win.cancelAnimationFrame?.bind(win);
  const Observer = env.MutationObserver ?? win.MutationObserver;
  if (!doc?.querySelectorAll || !raf || !caf || !Observer) return { dispose() {} };
  const clock = env.now ?? (() => win.performance?.now?.() ?? Date.now());
  const timers = typeof env.setTimeout === 'function' && typeof env.clearTimeout === 'function' ? env
    : typeof win.setTimeout === 'function' && typeof win.clearTimeout === 'function' ? win : null;
  let config = configuration(store?.getSnapshot?.());
  let disposed = false, frame = null;
  const records = new Map(), sourceOwners = new WeakMap(), pending = new Set();
  const inComposer = node => Boolean(node?.closest?.('[data-composer-seat]'));
  const hidden = node => Boolean(node?.hidden || node?.closest?.('[hidden], [aria-hidden="true"]') || node?.getAttribute?.('data-state') === 'hidden');
  function attribute(node, name, value) {
    if (value == null) { if (node.hasAttribute(name)) node.removeAttribute(name); }
    else if (node.getAttribute(name) !== value) node.setAttribute(name, value);
  }
  function property(node, name, value, priority = '') {
    if (value) {
      if (node.style.getPropertyValue(name) !== value || node.style.getPropertyPriority(name) !== priority) node.style.setProperty(name, value, priority);
    } else if (node.style.getPropertyValue(name)) node.style.removeProperty(name);
  }
  function expanded(record) {
    const value = record.root.getAttribute('data-expanded') ?? record.row?.getAttribute('aria-expanded') ?? record.row?.getAttribute('data-expanded');
    if (value != null) return !['false', '0', 'closed', 'collapsed'].includes(value);
    return record.row?.getAttribute('data-state') === 'open' || record.root.hasAttribute('data-open');
  }
  function aborted(root) {
    for (let node = root; node; node = node.parentElement) {
      if (['data-state', 'data-status', 'data-chat-state'].some(key => ABORTED.has(node.getAttribute?.(key)))) return true;
      if (node.getAttribute?.('data-slot') === 'conversation.chat.flow') break;
    }
    return false;
  }
  function click(record) {
    if (!record.row || inComposer(record.row)) return;
    record.ownClick = true;
    try { record.row.click(); } finally { record.ownClick = false; }
  }
  function open(record) {
    if (expanded(record)) { record.openRequested = false; return; }
    if (record.openRequested || record.userToggled || !record.row || hidden(record.root) || inComposer(record.root)) return;
    record.autoOpened = record.openRequested = true;
    click(record);
  }
  function sourceFor(record) {
    const { root, row } = record;
    const valid = node => node && node !== root && node !== row && root.contains(node)
      && !(row && node.contains(row)) && !node.closest('[data-disclosure-header], [data-disclosure-row]')
      && !inComposer(node) && !node.querySelector?.('[data-composer-seat]');
    const next = first => { for (let node = first; node; node = node.nextElementSibling) if (valid(node)) return node; return null; };
    const controlled = row?.getAttribute('aria-controls');
    if (controlled) { const node = doc.getElementById?.(controlled); if (valid(node)) return node; }
    const header = row?.closest?.('[data-disclosure-header]') ?? root.querySelector('[data-disclosure-header]');
    const adjacent = next(header?.nextElementSibling) ?? next(row?.nextElementSibling);
    if (adjacent) return adjacent;
    for (const selector of ['[data-disclosure-content]', '[data-think-content]', '[data-slot="collapsible-content"]', '[role="region"]']) {
      for (const node of root.querySelectorAll(selector)) if (valid(node)) return node;
    }
    for (const markdown of root.querySelectorAll('[data-markdown-variant="compact"]')) {
      if (!valid(markdown)) continue;
      let node = markdown;
      while (valid(node.parentElement)) node = node.parentElement;
      return node;
    }
    let branch = row;
    while (branch && branch.parentElement !== root) branch = branch.parentElement;
    return next(branch?.nextElementSibling);
  }
  function schedule(record) {
    if (disposed || records.get(record.root) !== record) return;
    pending.add(record);
    if (frame === null) frame = raf(tick);
  }
  function cancelDwell(record, reset = true) {
    if (record.timer != null) timers?.clearTimeout(record.timer);
    record.timer = record.token = record.deadline = null;
    if (reset) record.dwellAt = null;
  }
  function dwellReady(record, time) {
    if (record.dwellAt == null) record.dwellAt = time;
    const deadline = record.dwellAt + config.thinkCollapseDelayMs;
    const remaining = deadline - time;
    if (remaining <= 0) { cancelDwell(record, false); return true; }
    if (timers && (record.timer == null || record.deadline !== deadline)) {
      cancelDwell(record, false);
      const token = {};
      record.token = token;
      record.deadline = deadline;
      record.timer = timers.setTimeout(() => {
        if (disposed || record.token !== token || records.get(record.root) !== record) return;
        record.timer = record.token = record.deadline = null;
        if (!config.thinkEnabled || record.userToggled || !record.root.isConnected || hidden(record.root)) { record.dwellAt = null; return; }
        schedule(record);
      }, remaining);
    }
    return false;
  }
  function rootMode(record, owned) {
    if (owned && !record.rootSnapshot) {
      record.rootSnapshot = { root: record.root.getAttribute(ROOT), unbounded: record.root.getAttribute(UNBOUNDED),
        lines: record.root.style.getPropertyValue('--mx-think-max-lines'), priority: record.root.style.getPropertyPriority('--mx-think-max-lines') };
    }
    if (!record.rootSnapshot) return;
    const old = record.rootSnapshot;
    attribute(record.root, ROOT, owned ? '1' : old.root);
    attribute(record.root, UNBOUNDED, owned && config.thinkAlwaysExpanded ? '1' : old.unbounded);
    property(record.root, '--mx-think-max-lines', owned ? String(config.thinkMaxLines) : old.lines, owned ? '' : old.priority);
    if (!owned) record.rootSnapshot = null;
  }
  function heightVariables(record) {
    const source = record.source;
    if (!source || record.collapseAt != null || record.collapsePending) return;
    if (record.layoutLines === config.thinkMaxLines && record.layoutAlways === config.thinkAlwaysExpanded) return;
    record.layoutLines = config.thinkMaxLines;
    record.layoutAlways = config.thinkAlwaysExpanded;
    if (config.thinkAlwaysExpanded) {
      property(source, '--mx-think-max-lines', '');
      property(source, '--mx-think-max-height', '');
      record.appliedStyle = source.style.cssText;
      record.appliedClass = source.className;
      return;
    }
    // Cache this style read: native text/attribute updates never re-read it.
    const lineHeight = win.getComputedStyle?.(source)?.lineHeight?.trim() ?? '';
    const pixels = /^(?:[0-9]+(?:[.][0-9]+)?|[.][0-9]+)px$/i.test(lineHeight) ? parseFloat(lineHeight) : 0;
    property(source, '--mx-think-max-lines', String(config.thinkMaxLines));
    property(source, '--mx-think-max-height', pixels > 0 ? (pixels * config.thinkMaxLines + 8) + 'px' : '');
    record.appliedStyle = source.style.cssText;
    record.appliedClass = source.className;
  }
  function restoreAnimation(record) {
    if (record.source && record.borrowed) {
      for (const [key, value, priority] of record.borrowed) if (!key.startsWith('--')) property(record.source, key, value, priority);
    }
    record.collapseAt = null;
    record.collapsePending = false;
    if (record.source) {
      attribute(record.source, COLLAPSING, record.oldCollapsing);
      record.appliedStyle = record.source.style.cssText;
      record.sourceObserver?.observe(record.source, { childList: true, characterData: true, subtree: true, attributes: true });
    }
  }
  function restoreNative(record) {
    cancelDwell(record);
    record.sourceObserver?.disconnect();
    record.sourceObserver = record.sourceChanges = null;
    if (record.source) {
      const source = record.source;
      source.removeEventListener('scroll', record.onScroll);
      sourceOwners.delete(source);
      for (const [key, value, priority] of record.borrowed) property(source, key, value, priority);
      attribute(source, NATIVE, record.oldNative);
      attribute(source, COLLAPSING, record.oldCollapsing);
    }
    rootMode(record, false);
    record.source = null;
    record.borrowed = null;
    record.layoutLines = record.layoutAlways = null;
    record.collapseAt = null;
    record.collapsePending = false;
    pending.delete(record);
    if (!pending.size && frame !== null) { caf(frame); frame = null; }
  }
  function trackScroll(record) {
    const source = record.source;
    record.follow = !record.historical;
    record.followTop = source.scrollTop;
    record.userScrollUp = 0;
    record.ownTop = null;
    record.onScroll = () => {
      if (disposed || record.source !== source || record.collapseAt != null || record.collapsePending) return;
      const top = source.scrollTop;
      if (record.ownTop != null && Math.abs(top - record.ownTop) <= 0.5) { record.ownTop = null; record.followTop = top; return; }
      record.ownTop = null;
      const delta = record.followTop - top;
      if (delta > 0) { record.userScrollUp += delta; cancelDwell(record); }
      else if (delta < -2) record.userScrollUp = 0;
      if (record.userScrollUp > 25) record.follow = false;
      // Preserve the user-returned-to-bottom signal before a same-batch body
      // append changes the maximum. Programmatic tail events returned above.
      if (!record.follow && delta < 0 && source.scrollHeight - source.clientHeight - top <= 4) {
        record.follow = true;
        record.userScrollUp = 0;
      }
      record.followTop = Math.max(0, top);
      schedule(record);
    };
    source.addEventListener('scroll', record.onScroll, { passive: true });
  }
  function attachNative(record, source) {
    if (!source?.parentNode || inComposer(source)) return;
    record.source = source;
    sourceOwners.set(source, record);
    record.oldNative = source.getAttribute(NATIVE);
    record.oldCollapsing = source.getAttribute(COLLAPSING);
    record.borrowed = STYLES.map(key => [key, source.style.getPropertyValue(key), source.style.getPropertyPriority(key)]);
    attribute(source, NATIVE, '1');
    rootMode(record, true);
    record.layoutLines = record.layoutAlways = null;
    heightVariables(record);
    trackScroll(record);
    record.sourceChanges = changes => {
      if (disposed || record.source !== source || inComposer(source) || record.collapseAt != null || record.collapsePending) return;
      if (changes.some(change => change.type === 'attributes' && change.target === source
        && ((change.attributeName === 'style' && source.style.cssText !== record.appliedStyle)
          || (change.attributeName === 'class' && source.className !== record.appliedClass)))) {
        record.layoutLines = record.layoutAlways = null;
        heightVariables(record);
      }
      const content = changes.some(change => change.type !== 'attributes' || change.target !== source);
      if (content) {
        cancelDwell(record);
        if (!config.thinkAlwaysExpanded) schedule(record);
      }
    };
    record.sourceObserver = new Observer(record.sourceChanges);
    record.sourceObserver.observe(source, { childList: true, characterData: true, subtree: true, attributes: true });
  }
  function bindNative(record) {
    const candidate = sourceFor(record);
    if (!candidate || candidate === record.source) return;
    const previous = record.source ? { top: record.source.scrollTop, follow: record.follow, up: record.userScrollUp } : null;
    if (record.source) restoreNative(record);
    attachNative(record, candidate);
    if (previous && record.source) {
      record.source.scrollTop = previous.top;
      record.ownTop = record.followTop = previous.top;
      record.follow = previous.follow;
      record.userScrollUp = previous.up;
    }
  }
  function syncRecord(record, checkSource = false) {
    const state = record.root.getAttribute('data-state');
    const rawRunning = RUNNING.has(state);
    if (expanded(record)) record.openRequested = false;
    if (record.seenRunning && !rawRunning) record.finished = true;
    if (!record.seenRunning && !rawRunning) record.historical = record.completed = true;
    if (!config.thinkEnabled || record.userToggled || hidden(record.root) || inComposer(record.root)
      || inComposer(record.source) || aborted(record.root)) {
      if (record.finished || aborted(record.root)) record.completed = true;
      restoreNative(record);
      return false;
    }
    if (config.thinkAlwaysExpanded) {
      cancelDwell(record);
      if (record.collapseAt != null || record.collapsePending) restoreAnimation(record);
      open(record);
      rootMode(record, true);
      if (expanded(record) && (!record.source || checkSource)) bindNative(record);
      if (record.source) heightVariables(record);
      return false;
    }
    if (record.collapsePending) { if (!expanded(record)) restoreNative(record); return false; }
    if (record.historical || record.completed) { restoreNative(record); return false; }
    if (rawRunning && !record.finished) {
      record.seenRunning = true;
      if (config.thinkAutoExpand) { rootMode(record, true); open(record); }
    }
    if (!expanded(record) && !record.openRequested) {
      if (record.finished) record.completed = true;
      restoreNative(record);
      return false;
    }
    rootMode(record, true);
    if (expanded(record) && (!record.source || checkSource)) bindNative(record);
    if (record.source) heightVariables(record);
    return Boolean(record.source || (record.finished && record.autoOpened));
  }
  function finishCollapse(record) {
    cancelDwell(record);
    record.completed = record.collapsePending = true;
    if (!record.userToggled && expanded(record)) click(record);
    if (record.userToggled || !expanded(record) || !record.root.isConnected) restoreNative(record);
    else schedule(record); // One acknowledgement check, never an open-state poll.
  }
  function animateCollapse(record, time) {
    if (!record.source) { finishCollapse(record); return false; }
    const fraction = config.thinkCollapseMs === 0 ? 1 : clamp((time - record.collapseAt) / config.thinkCollapseMs, 0, 1);
    property(record.source, 'height', (record.collapseHeight * Math.pow(1 - fraction, 3)) + 'px');
    if (fraction === 1) { finishCollapse(record); return false; }
    return true;
  }
  function beginCollapse(record, time, height) {
    cancelDwell(record);
    record.collapseAt = time;
    record.collapseHeight = height;
    if (record.source) {
      record.sourceObserver?.disconnect();
      attribute(record.source, COLLAPSING, '1');
      property(record.source, 'overflow', 'hidden');
      property(record.source, 'min-height', '0');
    }
    if (config.thinkCollapseMs === 0) {
      if (record.source) property(record.source, 'height', '0px');
      finishCollapse(record);
      return false;
    }
    return animateCollapse(record, time);
  }
  function process(record, time) {
    if (!syncRecord(record)) return false;
    if (record.collapsePending) return false;
    if (record.collapseAt != null) return animateCollapse(record, time);
    if (config.thinkAlwaysExpanded || record.completed) return false;
    const source = record.source;
    if (!source) {
      if (record.finished && record.autoOpened && expanded(record)) {
        if (dwellReady(record, time)) finishCollapse(record);
        else return !timers;
      }
      return false;
    }
    // Read native geometry once before any scroll/animation write. No tail
    // interpolation loop: content changes request one frame, then it is idle.
    const maximum = Math.max(0, source.scrollHeight - source.clientHeight);
    const top = source.scrollTop;
    if (maximum - top <= 4) { record.follow = true; record.userScrollUp = 0; }
    const next = record.follow ? maximum : top;
    const bottom = Math.abs(maximum - next) <= 0.5;
    let ready = false, height = 0;
    if (record.finished) {
      if (!bottom) cancelDwell(record);
      else if (dwellReady(record, time)) { ready = true; if (config.thinkCollapseMs > 0) height = source.getBoundingClientRect?.().height || source.clientHeight; }
    }
    if (record.follow && Math.abs(next - top) > 0.01) {
      source.scrollTop = next;
      record.ownTop = record.followTop = next;
    }
    if (ready) return beginCollapse(record, time, height);
    return Boolean(record.finished && bottom && !timers);
  }
  function tick(time) {
    frame = null;
    if (disposed) return;
    const work = [...pending]; pending.clear();
    for (const record of work) if (records.get(record.root) === record && record.root.isConnected && process(record, time)) schedule(record);
  }
  function addRecord(root) {
    const record = { root, row: root.querySelector('[data-disclosure-row]'), seenRunning: false,
      historical: !RUNNING.has(root.getAttribute('data-state')), completed: false, finished: false,
      userToggled: root.hasAttribute(USER) || root.getAttribute('data-user-toggled') === 'true',
      oldUser: root.getAttribute(USER), source: null, autoOpened: false, openRequested: false,
      ownClick: false, collapsePending: false, collapseAt: null, dwellAt: null, timer: null, token: null, deadline: null };
    record.onClick = event => {
      if (disposed || record.ownClick || inComposer(root) || !record.row?.contains(event.target)) return;
      record.userToggled = true;
      attribute(root, USER, '1');
      restoreNative(record);
    };
    root.addEventListener('click', record.onClick, true);
    records.set(root, record);
    return record;
  }
  function removeRecord(record, restoreExpansion = false) {
    record.root.removeEventListener('click', record.onClick, true);
    restoreNative(record);
    if (restoreExpansion && record.autoOpened && !record.userToggled && !inComposer(record.root) && expanded(record)) click(record);
    attribute(record.root, USER, record.oldUser);
    records.delete(record.root);
  }
  function scan(affected = new Set()) {
    for (const root of doc.querySelectorAll('[data-variant="think"]')) {
      if (inComposer(root)) continue;
      if (!records.has(root)) affected.add(addRecord(root));
    }
    for (const record of records.values()) {
      if (!record.root.isConnected || record.root.getAttribute('data-variant') !== 'think' || inComposer(record.root)) removeRecord(record);
    }
    return affected;
  }
  function refresh(affected) {
    for (const record of affected) if (records.get(record.root) === record) {
      record.row = record.root.querySelector('[data-disclosure-row]');
      if (syncRecord(record, true)) schedule(record);
    }
  }
  const structure = '[data-variant="think"], [data-disclosure-header], [data-disclosure-row], [data-markdown-variant="compact"]';
  function ordinaryStreamBody(element) {
    if (element?.closest?.('[data-tool]')) return true;
    const item = element?.closest?.('[data-chat-flow-kind]');
    if (item?.getAttribute('data-chat-flow-kind') !== 'assistant-step') return false;
    for (let node = element; node && node !== item; node = node.parentElement) {
      if (node.hasAttribute?.('data-step-process-body') || node.hasAttribute?.('data-step-process-content') || node.hasAttribute?.('data-turn-process-inline')) return false;
      if (/(?:^|\s)(?:body|[^\s]*_body[^\s]*)(?:\s|$)/.test(String(node.className ?? ''))) return true;
    }
    return false;
  }
  const observer = new Observer(changes => {
    if (disposed) return;
    const affected = new Set();
    let discover = false;
    for (const change of changes) {
      const element = change.target.nodeType === 1 ? change.target : change.target.parentElement;
      if (inComposer(element)) {
        // Withdraw only pre-existing ownership when a boundary moves over it.
        if (change.type === 'attributes' && change.attributeName === 'data-composer-seat') {
          for (const record of [...records.values()]) {
            if (inComposer(record.root)) removeRecord(record);
            else if (record.source && inComposer(record.source)) affected.add(record);
          }
        }
        continue;
      }
      if (change.type === 'attributes') {
        for (const record of records.values()) if (element === record.root || element?.contains?.(record.root)) affected.add(record);
        if (change.attributeName === 'data-variant' && element?.getAttribute('data-variant') === 'think' && !records.has(element)) discover = true;
        continue;
      }
      if (change.type !== 'childList') continue;
      let local = false;
      for (let node = element; node; node = node.parentElement) {
        if (sourceOwners.has(node)) { local = true; break; }
        const record = records.get(node);
        if (record) { affected.add(record); break; }
      }
      if (local || ordinaryStreamBody(element)) continue;
      for (const node of [...(change.addedNodes ?? []), ...(change.removedNodes ?? [])]) {
        if (node.nodeType !== 1) continue;
        if (records.has(node) || node.matches?.(structure) || node.querySelector?.(structure)) discover = true;
        for (const record of records.values()) if (node === record.root || node.contains?.(record.root)) affected.add(record);
      }
    }
    if (discover) scan(affected);
    refresh(affected);
  });
  observer.observe(doc.documentElement ?? doc, { subtree: true, childList: true, attributes: true,
    attributeFilter: ['data-variant', 'data-state', 'data-status', 'data-chat-state', 'data-expanded', 'aria-expanded', 'hidden', 'aria-hidden', 'data-composer-seat'] });
  const unsubscribe = store?.subscribe?.(() => {
    if (disposed) return;
    const previous = config;
    config = configuration(store.getSnapshot());
    for (const record of records.values()) {
      const changes = record.sourceObserver?.takeRecords?.() ?? [];
      if (changes.length) record.sourceChanges?.(changes);
      if (!config.thinkEnabled || config.thinkAlwaysExpanded) cancelDwell(record);
      else if (previous.thinkCollapseDelayMs !== config.thinkCollapseDelayMs) cancelDwell(record, false);
      if (syncRecord(record, true)) {
        // A shortened, already-expired dwell is applied in this same callback.
        if (record.finished && record.dwellAt != null) { if (process(record, clock())) schedule(record); }
        else schedule(record);
      }
    }
  });
  refresh(scan());
  return { dispose() {
    if (disposed) return;
    disposed = true;
    observer.disconnect();
    if (frame !== null) caf(frame);
    frame = null;
    try { if (typeof unsubscribe === 'function') unsubscribe(); else unsubscribe?.unsubscribe?.(); }
    finally { for (const record of [...records.values()]) removeRecord(record, true); pending.clear(); }
  } };
}
module.exports = { mountThinkPreview };
