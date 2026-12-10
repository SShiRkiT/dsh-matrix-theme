/** Shared, dependency-free settings with conservative legacy migration. */
const STORAGE_KEY = 'dsh-matrix:settings:v1';
const COLLAPSE_STORAGE_KEY = 'dsh-matrix:sidebar-collapse';
const STARTUP_STORAGE_KEY = 'dsh-matrix:startup-sidebar';
const DEFAULTS = Object.freeze({
  sidebarCollapse: 'rail', startupSidebar: 'open',
  cursorEnabled: true, cursorSmoothness: 45, cursorBlink: true, cursorSize: 'medium',
  thinkEnabled: true, thinkAutoExpand: true, thinkAlwaysExpanded: false, thinkMaxLines: 24,
  thinkCollapseDelayMs: 1500, thinkCollapseMs: 180, toolAlwaysExpanded: false,
  smoothScrollEnabled: true, turnRecycleEnabled: true,
  turnRecycleKeepTurns: 4, turnRecycleMinutes: 5,
});
const ENUMS = {
  sidebarCollapse: ['rail', 'hidden'], startupSidebar: ['open', 'collapsed'],
  cursorSize: ['small', 'medium', 'large'],
};
const RANGES = {
  cursorSmoothness: [15, 120], thinkMaxLines: [8, 40],
  thinkCollapseDelayMs: [0, 5000], thinkCollapseMs: [0, 400], turnRecycleKeepTurns: [1, 50], turnRecycleMinutes: [0, 120],
};
function normalizeSettings(raw) {
  const input = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const result = {};
  for (const [key, fallback] of Object.entries(DEFAULTS)) {
    const value = input[key];
    if (ENUMS[key]) result[key] = ENUMS[key].includes(value) ? value : fallback;
    else if (RANGES[key]) {
      const number = typeof value === 'number' ? value : NaN;
      const [low, high] = RANGES[key];
      result[key] = Number.isFinite(number) ? Math.max(low, Math.min(high, Math.round(number))) : fallback;
    } else result[key] = typeof value === 'boolean' ? value : fallback;
  }
  return Object.freeze(result);
}
function createMatrixStore(options = {}) {
  let storage = options.storage;
  let target = options.eventTarget;
  try { if (storage === undefined) storage = globalThis.window?.localStorage; } catch { storage = null; }
  if (target === undefined) target = globalThis.window;
  const listeners = new Set();
  let disposed = false;
  const get = (key) => { try { return storage?.getItem(key) ?? null; } catch { return null; } };
  const put = (key, value) => { try { storage?.setItem(key, value); } catch { /* Session-only when unavailable. */ } };
  const read = () => {
    const legacy = { sidebarCollapse: get(COLLAPSE_STORAGE_KEY), startupSidebar: get(STARTUP_STORAGE_KEY) };
    let saved;
    try { saved = JSON.parse(get(STORAGE_KEY)); } catch { saved = null; }
    const valid = saved && typeof saved === 'object' && !Array.isArray(saved) ? saved : {};
    return normalizeSettings({ ...valid,
      sidebarCollapse: ENUMS.sidebarCollapse.includes(valid.sidebarCollapse) ? valid.sidebarCollapse : legacy.sidebarCollapse,
      startupSidebar: ENUMS.startupSidebar.includes(valid.startupSidebar) ? valid.startupSidebar : legacy.startupSidebar,
    });
  };
  let snapshot = read();
  let railSnapshot = Object.freeze({ mode: snapshot.sidebarCollapse });
  const persist = () => {
    put(STORAGE_KEY, JSON.stringify(snapshot));
    // Keep older Matrix clients usable after a rollback, without deleting their keys.
    put(COLLAPSE_STORAGE_KEY, snapshot.sidebarCollapse);
    put(STARTUP_STORAGE_KEY, snapshot.startupSidebar);
  };
  const publish = (next) => {
    if (disposed || Object.keys(DEFAULTS).every((key) => next[key] === snapshot[key])) return false;
    snapshot = next;
    if (railSnapshot.mode !== next.sidebarCollapse) railSnapshot = Object.freeze({ mode: next.sidebarCollapse });
    for (const listener of [...listeners]) listener();
    return true;
  };
  const subscribe = (listener) => {
    if (disposed) return () => {};
    listeners.add(listener);
    return () => listeners.delete(listener);
  };
  const setSettings = (patch) => {
    if (disposed) return snapshot;
    const update = typeof patch === 'function' ? patch(snapshot) : patch;
    if (publish(normalizeSettings({ ...snapshot, ...update }))) persist();
    return snapshot;
  };
  const onStorage = (event) => {
    if (event.storageArea && event.storageArea !== storage) return;
    if (event.key === null || [STORAGE_KEY, COLLAPSE_STORAGE_KEY, STARTUP_STORAGE_KEY].includes(event.key)) publish(read());
  };
  target?.addEventListener?.('storage', onStorage);
  persist();
  return {
    getSnapshot: () => snapshot, getServerSnapshot: () => snapshot, subscribe, setSettings, set: setSettings,
    railHistory: { getSnapshot: () => railSnapshot, subscribe },
    dispose() {
      if (disposed) return;
      disposed = true;
      target?.removeEventListener?.('storage', onStorage);
      listeners.clear();
    },
  };
}
module.exports = { DEFAULTS, normalizeSettings, createMatrixStore, STORAGE_KEY };
