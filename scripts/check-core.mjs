/** Dependency-free engine regression tests; no desktop or host state touched. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let registration;
vm.runInNewContext(fs.readFileSync(path.join(root, 'lib/client.js'), 'utf8'), {
  window: { __ModuleLoader__: { load(value) { registration = value; } } }, console,
});
const api = registration.factory(name => { throw new Error('unexpected require(' + name + ')'); });
const { DEFAULTS, normalizeSettings, createMatrixStore } = api.INTERNALS;
assert.deepEqual(Object.keys(api).sort(), ['INTERNALS', 'MATRIX_TOKENS', 'apply', 'inject']);
assert.equal(Object.keys(api.MATRIX_TOKENS).length, 117);
assert.equal(Object.keys(DEFAULTS).length, 17);
assert.equal(DEFAULTS.turnRecycleEnabled, true);
assert.equal(DEFAULTS.thinkCollapseDelayMs, 1500);
const newBooleanDefaults = { thinkAlwaysExpanded: false, toolAlwaysExpanded: false };
for (const [key, fallback] of Object.entries(newBooleanDefaults)) {
  assert.equal(DEFAULTS[key], fallback);
  assert.equal(normalizeSettings({})[key], fallback, 'older snapshots inherit new boolean defaults');
  for (const value of [true, false]) assert.equal(normalizeSettings({ [key]: value })[key], value);
  for (const value of [null, undefined, 0, 1, 'true', 'false', [], {}]) {
    assert.equal(normalizeSettings({ [key]: value })[key], fallback, key + ' rejects non-boolean values');
  }
}
assert.equal('cursorColor' in DEFAULTS, false);
const clean = normalizeSettings({ cursorSmoothness: 500, thinkMaxLines: -1,
  thinkCollapseDelayMs: -5, thinkCollapseMs: -5, turnRecycleKeepTurns: 0, turnRecycleMinutes: 500,
  cursorEnabled: 'false', cursorSize: 'invalid', sidebarCollapse: 'hidden', cursorColor: 'red' });
assert.equal(clean.cursorSmoothness, 120);
assert.equal(clean.thinkMaxLines, 8);
assert.equal(clean.thinkCollapseDelayMs, 0);
assert.equal(clean.thinkCollapseMs, 0);
assert.equal(clean.turnRecycleKeepTurns, 1);
assert.equal(clean.turnRecycleMinutes, 120);
assert.equal(clean.cursorEnabled, true);
assert.equal(clean.cursorSize, 'medium');
assert.equal(clean.sidebarCollapse, 'hidden');
assert.equal('cursorColor' in clean, false);
assert.equal(normalizeSettings(null).thinkEnabled, true);
assert.equal(normalizeSettings({ cursorSmoothness: NaN }).cursorSmoothness, 45);
for (const [value, expected] of [
  [-100, 0], [0, 0], [1500.49, 1500], [1500.5, 1501], [4999.7, 5000], [5000, 5000], [9999, 5000],
  [NaN, 1500], [Infinity, 1500], [-Infinity, 1500], ['2000', 1500], [null, 1500], [false, 1500], [undefined, 1500],
]) {
  assert.equal(normalizeSettings({ thinkCollapseDelayMs: value }).thinkCollapseDelayMs, expected,
    'collapse delay must round finite numbers, clamp 0..5000 and reject other types');
}
assert.equal(normalizeSettings({}).thinkCollapseDelayMs, 1500, 'older saved settings inherit the 1500ms default');
assert.equal(DEFAULTS.thinkCollapseMs, 180);
for (const [value, expected] of [[-1, 0], [180.6, 181], [400, 400], [999, 400], [NaN, 180], ['200', 180], [null, 180]]) {
  assert.equal(normalizeSettings({ thinkCollapseMs: value }).thinkCollapseMs, expected);
}
const memory = new Map([['dsh-matrix:sidebar-collapse', 'hidden'], ['dsh-matrix:startup-sidebar', 'collapsed']]);
const storage = { getItem: key => memory.get(key) ?? null, setItem: (key, value) => memory.set(key, value) };
const listeners = new Map();
const eventTarget = { addEventListener: (name, cb) => listeners.set(name, cb), removeEventListener: name => listeners.delete(name) };
const store = createMatrixStore({ storage, eventTarget });
assert.equal(store.getSnapshot().sidebarCollapse, 'hidden');
assert.equal(store.getSnapshot().startupSidebar, 'collapsed');
assert.equal(JSON.parse(memory.get('dsh-matrix:settings:v1')).sidebarCollapse, 'hidden');
assert.equal(JSON.parse(memory.get('dsh-matrix:settings:v1')).thinkCollapseDelayMs, 1500);
for (const [key, fallback] of Object.entries(newBooleanDefaults)) {
  assert.equal(store.getSnapshot()[key], fallback);
  assert.equal(JSON.parse(memory.get('dsh-matrix:settings:v1'))[key], fallback);
}
assert.equal(store.getSnapshot(), store.getSnapshot(), 'snapshot identity must be stable');
const railBefore = store.railHistory.getSnapshot();
let notifications = 0;
const off = store.subscribe(() => notifications++);
store.setSettings({ cursorBlink: false });
assert.equal(notifications, 1);
assert.equal(railBefore, store.railHistory.getSnapshot(), 'unrelated settings must not invalidate rail mode');
store.setSettings({ cursorBlink: false });
assert.equal(notifications, 1);
store.setSettings({ sidebarCollapse: 'rail' });
assert.equal(store.railHistory.getSnapshot().mode, 'rail');
assert.equal(memory.get('dsh-matrix:sidebar-collapse'), 'rail');
memory.set('dsh-matrix:settings:v1', JSON.stringify({ thinkEnabled: false, sidebarCollapse: 'hidden' }));
listeners.get('storage')({ key: 'dsh-matrix:settings:v1', storageArea: storage });
assert.equal(store.getSnapshot().thinkEnabled, false);
assert.equal(store.getSnapshot().sidebarCollapse, 'hidden');
assert.equal(store.getSnapshot().thinkCollapseDelayMs, 1500, 'storage events migrate snapshots missing the new setting');
for (const [key, fallback] of Object.entries(newBooleanDefaults)) assert.equal(store.getSnapshot()[key], fallback);
off(); store.dispose(); store.dispose();
assert.equal(listeners.size, 0);
const brokenStorage = { getItem() { throw new Error('denied'); }, setItem() { throw new Error('quota'); } };
const ephemeral = createMatrixStore({ storage: brokenStorage, eventTarget: null });
ephemeral.setSettings({ sidebarCollapse: 'hidden' });
assert.equal(ephemeral.getSnapshot().sidebarCollapse, 'hidden');
ephemeral.dispose();
memory.set('dsh-matrix:settings:v1', '{broken');
const malformed = createMatrixStore({ storage, eventTarget: null });
assert.equal(malformed.getSnapshot().sidebarCollapse, 'rail');
assert.equal(malformed.getSnapshot().startupSidebar, 'collapsed');
malformed.dispose();
memory.set('dsh-matrix:settings:v1', JSON.stringify({ sidebarCollapse: null, startupSidebar: 'invalid' }));
const invalidLegacy = createMatrixStore({ storage, eventTarget: null });
assert.equal(invalidLegacy.getSnapshot().startupSidebar, 'collapsed');
invalidLegacy.dispose();
// Exercise the new preference after legacy assertions so reset cannot change
// their shared rollback keys or invalidate the migration fixture itself.
const delayStore = createMatrixStore({ storage, eventTarget: null });
delayStore.setSettings({ thinkCollapseDelayMs: 2450.6 });
assert.equal(delayStore.getSnapshot().thinkCollapseDelayMs, 2451);
assert.equal(JSON.parse(memory.get('dsh-matrix:settings:v1')).thinkCollapseDelayMs, 2451);
for (const [key, fallback] of Object.entries(newBooleanDefaults)) delayStore.setSettings({ [key]: !fallback });
const restoredStore = createMatrixStore({ storage, eventTarget: null });
for (const [key, fallback] of Object.entries(newBooleanDefaults)) {
  assert.equal(delayStore.getSnapshot()[key], !fallback);
  assert.equal(JSON.parse(memory.get('dsh-matrix:settings:v1'))[key], !fallback);
  assert.equal(restoredStore.getSnapshot()[key], !fallback, 'new booleans survive a store reload');
}
restoredStore.dispose();
delayStore.setSettings({ ...DEFAULTS });
assert.equal(delayStore.getSnapshot().thinkCollapseDelayMs, 1500, 'reset restores the delay default');
for (const [key, value] of Object.entries(DEFAULTS)) assert.equal(delayStore.getSnapshot()[key], value, 'reset restores all 17 defaults');
delayStore.dispose();
// Retired preferences are unknown data: old installations, updates and storage
// events must drop them without affecting the native disclosure preferences.
const retired = {
  thinkStreamSmooth: true, thinkStreamSpeed: 120, thinkStreamAdaptive: false,
  toolStreamSmooth: true, responseStreamSmooth: false, thinkCollapseMode: 'drain',
};
const withoutRetired = value => {
  for (const key of Object.keys(retired)) assert.equal(Object.hasOwn(value, key), false, key + ' must be dropped');
  assert.equal(Object.keys(value).length, 17);
};
withoutRetired(DEFAULTS);
withoutRetired(normalizeSettings(retired));
assert.deepEqual(Object.keys(DEFAULTS).filter(key => key.startsWith('think')), [
  'thinkEnabled', 'thinkAutoExpand', 'thinkAlwaysExpanded', 'thinkMaxLines', 'thinkCollapseDelayMs', 'thinkCollapseMs',
]);
const legacyMemory = new Map([['dsh-matrix:settings:v1', JSON.stringify({ ...retired,
  thinkEnabled: false, toolAlwaysExpanded: true, thinkCollapseDelayMs: 2500.6 })]]);
const legacyStorage = { getItem: key => legacyMemory.get(key) ?? null, setItem: (key, value) => legacyMemory.set(key, value) };
const legacyEvents = new Map();
const legacyStore = createMatrixStore({ storage: legacyStorage, eventTarget: {
  addEventListener: (name, callback) => legacyEvents.set(name, callback),
  removeEventListener: name => legacyEvents.delete(name),
} });
withoutRetired(legacyStore.getSnapshot());
withoutRetired(JSON.parse(legacyMemory.get('dsh-matrix:settings:v1')));
assert.equal(legacyStore.getSnapshot().thinkEnabled, false);
assert.equal(legacyStore.getSnapshot().toolAlwaysExpanded, true, 'tool disclosure remains independent');
assert.equal(legacyStore.getSnapshot().thinkCollapseDelayMs, 2501);
const previousLegacy = legacyStore.getSnapshot();
let legacyNotifications = 0;
legacyStore.subscribe(() => legacyNotifications++);
legacyStore.setSettings(retired);
assert.equal(legacyStore.getSnapshot(), previousLegacy, 'retired-only patches are no-ops');
assert.equal(legacyNotifications, 0);
legacyStore.setSettings({ ...retired, thinkCollapseDelayMs: 1800.6 });
withoutRetired(legacyStore.getSnapshot());
withoutRetired(JSON.parse(legacyMemory.get('dsh-matrix:settings:v1')));
assert.equal(legacyStore.getSnapshot().thinkCollapseDelayMs, 1801);
legacyMemory.set('dsh-matrix:settings:v1', JSON.stringify({ ...retired, thinkAlwaysExpanded: true }));
legacyEvents.get('storage')({ key: 'dsh-matrix:settings:v1', storageArea: legacyStorage });
withoutRetired(legacyStore.getSnapshot());
assert.equal(legacyStore.getSnapshot().thinkAlwaysExpanded, true);
legacyStore.dispose();
assert.equal(legacyEvents.size, 0);
// Both native-switch fallback and full-page-only slot registration are executable.
const contributions = [];
const element = (type, props) => ({ type, props });
const dependencies = {
  react: { useSyncExternalStore: (_subscribe, get) => get(), useId: () => 'matrix-test' },
  'react/jsx-runtime': { jsx: element, jsxs: element },
};
const configApi = registration.factory(name => {
  if (!(name in dependencies)) throw new Error('optional host module unavailable');
  return dependencies[name];
});
const controlsStore = createMatrixStore({ storage: brokenStorage, eventTarget: null });
let released = false;
configApi.INTERNALS.registerConfigPanel({
  slots: {
    inject: (_name, register) => register(),
    register: (options, component) => { contributions.push({ options, component }); return () => { released = true; }; },
  }, locale: { bind: () => key => key },
}, controlsStore)();
assert.equal(released, true);
assert.equal(contributions.length, 1);
const contribution = contributions[0];
assert.equal(contribution.options.name, 'plugins.bundle.config');
assert.equal(contribution.options.key, 'dsh-matrix-theme');
assert.equal(contribution.options.locale, 'settings.matrix');
assert.equal(contribution.component({ view: 'card' }), null);
const pageElement = contribution.component({ view: 'page', t: key => key });
const page = pageElement.type(pageElement.props);
const settings = [];
const fieldsets = [];
function visit(node) {
  if (!node || typeof node !== 'object') return;
  if (Array.isArray(node)) { node.forEach(visit); return; }
  if (node.props?.['data-mx-setting']) settings.push(node);
  if (node.type === 'fieldset') fieldsets.push(node);
  visit(node.props?.children);
}
visit(page);
assert.equal(settings.length, Object.keys(DEFAULTS).length);
assert.equal(fieldsets.length, 4);
assert.deepEqual(fieldsets.map(group => group.props.children.length - 1), [2, 4, 7, 4]);
const toggle = settings.find(node => node.props['data-mx-setting'] === 'cursorEnabled').props.children[1].props.children;
assert.equal(toggle.type, 'button');
assert.equal(toggle.props.role, 'switch');
toggle.props.onClick();
assert.equal(controlsStore.getSnapshot().cursorEnabled, false);
controlsStore.dispose();
console.log('OK: 117 tokens, native settings migration/fallback/subscriptions, retired-key cleanup and all 17 config controls in 4 groups.');
