/** Source-level configuration regressions: no browser, build output or host profile writes. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const plain = (value) => JSON.parse(JSON.stringify(value));
let assertions = 0;
function check(actual, expected, message = 'configuration values must match') {
  assert.deepEqual(plain(actual), plain(expected), message);
  assertions++;
}

function harness({ lang = 'en', primitive = false, noDocument = false, nested = false, raw } = {}) {
  const document = { documentElement: { lang } };
  const context = vm.createContext(noDocument ? {} : { document });
  const modules = new Map();
  const hostRequires = [];
  const writes = [];
  const jsx = (type, props, key) => typeof type === 'function' ? type(props) : { type, props, key };
  const React = { useId: () => ':matrix-test:', useSyncExternalStore: (_subscribe, getSnapshot) => getSnapshot() };
  const hostRequire = (name) => {
    hostRequires.push(name);
    if (name === 'react') return React;
    if (name === 'react/jsx-runtime') return { jsx, jsxs: jsx };
    if (name === '@deepseek-ai/dsh-client-ui-primitives' && primitive) {
      return { Switch: (props) => jsx('button', { ...props, role: 'switch', 'aria-checked': props.checked, 'data-host-switch': true }) };
    }
    throw new Error('Host module unavailable: ' + name);
  };
  function load(file) {
    if (modules.has(file)) return modules.get(file).exports;
    const module = { exports: {} };
    modules.set(file, module);
    const source = fs.readFileSync(path.join(root, file), 'utf8');
    const require = (name) => name.startsWith('.')
      ? load(path.posix.normalize(path.posix.join(path.posix.dirname(file), name + '.js')))
      : hostRequire(name);
    new vm.Script('(function(require,module,exports){\n' + source + '\n})', { filename: file })
      .runInContext(context)(require, module, module.exports);
    return module.exports;
  }
  const { DEFAULTS, createMatrixStore } = load('src/store.js');
  const { DICTIONARY } = load('src/locales.js');
  const base = createMatrixStore({ storage: null, eventTarget: null });
  const store = {
    getSnapshot: () => nested ? { settings: raw ?? base.getSnapshot() } : raw ?? base.getSnapshot(),
    subscribe: base.subscribe,
    setSettings(patch) { writes.push(plain(patch)); return base.setSettings(patch); },
  };
  let activate, descriptor, component;
  const injections = [];
  const handle = () => {};
  const registrationHandle = () => {};
  const ctx = {
    get locale() { throw new Error('The configuration must not assume ctx.locale.bind exists'); },
    slots: {
      inject(name, callback) { injections.push(name); activate = callback; return handle; },
      register(options, render) { descriptor = options; component = render; return registrationHandle; },
    },
  };
  const { registerConfigPanel } = load('src/modules/config-panel.js');
  assert.equal(registerConfigPanel(ctx, store), handle);
  check(injections, ['plugins.bundle.config'], 'Only the keyed bundle slot may be injected');
  check(hostRequires, [], 'Registration must not import React or host controls');
  assert.equal(activate(), registrationHandle);
  check(descriptor, { name: 'plugins.bundle.config', key: 'dsh-matrix-theme', locale: 'settings.matrix' });
  check(Object.keys(descriptor).sort(), ['key', 'locale', 'name'], 'The slot descriptor is exactly three fields');
  for (const view of ['summary', undefined, '', 'PAGE', null]) assert.equal(component({ view }), null);
  assert.equal(component(), null);
  assert.equal(component(null), null);
  check(hostRequires, [], 'Non-page views must stay inert before resolving React');
  return { page: (props = {}) => component({ view: 'page', ...props }), base, store, DEFAULTS, DICTIONARY, writes, document, hostRequires, createMatrixStore };
}

function nodes(tree, predicate) {
  if (Array.isArray(tree)) return tree.flatMap((child) => nodes(child, predicate));
  if (!tree || typeof tree !== 'object') return [];
  return [...(predicate(tree) ? [tree] : []), ...nodes(tree.props?.children, predicate)];
}
const type = (tree, tag) => nodes(tree, (node) => node.type === tag);
const role = (tree, value) => nodes(tree, (node) => node.props.role === value);
const row = (tree, key) => {
  const matches = nodes(tree, (node) => node.props['data-mx-setting'] === key);
  assert.equal(matches.length, 1, 'Missing or duplicate field: ' + key);
  return matches[0];
};
const range = (tree, key) => type(row(tree, key), 'input')[0];
const output = (tree, key) => type(row(tree, key), 'output')[0];
const reset = (tree) => nodes(tree, (node) => node.props.className?.split(' ').includes('mx-config-reset'))[0];

const app = harness();
const tree = app.page();
const retiredKeys = ['thinkStreamSmooth', 'thinkStreamSpeed', 'thinkStreamAdaptive', 'toolStreamSmooth', 'responseStreamSmooth', 'thinkCollapseMode'];
const retiredValues = { thinkStreamSmooth: true, thinkStreamSpeed: 120, thinkStreamAdaptive: false,
  toolStreamSmooth: true, responseStreamSmooth: false, thinkCollapseMode: 'drain' };
const expectedGroups = [
  ['sidebarCollapse', 'startupSidebar'],
  ['cursorEnabled', 'cursorSmoothness', 'cursorBlink', 'cursorSize'],
  ['thinkEnabled', 'thinkAutoExpand', 'thinkAlwaysExpanded', 'thinkMaxLines', 'thinkCollapseDelayMs', 'thinkCollapseMs', 'toolAlwaysExpanded'],
  ['smoothScrollEnabled', 'turnRecycleEnabled', 'turnRecycleKeepTurns', 'turnRecycleMinutes'],
];
check(type(tree, 'h2')[0].props.children, 'Matrix theme');
check(type(row(tree, 'thinkCollapseDelayMs'), 'label')[0].props.children, 'Collapse delay');
check(type(row(tree, 'thinkCollapseDelayMs'), 'p')[0].props.children, 'Wait time after reasoning completes before collapsing (default 1500 ms)');
check(Object.keys(app.DEFAULTS).length, 17, 'Every persisted setting has one of the 17 native controls');
check(Object.keys(app.DEFAULTS), expectedGroups.flat());
check(nodes(tree, node => node.props['data-mx-setting']).length, 17);
check(type(tree, 'fieldset').length, 4);
check(type(tree, 'fieldset').map(group => nodes(group, node => node.props['data-mx-setting']).length), [2, 4, 7, 4]);
check(type(tree, 'fieldset').map(group => nodes(group, node => node.props['data-mx-setting']).map(node => node.props['data-mx-setting'])), expectedGroups,
  'Only sidebar, caret, native disclosures and performance groups remain');
check(type(tree, 'legend').map(legend => legend.props.children), ['Sidebar and navigation', 'Smooth caret', 'Expand and collapse', 'Scrolling and long conversations']);
const newBooleanDefaults = { thinkAlwaysExpanded: false, toolAlwaysExpanded: false };
for (const [key, fallback] of Object.entries(newBooleanDefaults)) {
  check(app.DEFAULTS[key], fallback);
  check(role(row(tree, key), 'switch')[0].props['aria-checked'], fallback);
  check(row(tree, key).props['aria-disabled'], false);
}
for (const key of retiredKeys) {
  check(Object.hasOwn(app.DEFAULTS, key), false);
  check(nodes(tree, node => node.props['data-mx-setting'] === key).length, 0, 'Retired preferences must not have controls');
}
for (const dictionary of Object.values(app.DICTIONARY)) {
  for (const key of [...retiredKeys.flatMap(key => [key, key + 'Desc']), 'streamGroup', 'thinkGroup', 'unitCps', 'drain', 'immediate']) {
    check(Object.hasOwn(dictionary, key), false, 'Retired translations must be removed');
  }
  for (const value of Object.values(dictionary)) {
    assert.ok(!/\bstream(?:ing)?\b|\bdrain(?:ing)?\b|吐字|流式/i.test(value), 'Native configuration copy must not describe removed text processing: ' + value);
  }
}
check({ min: range(tree, 'thinkCollapseDelayMs').props.min, max: range(tree, 'thinkCollapseDelayMs').props.max,
  step: range(tree, 'thinkCollapseDelayMs').props.step, type: range(tree, 'thinkCollapseDelayMs').props.type },
{ min: 0, max: 5000, step: 100, type: 'range' });
check(range(tree, 'cursorSmoothness').props.step, 1, 'Existing sliders retain their one-unit step');
check(type(tree, 'select').length, 0, 'No choice field may remain a select');
check(role(tree, 'radiogroup').length, 3);
check(role(tree, 'radio').length, 7);
check(app.hostRequires, ['react', 'react/jsx-runtime', '@deepseek-ai/dsh-client-ui-primitives']);
app.page();
check(app.hostRequires.length, 3, 'Host controls are resolved once per registration');

const ids = nodes(tree, node => node.props.id).map(node => node.props.id);
assert.equal(new Set(ids).size, ids.length, 'Labels, controls and descriptions need unique IDs');
for (const control of [...role(tree, 'radiogroup'), ...role(tree, 'switch'), ...type(tree, 'input')]) {
  assert.ok(ids.includes(control.props['aria-labelledby']), 'Missing accessible label target');
  assert.ok(ids.includes(control.props['aria-describedby']), 'Missing accessible description target');
}
for (const group of role(tree, 'radiogroup')) {
  const options = role(group, 'radio');
  check(options.filter(option => option.props['aria-checked']).length, 1);
  check(options.filter(option => option.props.tabIndex === 0).length, 1);
  assert.ok(options.every(option => option.type === 'button' && option.props.type === 'button'));
}
for (const [key, expected] of Object.entries({
  cursorSmoothness: '45 ms', thinkMaxLines: '24 lines', thinkCollapseDelayMs: '1500 ms',
  thinkCollapseMs: '180 ms', turnRecycleKeepTurns: '4 turns', turnRecycleMinutes: '5 min',
})) {
  check(output(tree, key).props.children, expected);
  check(range(tree, key).props['aria-valuetext'], expected);
  check(output(tree, key).props.htmlFor, range(tree, key).props.id);
}
for (const [key, options] of Object.entries({
  sidebarCollapse: ['rail', 'hidden'], startupSidebar: ['open', 'collapsed'], cursorSize: ['small', 'medium', 'large'],
})) {
  options.forEach((option, index) => {
    role(row(app.page(), key), 'radio')[index].props.onClick();
    check(app.base.getSnapshot()[key], option, key + ' must persist only its own choice');
    const selected = role(row(app.page(), key), 'radio');
    check(selected.map(button => button.props['aria-checked']), options.map(value => value === option));
  });
}
function press(key, index, keyName, expectedIndex) {
  const buttons = role(row(app.page(), key), 'radio');
  let prevented = false, focused;
  const children = buttons.map((_button, i) => ({ focus() { focused = i; } }));
  buttons[index].props.onKeyDown({ key: keyName, preventDefault() { prevented = true; }, currentTarget: { parentElement: { children } } });
  check(prevented, true, keyName + ' must prevent page scrolling');
  check(focused, expectedIndex, keyName + ' must move actual focus');
  check(role(row(app.page(), key), 'radio').findIndex(button => button.props['aria-checked']), expectedIndex);
}
press('cursorSize', 2, 'ArrowRight', 0);
press('cursorSize', 0, 'ArrowLeft', 2);
press('cursorSize', 1, 'ArrowDown', 2);
press('cursorSize', 1, 'ArrowUp', 0);
press('cursorSize', 1, 'Home', 0);
press('cursorSize', 1, 'End', 2);
let ignored = true;
role(row(app.page(), 'cursorSize'), 'radio')[1].props.onKeyDown({ key: 'Tab', preventDefault() { ignored = false; } });
check(ignored, true, 'Tab must preserve normal navigation');
for (const [key, value, expected] of [
  ['cursorSmoothness', '999', 120], ['thinkMaxLines', '99', 40], ['thinkMaxLines', '23.7', 24],
  ['thinkCollapseMs', '999', 400], ['thinkCollapseMs', '0', 0], ['turnRecycleMinutes', '0', 0],
  ['thinkCollapseDelayMs', '-10', 0], ['thinkCollapseDelayMs', '9999', 5000],
  ['thinkCollapseDelayMs', '1250.9', 1251], ['thinkCollapseDelayMs', '0', 0],
]) {
  range(app.page(), key).props.onChange({ currentTarget: { value } });
  check(app.base.getSnapshot()[key], expected);
}
const beforeInvalid = app.writes.length;
range(app.page(), 'cursorSmoothness').props.onChange({ currentTarget: { value: 'invalid' } });
check(app.writes.length, beforeInvalid, 'Reject non-finite range input');

for (const primitive of [false, true]) {
  for (const [parent, children] of Object.entries({
    cursorEnabled: ['cursorSmoothness', 'cursorBlink', 'cursorSize'],
    thinkEnabled: ['thinkAutoExpand', 'thinkAlwaysExpanded', 'thinkMaxLines', 'thinkCollapseDelayMs', 'thinkCollapseMs'],
    turnRecycleEnabled: ['turnRecycleKeepTurns', 'turnRecycleMinutes'],
  })) {
    const disabledApp = harness({ primitive });
    disabledApp.base.setSettings({ [parent]: false });
    const before = plain(disabledApp.base.getSnapshot());
    const disabledTree = disabledApp.page();
    for (const key of children) {
      const item = row(disabledTree, key);
      check(item.props['aria-disabled'], true);
      check(item.props['data-disabled'], 'true');
      assert.ok(item.props.className.split(' ').includes('mx-config-row--disabled'));
      const controls = nodes(item, node => node.type === 'button' || node.type === 'input');
      assert.ok(controls.length && controls.every(control => control.props.disabled === true), key + ' needs native disabled');
      for (const control of controls) {
        control.props.onClick?.();
        control.props.onChange?.({ currentTarget: { value: '99' }, target: { checked: false } });
        control.props.onCheckedChange?.(false);
        control.props.onKeyDown?.({ key: 'ArrowRight', preventDefault() { throw new Error('Disabled key handler ran'); } });
      }
    }
    check(disabledApp.writes.length, 0, 'Disabled callbacks must never mutate preferences');
    check(disabledApp.base.getSnapshot(), before, 'Disabling a parent preserves child values');
    check(row(disabledTree, parent).props['aria-disabled'], false, 'The parent stays operable');
    disabledApp.base.setSettings({ [parent]: true });
    for (const key of children) check(row(disabledApp.page(), key).props['aria-disabled'], false);
    if (parent === 'thinkEnabled') {
      check(row(disabledTree, 'toolAlwaysExpanded').props['aria-disabled'], false, 'Tool disclosure is independent of reasoning preview');
    }
  }
}
for (const primitive of [false, true]) {
  const delay = harness({ primitive });
  delay.base.setSettings({ thinkAlwaysExpanded: true, thinkCollapseDelayMs: 2300 });
  let delayTree = delay.page();
  check(row(delayTree, 'thinkCollapseDelayMs').props['aria-disabled'], true);
  check(row(delayTree, 'thinkCollapseDelayMs').props['data-disabled'], 'true');
  assert.ok(row(delayTree, 'thinkCollapseDelayMs').props.className.split(' ').includes('mx-config-row--disabled'));
  check(range(delayTree, 'thinkCollapseDelayMs').props.disabled, true);
  check(range(delayTree, 'thinkCollapseDelayMs').props['aria-disabled'], true);
  check(output(delayTree, 'thinkCollapseDelayMs').props.children, '2300 ms');
  range(delayTree, 'thinkCollapseDelayMs').props.onChange({ currentTarget: { value: '4999' } });
  check(delay.writes.length, 0, 'Always-expanded reasoning disables the delay callback, not just the visual style');
  check(delay.base.getSnapshot().thinkCollapseDelayMs, 2300);
  delay.base.setSettings({ thinkEnabled: false });
  delay.base.setSettings({ thinkEnabled: true });
  check(range(delay.page(), 'thinkCollapseDelayMs').props.disabled, true, 'Re-enable still respects always-expanded reasoning');
  delay.base.setSettings({ thinkAlwaysExpanded: false });
  delayTree = delay.page();
  check(row(delayTree, 'thinkCollapseDelayMs').props['aria-disabled'], false);
  check(range(delayTree, 'thinkCollapseDelayMs').props.disabled, false);
  check(range(delayTree, 'thinkCollapseDelayMs').props.value, 2300, 'Always-expanded changes preserve the configured delay');
  check(range(delayTree, 'thinkCollapseDelayMs').props.step, 100);
  delay.base.setSettings({ thinkAutoExpand: false });
  check(range(delay.page(), 'thinkCollapseDelayMs').props.disabled, false, 'Do not add an auto-expand prerequisite');
  check(row(delay.page(), 'thinkCollapseMs').props['aria-disabled'], false);
  range(delayTree, 'thinkCollapseDelayMs').props.onChange({ currentTarget: { value: '2700' } });
  check(delay.base.getSnapshot().thinkCollapseDelayMs, 2700);
  delay.base.setSettings({ thinkEnabled: false });
  check(range(delay.page(), 'thinkCollapseDelayMs').props.disabled, true, 'The disabled preview parent always wins');
}

// Native reasoning and independent tool disclosures retain separate ownership.
for (const primitive of [false, true]) {
  for (const thinkEnabled of [false, true]) {
    for (const thinkAlwaysExpanded of [false, true]) {
      const scenario = harness({ primitive });
      scenario.base.setSettings({ thinkEnabled, thinkAlwaysExpanded, thinkCollapseDelayMs: 2600, thinkMaxLines: 32, toolAlwaysExpanded: true });
      const before = plain(scenario.base.getSnapshot());
      const scenarioTree = scenario.page();
      const guardedReasoning = !thinkEnabled || thinkAlwaysExpanded;
      const expectedDisabled = { thinkEnabled: false, thinkAlwaysExpanded: !thinkEnabled,
        thinkAutoExpand: guardedReasoning, thinkMaxLines: guardedReasoning,
        thinkCollapseMs: guardedReasoning, thinkCollapseDelayMs: guardedReasoning, toolAlwaysExpanded: false };
      for (const [key, disabled] of Object.entries(expectedDisabled)) {
        const item = row(scenarioTree, key);
        check(item.props['aria-disabled'], disabled, key + ' must honor native disclosure parents');
        const controls = nodes(item, node => node.type === 'button' || node.type === 'input');
        assert.ok(controls.length && controls.every(control => control.props.disabled === disabled));
        if (!disabled) continue;
        check(item.props['data-disabled'], 'true');
        for (const control of controls) {
          control.props.onClick?.();
          control.props.onChange?.({ currentTarget: { value: '123' }, target: { checked: false } });
          control.props.onCheckedChange?.(false);
          control.props.onKeyDown?.({ key: 'ArrowRight', preventDefault() { throw new Error('Disabled key handler ran'); } });
        }
      }
      check(scenario.writes.length, 0, 'Always-expanded and disabled-parent callbacks never write');
      check(scenario.base.getSnapshot(), before, 'Dependency changes preserve all child preferences');
      const tool = role(row(scenarioTree, 'toolAlwaysExpanded'), 'switch')[0];
      if (primitive) tool.props.onCheckedChange(false); else tool.props.onClick();
      check(scenario.base.getSnapshot().toolAlwaysExpanded, false, 'Tool controls remain usable in every reasoning state');
      scenario.base.setSettings({ thinkEnabled: true, thinkAlwaysExpanded: false });
      const restored = scenario.page();
      for (const key of Object.keys(expectedDisabled)) check(row(restored, key).props['aria-disabled'], false);
      check(range(restored, 'thinkCollapseDelayMs').props.value, 2600);
      check(range(restored, 'thinkMaxLines').props.value, 32);
    }
  }
}
for (const primitive of [false, true]) {
  const switches = harness({ primitive });
  for (const key of Object.keys(newBooleanDefaults)) {
    for (const next of [!newBooleanDefaults[key], newBooleanDefaults[key]]) {
      const control = role(row(switches.page(), key), 'switch')[0];
      const beforeWrites = switches.writes.length;
      if (primitive) control.props.onCheckedChange(next); else control.props.onClick();
      check(switches.base.getSnapshot()[key], next);
      check(switches.writes.length, beforeWrites + 1);
    }
  }
}
const cascade = harness();
cascade.base.setSettings({ thinkEnabled: false, thinkAlwaysExpanded: true, thinkMaxLines: 32, thinkCollapseDelayMs: 2600 });
cascade.base.setSettings({ thinkEnabled: true });
check(row(cascade.page(), 'thinkAlwaysExpanded').props['aria-disabled'], false);
for (const key of ['thinkAutoExpand', 'thinkMaxLines', 'thinkCollapseDelayMs', 'thinkCollapseMs']) {
  check(row(cascade.page(), key).props['aria-disabled'], true, 'Re-enabled preview still honors its stored always-expanded preference');
}
cascade.base.setSettings({ thinkAlwaysExpanded: false });
check(range(cascade.page(), 'thinkCollapseDelayMs').props.value, 2600);
check(range(cascade.page(), 'thinkMaxLines').props.value, 32);
for (const primitive of [false, true]) {
  const switches = harness({ primitive });
  let control = role(row(switches.page(), 'cursorEnabled'), 'switch')[0];
  if (primitive) control.props.onCheckedChange(false); else control.props.onClick();
  check(switches.base.getSnapshot().cursorEnabled, false);
  control = role(row(switches.page(), 'cursorEnabled'), 'switch')[0];
  if (primitive) control.props.onChange({ target: { checked: true } }); else control.props.onClick();
  check(switches.base.getSnapshot().cursorEnabled, true);
}

const legacy = harness();
const legacyBefore = legacy.base.getSnapshot();
legacy.base.setSettings(retiredValues);
assert.equal(legacy.base.getSnapshot(), legacyBefore, 'Retired-only patches preserve snapshot identity');
check(Object.keys(legacy.base.getSnapshot()).length, 17);
for (const key of retiredKeys) check(Object.hasOwn(legacy.base.getSnapshot(), key), false);
const rawLegacy = harness({ nested: true, raw: retiredValues });
check(nodes(rawLegacy.page(), node => node.props['data-mx-setting']).map(node => node.props['data-mx-setting']), expectedGroups.flat());
// Verify actual persisted legacy data against source too, without requiring a
// concurrently rebuilt browser artifact or touching any desktop storage.
const legacyMemory = new Map([['dsh-matrix:settings:v1', JSON.stringify({ ...retiredValues,
  thinkEnabled: false, thinkAlwaysExpanded: true, toolAlwaysExpanded: true, thinkCollapseDelayMs: 2450.6 })]]);
const legacyStorage = { getItem: key => legacyMemory.get(key) ?? null, setItem: (key, value) => legacyMemory.set(key, value) };
const migrated = legacy.createMatrixStore({ storage: legacyStorage, eventTarget: null });
check(Object.keys(migrated.getSnapshot()), expectedGroups.flat());
check(migrated.getSnapshot().thinkCollapseDelayMs, 2451);
check(migrated.getSnapshot().thinkEnabled, false);
check(migrated.getSnapshot().thinkAlwaysExpanded, true);
check(migrated.getSnapshot().toolAlwaysExpanded, true);
for (const key of retiredKeys) {
  check(Object.hasOwn(migrated.getSnapshot(), key), false);
  check(Object.hasOwn(JSON.parse(legacyMemory.get('dsh-matrix:settings:v1')), key), false);
}
let migratedNotifications = 0;
const offMigrated = migrated.subscribe(() => migratedNotifications++);
const beforeMigrated = migrated.getSnapshot();
migrated.setSettings(retiredValues);
assert.equal(migrated.getSnapshot(), beforeMigrated);
check(migratedNotifications, 0, 'Retired-only updates do not publish or revive settings');
migrated.setSettings({ ...retiredValues, toolAlwaysExpanded: false });
check(migrated.getSnapshot().toolAlwaysExpanded, false);
check(migratedNotifications, 1);
for (const key of retiredKeys) check(Object.hasOwn(JSON.parse(legacyMemory.get('dsh-matrix:settings:v1')), key), false);
offMigrated();
migrated.dispose();

app.base.setSettings({ cursorEnabled: false, cursorSmoothness: 120, thinkEnabled: false, thinkCollapseDelayMs: 4200,
  turnRecycleMinutes: 100, thinkAlwaysExpanded: true, toolAlwaysExpanded: true });
let notifications = 0;
const unsubscribe = app.base.subscribe(() => notifications++);
const resetButton = reset(app.page());
check(resetButton.props.children, 'Reset defaults');
check(resetButton.props.type, 'button');
assert.ok(resetButton.props.className.includes('mx-config-button--secondary'));
const writesBeforeReset = app.writes.length;
resetButton.props.onClick();
check(app.writes.length, writesBeforeReset + 1, 'Reset defaults is one atomic settings patch');
check(app.base.getSnapshot(), app.DEFAULTS);
check(Object.keys(app.writes.at(-1)).length, 17, 'Reset patches all 17 native settings, including disabled children');
for (const [key, fallback] of Object.entries(newBooleanDefaults)) {
  check(role(row(app.page(), key), 'switch')[0].props['aria-checked'], fallback);
  check(row(app.page(), key).props['aria-disabled'], false, 'Reset restores the disclosure dependency state');
}
check(range(app.page(), 'thinkCollapseDelayMs').props.value, 1500, 'Reset restores the 1500ms delay slider');
check(range(app.page(), 'thinkCollapseDelayMs').props.disabled, false, 'Reset restores the enabled native delay');
check(notifications, 1);
unsubscribe();

for (const lang of ['zh', 'zh-CN', 'zh-TW', 'ZH_hans', '  zh-Hans  ']) {
  const localized = harness({ lang });
  const localizedTree = localized.page();
  check(type(localizedTree, 'h2')[0].props.children, 'Matrix 主题');
  check(reset(localizedTree).props.children, '恢复默认');
  check(type(localizedTree, 'legend').map(legend => legend.props.children), ['侧栏与导航', '平滑光标', '展开与收起', '滚动与长会话']);
  check(type(row(localizedTree, 'thinkCollapseDelayMs'), 'label')[0].props.children, '收起前停顿');
  check(type(row(localizedTree, 'thinkCollapseDelayMs'), 'p')[0].props.children, '思考完成后等待多久再自动收起（默认 1500 ms）');
  for (const [key, expected] of Object.entries({ cursorSmoothness: '45 ms', thinkMaxLines: '24 行', thinkCollapseDelayMs: '1500 ms',
    thinkCollapseMs: '180 ms', turnRecycleKeepTurns: '4 轮', turnRecycleMinutes: '5 分钟',
  })) check(output(localizedTree, key).props.children, expected);
}
for (const options of [{ lang: 'en-GB' }, { lang: 'fr' }, { lang: '' }, { noDocument: true }]) {
  check(type(harness(options).page(), 'h2')[0].props.children, 'Matrix theme');
}
const injected = harness({ lang: 'zh-CN' });
check(type(injected.page({ t: key => 'host:' + key }), 'h2')[0].props.children, 'host:title', 'Host-injected t takes priority');
check(output(injected.page({ t: key => 'host:' + key }), 'cursorSmoothness').props.children, '45 host:unitMs');
check(output(injected.page({ t: key => 'host:' + key }), 'thinkCollapseDelayMs').props.children, '1500 host:unitMs');
check(type(row(injected.page({ t: key => 'host:' + key }), 'thinkCollapseDelayMs'), 'label')[0].props.children, 'host:thinkCollapseDelayMs');
check(type(row(injected.page({ t: key => 'host:' + key }), 'thinkCollapseDelayMs'), 'p')[0].props.children, 'host:thinkCollapseDelayMsDesc');
check(type(injected.page({ t: () => undefined }), 'h2')[0].props.children, 'Matrix 主题', 'Missing injected translations use dictionary fallback');
check(type(injected.page({ t: key => key }), 'h2')[0].props.children, 'Matrix 主题');
check(type(injected.page({ t: 'not a function' }), 'h2')[0].props.children, 'Matrix 主题');
injected.document.documentElement.lang = 'en';
check(type(injected.page(), 'h2')[0].props.children, 'Matrix theme', 'Fallback follows the current document language on rerender');
const directDocumentLang = harness({ lang: '' });
directDocumentLang.document.lang = 'zh-CN';
check(type(directDocumentLang.page(), 'h2')[0].props.children, 'Matrix 主题');

const malformed = harness({ nested: true, raw: { cursorEnabled: 'false', cursorSize: 'invalid', thinkMaxLines: -1 } });
check(role(row(malformed.page(), 'cursorEnabled'), 'switch')[0].props['aria-checked'], true);
check(role(row(malformed.page(), 'cursorSize'), 'radio').map(button => button.props['aria-checked']), [false, true, false]);
check(range(malformed.page(), 'thinkMaxLines').props.value, 8);
for (const value of [-1, 5001, 1234.6, NaN, '2100']) {
  const rawDelay = harness({ nested: true, raw: { thinkCollapseDelayMs: value } });
  const expected = Number.isFinite(value) ? Math.min(5000, Math.max(0, Math.round(value))) : 1500;
  check(range(rawDelay.page(), 'thinkCollapseDelayMs').props.value, expected, 'Raw snapshots normalize the delay before rendering');
}
for (const [key, fallback] of Object.entries(newBooleanDefaults)) {
  for (const value of ['false', 1, null, undefined]) {
    const rawBoolean = harness({ nested: true, raw: { [key]: value } });
    check(role(row(rawBoolean.page(), key), 'switch')[0].props['aria-checked'], fallback, 'Raw snapshots reject non-boolean values');
  }
  for (const value of [true, false]) {
    const rawBoolean = harness({ nested: true, raw: { [key]: value } });
    check(role(row(rawBoolean.page(), key), 'switch')[0].props['aria-checked'], value);
  }
}
const invalidDelayWrites = app.writes.length;
for (const value of ['invalid', 'Infinity', '-Infinity']) range(app.page(), 'thinkCollapseDelayMs').props.onChange({ currentTarget: { value } });
check(app.writes.length, invalidDelayWrites, 'Reject non-finite delay slider input');
check(Object.keys(app.DICTIONARY.zh).sort(), Object.keys(app.DICTIONARY.en).sort(), 'English and Chinese dictionary keys must stay aligned');
console.log('config checks passed (' + assertions + ' value assertions plus accessibility and disabled-event guards; 17 native controls in 4 groups)');

