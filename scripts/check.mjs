/**
 * Checks that do not need a running DSH:
 *   - the rebuilt client module parses and registers
 *   - the rail history slot filters, searches and routes sessions through DSH
 *   - the rail reuses an active Better Workspace component without replacing its slot
 *   - the stylesheet is inlined (template marker gone)
 *   - every rule is gated on html[data-dsh-matrix]
 *   - package exports and the cordis patch point at real files
 *   - no font-family/font-size declarations (DSH owns type settings)
 *   - no secrets or local machine paths leaked into the shipped tree
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const failures = [];
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

// Evaluate slot registration and navigation without a desktop or a host profile.
async function checkRail(registration, document, browserWindow) {
  const element = (type, props) => ({ type, props });
  let opened = null;
  let query = '';
  let workspaceEntries = [];
  let effects = null;
  let monitorBrowser = false;
  let emptyBrowser = false;
  const windowListeners = browserWindow.listeners;
  let mountPoint = null;
  const update = (previous, next) => typeof next === 'function' ? next(previous) : next;
  const snapshotStore = (initial) => {
    let snapshot = initial;
    return { getSnapshot: () => snapshot, set: (next) => { snapshot = next; } };
  };
  class MockComponent {
    constructor(props) {
      this.props = props;
    }
  }
  const modules = {
    'react/jsx-runtime': { jsx: element, jsxs: element },
    'react-dom': { createPortal: (child, target) => ({ child, target }) },
    react: {
      Component: MockComponent,
      useEffect: (effect) => effects?.push(effect),
      useId: () => 'matrix-history',
      useMemo: (factory) => factory(),
      useRef: () => ({ current: null }),
      useState: (initial) => {
        if (initial === undefined) return [mountPoint, (next) => { mountPoint = update(mountPoint, next); }];
        if (initial === null) return [opened, (next) => { opened = update(opened, next); }];
        if (typeof initial === 'string') return [query, (next) => { query = next; }];
        if (monitorBrowser) return [emptyBrowser, (next) => { emptyBrowser = next; }];
        return [initial, () => {}];
      },
      useSyncExternalStore: (subscribe, getSnapshot) => {
        const unsubscribe = subscribe(() => {});
        assert.equal(typeof unsubscribe, 'function');
        unsubscribe();
        return getSnapshot();
      },
    },
    '@deepseek-ai/dsh-client-store': { createSnapshotStore: snapshotStore },
  };
  const components = new Map();
  const calls = [];
  const context = {
    slots: {
      inject: (_slot, register) => register(),
      register: (options, component) => components.set(options.id, { options, component }),
      entriesOfSlot: (slot) => {
        assert.equal(slot, 'sidebar.workspaces');
        return workspaceEntries.slice(0, 1);
      },
      subscribe: (slot) => {
        assert.equal(slot, 'sidebar.workspaces');
        return () => {};
      },
    },
    locale: { bind: (namespace) => (key) => `${namespace}:${key}` },
    effect: () => {},
    inject: (services, start) => {
      assert.ok(services.includes('uiWorkspace'));
      start(context);
    },
    uiWorkspace: {
      openSession: (id) => calls.push(['session', id]),
      openWorkspace: async (id) => calls.push(['workspace', id]),
    },
  };
  registration.factory((name) => {
    assert.ok(name in modules, `unexpected runtime module: ${name}`);
    return modules[name];
  }).apply(context);

  const history = components.get('matrix-session-history');
  assert.equal(history?.options.name, 'sidebar.footer.action');
  const settings = components.get('matrix-sidebar-collapse');
  const { setMode } = settings.options.inject();
  const modeStore = history.options.inject().hooks.mode;
  const props = { t: (key) => key, useMode: (select) => select(modeStore.getSnapshot()) };
  assert.equal(history.component({ ...props, wide: true }), null);
  setMode('hidden');
  assert.equal(history.component({ ...props, wide: false }), null);
  setMode('rail');

  const sessions = {
    phase: 'ready',
    ids: ['past', 'current', 'blank', 'archived', 'child', 'loose'],
    byId: {
      past: { id: 'past', title: 'Work session' },
      current: { id: 'current', title: 'Current draft', blank: true, retainedBy: { mainView: 1 } },
      blank: { id: 'blank', title: 'Quiet draft', blank: true },
      archived: { id: 'archived', title: 'Archived match' },
      child: { id: 'child', title: 'Subagent match', origin: 'subagent' },
      loose: { id: 'loose', displayTitle: 'Ungrouped session' },
    },
  };
  const workspaces = {
    phase: 'ready',
    state: 'idle',
    archivedSessionIds: ['archived'],
    items: [{
      workspaceId: 'project', title: 'Project', path: 'D:\\Projects\\Matrix',
      sessionIds: ['past', 'current', 'blank', 'archived', 'child'],
    }],
  };
  const navList = {};
  document.querySelector = (selector) => {
    assert.equal(
      selector,
      'html[data-windows-titlebar][data-dsh-matrix][data-dsh-sidebar-collapse="rail"] '
        + '[class$="_frame"][data-sidebar-collapsed]:not([data-sidebar-drawer]) '
        + '> [class$="_sidebarCol"] > [data-slot="sidebar"] [class*="_root"]',
    );
    return { querySelector: (childSelector) => childSelector.includes('_panelList') ? navList : null };
  };
  effects = [];
  assert.equal(history.component({ ...props, wide: false }), null);
  const [mountRailHistory] = effects;
  effects = null;
  mountRailHistory();
  const control = history.component({
    ...props,
    wide: false,
    useSessions: (select) => select(sessions),
    useWorkspaces: (select) => select(workspaces),
  });
  assert.equal(control.target, navList);
  const renderControl = () => control.child.type(control.child.props).props.children;
  const [closedButton, noPanel] = renderControl();
  assert.equal(noPanel, null);
  assert.equal(closedButton.props['aria-expanded'], false);
  closedButton.props.onClick();
  effects = [];
  const [button, portal] = renderControl();
  const [attachListeners] = effects;
  effects = null;
  const panel = portal.child;
  assert.equal(portal.target, document.body);
  assert.equal(button.props['aria-controls'], panel.props.id);
  assert.equal(button.props['aria-expanded'], true);
  assert.equal(panel.props.popover, undefined);
  const inside = {};
  const nestedPortal = {};
  const outside = {};
  let focused = null;
  const trigger = {
    contains: (target) => target === trigger,
    focus: () => { focused = trigger; },
  };
  button.props.ref.current = {
    contains: (target) => target === trigger,
    focus: () => { focused = trigger; },
    getBoundingClientRect: () => ({ left: 16, right: 52, top: 412, bottom: 448 }),
  };
  panel.props.ref.current = {
    contains: (target) => target === inside,
    focus: () => { focused = inside; },
    style: { values: new Map(), setProperty(name, value) { this.values.set(name, value); } },
  };
  const unlisten = attachListeners();
  assert.equal(panel.props.ref.current.style.values.get('--mx-history-left'), '60px');
  assert.equal(panel.props.ref.current.style.values.get('--mx-history-top'), '412px');
  assert.equal(panel.props.ref.current.style.values.get('--mx-history-width'), '380px');
  assert.equal(panel.props.ref.current.style.values.get('--mx-history-height'), '480px');
  assert.equal(typeof windowListeners.get('resize'), 'function');
  assert.equal(typeof windowListeners.get('scroll'), 'function');
  assert.equal(focused, inside);
  const pointer = (target) => ({ target });
  const press = (target) => ({ key: 'Escape', target, preventDefault() { this.defaultPrevented = true; } });
  const nestedPointer = pointer(nestedPortal);
  panel.props.onPointerDownCapture({ target: nestedPortal, nativeEvent: nestedPointer });
  document.listeners.get('pointerdown')(nestedPointer);
  document.listeners.get('pointerdown')(pointer(inside));
  document.listeners.get('pointerdown')(pointer(trigger));
  assert.notEqual(opened, null);
  const nestedEscape = press(nestedPortal);
  panel.props.onKeyDownCapture({ target: nestedPortal, nativeEvent: nestedEscape });
  document.listeners.get('keydown')(nestedEscape);
  document.listeners.get('keydown')({ ...press(inside), defaultPrevented: true });
  assert.notEqual(opened, null);
  const escape = press(inside);
  document.listeners.get('keydown')(escape);
  assert.equal(escape.defaultPrevented, true);
  assert.equal(focused, trigger);
  assert.equal(opened, null);
  closedButton.props.onClick();
  document.listeners.get('pointerdown')(pointer(outside));
  assert.equal(opened, null);
  unlisten();
  assert.equal(document.listeners.size, 0);
  assert.equal(windowListeners.size, 0);
  const openPanel = () => {
    if (opened === null) closedButton.props.onClick();
    return renderControl()[1].child;
  };
  const panelBody = (currentPanel) => {
    const { type, props } = currentPanel.props.children;
    return type(props);
  };
  const renderList = () => {
    const list = panelBody(openPanel());
    const [, controls, results] = list.type(list.props).props.children;
    return { controls, results: results.type(results.props).props.children.filter(Boolean) };
  };
  const groups = renderList().results.filter((item) => item.type === 'details');
  assert.equal(groups.length, 2);
  const [label, past, current, workspace] = groups[0].props.children;
  assert.equal(groups[0].props.children.length, 4);
  assert.equal(label.props.children, 'Project');
  assert.equal(past.props.children, 'Work session');
  assert.equal(current.props['aria-current'], 'true');
  assert.equal(groups[1].props.children[1].props.children, 'Ungrouped session');
  await past.props.onClick();
  await workspace.props.onClick();
  assert.deepEqual(calls, [['session', 'past'], ['workspace', 'project']]);

  const search = (text) => {
    const [field] = renderList().controls.props.children;
    assert.equal(field.props.role, 'searchbox');
    field.props.onChange({ currentTarget: { value: text } });
    return renderList();
  };
  const rowsIn = (results) => results.flatMap((item) =>
    Array.isArray(item.props.children) ? item.props.children.slice(1).filter(Boolean) : []);
  const labelsIn = (results) => Array.from(rowsIn(results), (row) => row.props.children);
  assert.deepEqual(labelsIn(search('ＰＲＯＪＥＣＴ draft').results), [
    'Current draft', 'history.openWorkspace',
  ]);
  assert.deepEqual(labelsIn(search('d:/projects/matrix').results), [
    'Work session', 'Current draft', 'history.openWorkspace',
  ]);
  assert.deepEqual(labelsIn(search('ungrouped session').results), ['Ungrouped session']);
  for (const text of ['archived match', 'subagent match', 'quiet draft', 'never matches']) {
    const { results } = search(text);
    assert.equal(results.length, 1);
    assert.equal(results[0].props.children, 'history.noResults');
  }
  const [, clear] = renderList().controls.props.children;
  clear.props.onClick();
  assert.equal(renderList().controls.props.children[0].props.value, '');

  const bridge = () => { throw new Error('must not use the sidebar bridge'); };
  const local = { useStore: () => {}, actions: {} };
  const browserActions = [];
  const face = {
    localStore: () => local,
    setMenuBridge: bridge,
    contextMenuFaceOf: bridge,
    shippedBrowserFace: bridge,
    hooks: { directoryFlow: { getSnapshot: () => true, subscribe: () => () => {} } },
    open: (...args) => { browserActions.push(['open', ...args]); return 'opened'; },
    startSession: (...args) => { browserActions.push(['startSession', ...args]); },
    openWorkspace: async (...args) => {
      browserActions.push(['openWorkspace', ...args]);
      if (args[0] === 'denied') throw new Error('denied');
      return 'workspace opened';
    },
  };
  const better = {
    locale: 'betterWorkspace',
    component: () => element('div', { className: 'bw-root' }),
    inject: () => face,
  };
  const groupLabel = () => renderList().results[0].props.children[0].props.children;
  workspaceEntries = [{ locale: 'workspace' }, better];
  assert.equal(groupLabel(), 'Project');
  workspaceEntries = [{ ...better, inject: () => { throw new Error('changed face'); } }];
  assert.equal(groupLabel(), 'Project');
  workspaceEntries = [{ ...better, inject: () => ({ ...face, localStore: undefined }) }];
  assert.equal(groupLabel(), 'Project');

  workspaceEntries = [better];
  const getBoundary = () => {
    const body = panelBody(openPanel());
    const boundary = body.type(body.props);
    assert.ok(boundary.type.prototype instanceof MockComponent);
    return new boundary.type(boundary.props);
  };
  const getBrowser = () => {
    const render = getBoundary().render();
    const wrapper = render.type(render.props);
    assert.equal(wrapper.props['data-dsh-rail-better-workspace'], '');
    return wrapper.props.children;
  };
  const browser = getBrowser();
  assert.equal(browser.type, better.component);
  assert.equal(browser.props.wide, true);
  assert.equal(browser.props.t('workspace'), 'betterWorkspace:workspace');
  assert.equal(browser.props.localStore(), local);
  assert.equal(browser.props.useSessions((snapshot) => snapshot), sessions);
  assert.equal(browser.props.useWorkspaces((snapshot) => snapshot), workspaces);
  assert.equal(browser.props.useDirectoryFlow((occupied) => occupied), true);
  assert.equal(browser.props.hooks, undefined);
  assert.equal(browser.props.setMenuBridge, undefined);
  assert.equal(browser.props.contextMenuFaceOf, undefined);
  assert.equal(browser.props.shippedBrowserFace(), null);
  assert.equal(face.setMenuBridge, bridge);
  assert.equal(browser.props.open('past'), 'opened');
  assert.equal(opened, null);
  getBrowser().props.startSession('project');
  assert.equal(opened, null);
  const workspaceBrowser = getBrowser();
  await assert.rejects(workspaceBrowser.props.openWorkspace('denied'), /denied/);
  assert.notEqual(opened, null);
  const options = { preset: 'custom' };
  assert.equal(await workspaceBrowser.props.openWorkspace('project', undefined, options), 'workspace opened');
  assert.equal(opened, null);
  assert.deepEqual(browserActions, [
    ['open', 'past'], ['startSession', 'project'],
    ['openWorkspace', 'denied'], ['openWorkspace', 'project', undefined, options],
  ]);
  const delayed = getBrowser().props.openWorkspace('project');
  closedButton.props.onClick(); // dismiss before the async navigation completes
  openPanel();
  await delayed;
  assert.notEqual(opened, null);

  const boundary = getBoundary();
  boundary.state = boundary.constructor.getDerivedStateFromError();
  assert.equal(boundary.render(), boundary.props.fallback);
  const render = getBoundary().render();
  effects = [];
  monitorBrowser = true;
  const wrapper = render.type(render.props);
  wrapper.props.ref.current = { querySelector: () => null }; // Better Workspace's own boundary
  const [checkRendered] = effects;
  effects = null;
  checkRendered();
  assert.equal(render.type(render.props), render.props.fallback);
  monitorBrowser = false;
  assert.ok(!Array.from(components.values()).some(({ options }) => options.name === 'sidebar.workspaces'));
}

// 1. Parse and register the built browser module in the same classic-script
//    shape DSH uses, then verify the factory's public face.
const client = read('lib/client.js');
try {
  let registration;
  const listeners = new Map();
  const browserWindowListeners = new Map();
  const browserWindow = {
    listeners: browserWindowListeners,
    innerWidth: 1280,
    innerHeight: 900,
    addEventListener: (type, listener) => browserWindowListeners.set(type, listener),
    removeEventListener: (type, listener) => {
      assert.equal(browserWindowListeners.get(type), listener);
      browserWindowListeners.delete(type);
    },
  };
  const document = {
    body: {},
    documentElement: {},
    listeners,
    addEventListener: (type, listener) => listeners.set(type, listener),
    removeEventListener: (type, listener) => {
      assert.equal(listeners.get(type), listener);
      listeners.delete(type);
    },
  };
  vm.runInNewContext(client, {
    window: {
      ...browserWindow,
      __ModuleLoader__: { load: (value) => { registration = value; } },
      localStorage: { getItem: () => null, setItem: () => {} },
    },
    document,
    console,
  }, { filename: 'lib/client.js' });
  if (registration === undefined) throw new Error('no __ModuleLoader__.load registration');
  if (registration.id !== 'dsh-matrix-theme') throw new Error(`unexpected module id ${registration.id}`);
  const exportsProbe = registration.factory((name) => {
    throw new Error(`matrix client must not require ${name} at load time`);
  });
  if (typeof exportsProbe.apply !== 'function') throw new Error('missing apply export');
  for (const service of ['theme', 'slots', 'locale', 'layout']) {
    assert.ok(exportsProbe.inject?.includes(service), `missing ${service} inject`);
  }
  assert.ok(client.includes("id: 'matrix-sidebar-startup'"), 'startup sidebar setting is not registered');
  assert.ok(client.includes("startupBehavior === 'collapsed'"), 'startup collapse preference is not applied');
  assert.ok(client.includes('ctx.layout.toggleSidebar()'), 'startup behavior does not use DSH layout service');
  assert.ok(client.includes("'dsh-matrix:startup-sidebar'"), 'startup preference is not persisted');
  await checkRail(registration, document, browserWindow);
} catch (error) {
  failures.push(`lib/client.js client or rail regression: ${error.message}`);
}

// 2. Marker replaced and CSS present.
if (client.includes('__MATRIX_CSS__')) failures.push('CSS marker still present in lib/client.js');
if (!client.includes('data-dsh-matrix')) failures.push('root marker missing from client bundle');

// 3. Every top-level CSS rule is scoped to the marker (comments/at-rules aside).
const css = read('src/matrix.css');
const cssNoComments = css.replace(/\/\*[\s\S]*?\*\//g, '');
const unscoped = [];
for (const match of cssNoComments.matchAll(/(^|\n)([^{}\n][^{}]*)\{/g)) {
  const selector = match[2].trim();
  if (selector.startsWith('@') || selector.startsWith('/*') || selector.startsWith('*')) continue;
  if (!selector.includes('data-dsh-matrix') && !selector.startsWith('html[data-dsh-matrix]')) {
    unscoped.push(selector.split('\n')[0].slice(0, 80));
  }
}
if (unscoped.length > 0) failures.push(`unscoped CSS selectors: ${unscoped.join(' | ')}`);

if (!css.includes("[aria-keyshortcuts*='session.search']") || !css.includes("button[aria-label*='search' i]")) {
  failures.push('rail session-search control is not hidden');
}
if (!css.includes("[aria-keyshortcuts*='workspace.add']") || !css.includes("button[aria-label*='add workspace' i]")) {
  failures.push('rail workspace-add control is not hidden');
}
if (!css.includes("[data-dsh-rail-history-panel] {\n  --mx-history-gap: 8px;\n  position: fixed;\n  z-index: 40;\n  display: block;")) {
  failures.push('rail history panel remains hidden when opened');
}
if (!client.includes("createPortal(jsx(HistoryFlyout, props), mountPoint)")) {
  failures.push('rail history control is not portaled into the navigation list');
}
if (!css.includes('[data-dsh-rail-history] {\n  display: block;\n  flex: none;')) {
  failures.push('rail history control is not in the navigation flow');
}
if (css.includes('margin: 48px 0 12px')) {
  failures.push('new-session control still has the obsolete rail offset');
}

// 4. Typography stays with DSH's settings, and the surface stays flat.
if (/--dsw-font-family|--dsh-font-family|font-family\s*:/.test(cssNoComments)) {
  failures.push('stylesheet sets a font family; Matrix must inherit DSH fonts');
}
if (/font-size\s*:/.test(cssNoComments)) {
  failures.push('stylesheet sets a font size; Matrix must inherit DSH type settings');
}
if (/gradient\(/.test(cssNoComments)) {
  failures.push('stylesheet uses a gradient; Matrix keeps the canvas flat');
}

// 5. Manifest and patch resolve.
const pkg = JSON.parse(read('package.json'));
for (const [key, rel] of Object.entries({ main: pkg.main, client: pkg.exports?.['./client'] })) {
  if (typeof rel !== 'string' || !fs.existsSync(path.join(root, rel))) failures.push(`package ${key} path missing: ${rel}`);
}
if (pkg.dsh?.bundle?.patch !== './cordis.patch.yml') failures.push('package dsh.bundle.patch is not ./cordis.patch.yml');
if (!pkg.dsh?.client?.inject?.includes('@deepseek-ai/dsh-client-ui-theme')) failures.push('client inject does not require ui-theme');
if (!read('cordis.patch.yml').includes("name: 'dsh-matrix-theme'")) failures.push('cordis patch does not insert the package');

// 6. No secrets or machine paths in tracked-ready files.
const forbidden = [
  /api[_-]?key\s*[:=]/i,
  /sk-[a-z0-9]{16,}/i,
  /token=[a-z0-9]{20,}/i,
  /D:\\AI workstation/i,
  /C:\\Users\\/i,
  /DeepseekHarness/i,
];
for (const file of ['package.json', 'cordis.patch.yml', 'skin.json', 'README.md', 'README.zh.md', 'lib/index.js', 'lib/client.js', 'src/matrix.css', 'src/client.template.js']) {
  if (!fs.existsSync(path.join(root, file))) continue;
  const text = read(file);
  for (const pattern of forbidden) {
    if (pattern.test(text)) failures.push(`${file} matches forbidden pattern ${pattern}`);
  }
}

if (failures.length > 0) {
  console.error('FAIL');
  for (const failure of failures) console.error(' -', failure);
  process.exit(1);
}
console.log('OK: bundle, rail flyout/search/navigation, Better Workspace adapter and fallback, CSS and package checks.');
