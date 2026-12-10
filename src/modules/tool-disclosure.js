// SPDX-License-Identifier: MIT
// Native disclosure control only: the host owns all tool text and expanded DOM.
const TOOL = '[data-tool]';
const ROW = '[data-disclosure-row]';
const USER = 'data-mx-tool-user-toggled';
const ATTRIBUTES = ['data-tool', 'data-variant', 'data-state', 'data-disclosure-row', 'data-expandable', 'aria-expanded', 'data-open', 'hidden', 'aria-hidden', 'data-composer-seat', 'class', 'style'];

function mountToolDisclosure(store, env = {}) {
  const doc = env.document ?? globalThis.document;
  const Observer = env.MutationObserver ?? globalThis.MutationObserver;
  const view = env.window ?? doc?.defaultView ?? globalThis;
  if (!doc || !Observer) return { refresh() {}, dispose() {} };
  const records = new Map(), rows = new WeakMap(), ancestors = new WeakMap(), manual = new WeakSet();
  let disposed = false, enabled = false, observer = null, generation = 0;
  const eligible = root => Boolean(root?.isConnected && root.matches(TOOL)
    && !root.closest('[data-composer-seat], [data-variant="think"]'));
  function visible(node) {
    if (!node || node.closest('[hidden], [aria-hidden="true"]')) return false;
    for (let current = node; current; current = current.parentElement) {
      const style = view.getComputedStyle?.(current) ?? current.style;
      if (style?.display === 'none' || style?.visibility === 'hidden' || style?.visibility === 'collapse'
        || current.style?.getPropertyValue('display') === 'none') return false;
    }
    return true;
  }
  function unlink(record) {
    for (const node of record.parents) {
      const owners = ancestors.get(node); owners?.delete(record);
      if (!owners?.size) ancestors.delete(node);
    }
    record.parents.clear();
  }
  function link(record) {
    unlink(record);
    for (let node = record.root; node; node = node.parentElement) {
      if (!ancestors.has(node)) ancestors.set(node, new Set());
      ancestors.get(node).add(record); record.parents.add(node);
    }
  }
  function unlisten(record) {
    if (record.listening) record.root.removeEventListener('click', record.onClick, true);
    record.listening = false;
  }
  function release(record) {
    unlisten(record); unlink(record);
    if (record.row) rows.delete(record.row);
    if (record.manual) manual.add(record.root);
    if (record.ownedFlag) {
      if (record.oldFlag === null) record.root.removeAttribute(USER);
      else record.root.setAttribute(USER, record.oldFlag);
    }
    records.delete(record.root);
  }
  function remember(root, dirty) {
    if (!eligible(root)) return;
    let record = records.get(root);
    if (!record) {
      record = { root, row: null, rowDirty: true, oldFlag: root.getAttribute(USER), ownedFlag: false,
        manual: manual.has(root) || root.getAttribute(USER) === '1', listening: false,
        ownClick: false, requestedRow: null, requestedState: null, parents: new Set() };
      record.onClick = event => {
        if (disposed || !enabled || record.ownClick || records.get(root) !== record || !eligible(root)) return;
        if (!record.row?.contains(event.target)) return;
        record.manual = true; manual.add(root);
        if (root.getAttribute(USER) !== '1') { record.ownedFlag = true; root.setAttribute(USER, '1'); }
      };
      records.set(root, record);
    }
    link(record); dirty.add(record);
  }
  function expanded(record) {
    if (record.row.getAttribute('aria-expanded') === 'true') return true;
    for (let node = record.row; node && record.root.contains(node); node = node.parentElement) {
      if (node.hasAttribute('data-open')) return true;
      if (node === record.root) break;
    }
    return [...record.root.querySelectorAll('[data-open]')].some(node => node.closest(TOOL) === record.root);
  }
  function scan(record) {
    if (disposed || !enabled || records.get(record.root) !== record) return;
    if (!eligible(record.root)) { release(record); return; }
    if (record.rowDirty) {
      if (record.row) rows.delete(record.row);
      record.row = [...record.root.querySelectorAll(ROW)].find(row => row.closest(TOOL) === record.root) ?? null;
      if (record.row) rows.set(record.row, record);
      record.rowDirty = false; record.requestedRow = null;
    }
    if (!record.row || !visible(record.root) || !visible(record.row)) { unlisten(record); return; }
    if (!record.listening) { record.root.addEventListener('click', record.onClick, true); record.listening = true; }
    if (record.manual || record.root.getAttribute(USER) === '1') return;
    if (expanded(record)) { record.requestedRow = null; return; }
    if (!record.row.hasAttribute('data-expandable') || record.root.getAttribute('data-state') === 'preparing') return;
    const state = record.root.getAttribute('data-state');
    if (record.requestedRow === record.row && record.requestedState === state) return;
    record.requestedRow = record.row; record.requestedState = state; record.ownClick = true;
    try { record.row.click(); }
    catch { /* A native row can disappear or reject a click during a React commit. */ }
    finally { record.ownClick = false; }
  }
  function flush(dirty) { for (const record of dirty) scan(record); }
  // Walk only nodes supplied by childList; tool/Markdown text never causes a
  // document query or a pass over every cached tool.
  function added(node, dirty) {
    if (node.nodeType !== 1 || node.closest('[data-composer-seat], [data-variant="think"]')) return;
    if (node.matches(TOOL)) remember(node, dirty);
    if (node.matches(ROW)) {
      const record = records.get(node.closest(TOOL));
      if (record) { record.rowDirty = true; dirty.add(record); }
    }
    for (const child of node.children) added(child, dirty);
  }
  function removed(node, dirty) {
    if (node.nodeType !== 1) return;
    const record = records.get(node);
    if (record) {
      if (!eligible(node)) release(record);
      else { link(record); dirty.add(record); }
    }
    const owner = rows.get(node);
    if (owner) { owner.rowDirty = true; dirty.add(owner); }
    for (const child of node.children) removed(child, dirty);
  }
  function mutations(changes, epoch) {
    if (disposed || !enabled || epoch !== generation) return;
    const dirty = new Set();
    for (const change of changes) {
      if (change.type === 'childList') {
        for (const node of change.removedNodes) removed(node, dirty);
        for (const node of change.addedNodes) added(node, dirty);
      } else if (change.type === 'attributes') {
        const target = change.target;
        if (change.attributeName === 'data-variant' || change.attributeName === 'data-composer-seat') added(target, dirty);
        if (change.attributeName === 'data-disclosure-row') {
          const owner = rows.get(target) ?? records.get(target.closest(TOOL));
          if (owner) { owner.rowDirty = true; dirty.add(owner); }
        }
        if (change.attributeName === 'data-tool') {
          const record = records.get(target);
          if (record && !eligible(target)) release(record);
          else remember(target, dirty);
        }
        for (const record of ancestors.get(target) ?? []) dirty.add(record);
        const root = target.closest(TOOL), record = records.get(root);
        if (record && (change.attributeName === 'data-open' || target === root || target === record.row || target.contains(record.row))) dirty.add(record);
      }
    }
    flush(dirty);
  }
  function start() {
    const epoch = ++generation;
    observer = new Observer(changes => mutations(changes, epoch));
    observer.observe(doc.documentElement ?? doc, { subtree: true, childList: true, attributes: true, attributeFilter: ATTRIBUTES });
    const dirty = new Set();
    for (const root of doc.querySelectorAll(TOOL)) remember(root, dirty);
    flush(dirty);
  }
  function stop() {
    generation++; observer?.disconnect(); observer = null;
    for (const record of [...records.values()]) release(record);
  }
  const update = () => {
    if (disposed) return;
    const next = store.getSnapshot().toolAlwaysExpanded === true;
    if (next === enabled) return;
    enabled = next; if (enabled) start(); else stop();
  };
  const unsubscribe = store.subscribe(update);
  update();
  return {
    refresh() {
      if (disposed || !enabled) return;
      // Explicit refresh is cached-only, not a hidden document rescan.
      flush(new Set(records.values()));
    },
    dispose() {
      if (disposed) return;
      disposed = true; enabled = false; stop();
      if (typeof unsubscribe === 'function') unsubscribe();
    },
  };
}
module.exports = { mountToolDisclosure };
