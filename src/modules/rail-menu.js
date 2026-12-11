/**
 * An independently owned occurrence of the host's shared menu registry. Never
 * publish to Better Workspace's singleton sidebar bridge: it has no owner token
 * or getter, and a second browser's cleanup would erase the sidebar's bridge.
 * Only BW's own contribution callbacks are rebound to this browser's live face;
 * all official and third-party actions remain owned by their registry provider.
 */
function createRailMenu(faceOf, focusedElement = () => null, unavailable = () => {}, onActive = () => {}) {
  let bridge = null;
  let current = null;
  const listeners = new Set();
  const notify = () => { for (const listener of listeners) listener(); };
  const close = () => {
    const previous = current;
    current = null;
    previous?.resolution.dispose();
    if (previous) onActive(false);
    notify();
  };
  const subscribe = (listener) => { listeners.add(listener); return () => listeners.delete(listener); };
  const facade = {
    active: { subscribe, getSnapshot: () => current?.target ?? null },
    open(target, point) {
      const face = faceOf();
      const returnFocus = focusedElement();
      if (typeof face?.resolve !== 'function' || !bridge) {
        close();
        unavailable();
        throw new Error('unsupported workspace menu contract');
      }
      const previousId = current?.target.value.sessionId ?? current?.target.value.workspaceId;
      const nextId = target.value.sessionId ?? target.value.workspaceId;
      if (current?.target.kind === target.kind && previousId === nextId
        && Math.hypot(current.point.x - point.x, current.point.y - point.y) <= 4) { close(); return; }
      face.close?.();
      close();
      let resolution;
      try {
        resolution = face.resolve(target);
        if (typeof resolution?.source?.subscribe !== 'function'
          || typeof resolution.source.getSnapshot !== 'function'
          || typeof resolution.select !== 'function' || typeof resolution.dispose !== 'function'
          || typeof resolution.ready?.then !== 'function') {
          throw new Error('unsupported menu resolution');
        }
      } catch (error) { resolution?.dispose?.(); unavailable(); throw error; }
      const occurrence = { target, point, resolution, bridge, returnFocus, prepared: false };
      current = occurrence;
      onActive(true);
      notify();
      Promise.resolve(resolution.ready).then(() => {
        if (current !== occurrence) return;
        current = { ...occurrence, prepared: true };
        notify();
      }, () => { if (current === occurrence) { close(); unavailable(); } });
    },
  };
  const find = (items, id) => {
    for (const item of items) {
      if (item.id === id) return item;
      const nested = item.children && find(item.children, id);
      if (nested) return nested;
    }
    return null;
  };
  const select = (id) => {
    const occurrence = current;
    if (!occurrence) return;
    const item = find(occurrence.resolution.source.getSnapshot(), id);
    if (!item || item.disabled || item.children) return;
    const { target, bridge: owner } = occurrence;
    const prefix = target.kind === 'session' ? 'bw-session-extras/' : 'bw-workspace-extras/';
    if (!id.startsWith(prefix)) {
      // select must run BEFORE disposal: the registry cancels disposed actions.
      current = null;
      onActive(false);
      notify();
      try { occurrence.resolution.select(id); }
      finally { occurrence.resolution.dispose(); }
      return;
    }
    const verb = id.slice(prefix.length);
    const value = target.value;
    const payload = target.kind === 'session'
      ? { id: value.sessionId, title: value.displayTitle }
      : { workspaceId: value.workspaceId, path: value.path, title: value.displayTitle, leaf: value.displayTitle };
    const handlers = {
      'bw-move-group': () => owner.moveGroup(target.kind, payload),
      'bw-move-out': () => owner.moveOut(payload),
      'bw-select': () => owner.toggleSelect(value.sessionId),
      'bw-customize': () => owner.customize(target.kind, payload),
      'bw-ws-preset': () => owner.workspacePreset(payload),
      'bw-archive-filter/bw-archive-follow': () => owner.setArchiveFilter(value.workspaceId, null),
      'bw-archive-filter/bw-archive-hide': () => owner.setArchiveFilter(value.workspaceId, 'default'),
      'bw-archive-filter/bw-archive-show': () => owner.setArchiveFilter(value.workspaceId, 'show'),
      'bw-archive-filter/bw-archive-only': () => owner.setArchiveFilter(value.workspaceId, 'only'),
    };
    const run = handlers[verb];
    if (!run) { close(); unavailable(); return; }
    close();
    try { Promise.resolve(run()).catch(() => faceOf()?.notify?.('Workspace action failed')); }
    catch { faceOf()?.notify?.('Workspace action failed'); }
  };
  return {
    subscribe, getSnapshot: () => current, close, select,
    faceOf: () => facade,
    setBridge: (value) => {
      bridge = value;
      if (value && typeof value.moveGroup !== 'function') { bridge = null; close(); unavailable(); }
    },
    dispose: () => { close(); bridge = null; listeners.clear(); },
  };
}

/** Same action-to-Menu projection as the host overlay, including submenus. */
function railMenuEntries(actions, catalog, renderIcon, target, bridge) {
  return actions.flatMap((action) => {
    let label = action.label;
    if (action.id === 'bw-session-extras/bw-select' && bridge.selectedIn) {
      label = bridge.label(bridge.selectedIn(target.value.sessionId) ? 'batch.deselect' : 'batch.select');
    }
    const shortcut = catalog.find((entry) => entry.id === action.commandId);
    const item = { id: action.id, label,
      ...(shortcut ? { shortcut } : {}),
      ...(action.disabled === undefined ? {} : { disabled: action.disabled }),
      ...(action.danger === undefined ? {} : { danger: action.danger }),
      ...(action.icon ? { icon: renderIcon(action.icon) } : {}),
      ...(action.children ? { submenu: railMenuEntries(action.children, catalog, renderIcon, target, bridge) } : {}),
    };
    return action.separatorBefore ? [{ type: 'separator', id: action.id + ':separator' }, item] : [item];
  });
}

module.exports = { createRailMenu, railMenuEntries };
