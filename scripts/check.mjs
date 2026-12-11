/**
 * Checks that do not need a running DSH:
 *   - the rebuilt client module parses and registers
 *   - the rail history slot filters, searches and routes sessions through DSH
 *   - the rail panel is anchored before paint on first open and reopen
 *   - the rail hover spans its sidebar and nested portals without taking focus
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
import { runStaticChecks } from './check-static.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const failures = [];
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

// Advance hover deadlines deterministically without a desktop or wall-clock waits.
function createTimers() {
  let now = 0;
  let sequence = 0;
  const pending = new Map();
  return {
    setTimeout(callback, delay = 0, ...args) {
      const id = ++sequence;
      pending.set(id, { callback, args, due: now + Math.max(0, Number(delay) || 0) });
      return id;
    },
    clearTimeout: (id) => pending.delete(id),
    advance(milliseconds) {
      const deadline = now + milliseconds;
      while (true) {
        const next = Array.from(pending).filter(([, timer]) => timer.due <= deadline)
          .sort(([leftId, left], [rightId, right]) => left.due - right.due || leftId - rightId)[0];
        if (!next) break;
        const [id, timer] = next;
        pending.delete(id);
        now = timer.due;
        timer.callback(...timer.args);
      }
      now = deadline;
    },
    get pending() { return pending.size; },
  };
}

// Evaluate slot registration and navigation without a desktop or a host profile.
async function checkRail(registration, document, browserWindow, timers) {
  const element = (type, props) => ({ type, props });
  let opened = null;
  let query = '';
  let workspaceEntries = [];
  let effects = null;
  let monitorBrowser = false;
  let emptyBrowser = false;
  const windowListeners = browserWindow.listeners;
  let mountPoint = null;
  let hookFrame = null;
  const flyoutHooks = {
    refs: [], memos: [], effects: [], pendingLayout: [], pendingPassive: [],
  };
  const sameDependencies = (previous, next) => previous !== undefined && next !== undefined
    && previous.length === next.length && previous.every((value, index) => Object.is(value, next[index]));
  const registerEffect = (effect, dependencies, phase) => {
    if (!hookFrame) return effects?.push(effect);
    const index = hookFrame.effectIndex++;
    const previous = flyoutHooks.effects[index];
    if (previous && sameDependencies(previous.dependencies, dependencies)) return;
    const current = { dependencies, cleanup: undefined };
    flyoutHooks.effects[index] = current;
    const pending = phase === 'layout' ? flyoutHooks.pendingLayout : flyoutHooks.pendingPassive;
    pending.push(() => {
      previous?.cleanup?.();
      current.cleanup = effect();
    });
  };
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
      useEffect: (effect, dependencies) => registerEffect(effect, dependencies, 'passive'),
      useLayoutEffect: (effect, dependencies) => registerEffect(effect, dependencies, 'layout'),
      useId: () => 'matrix-history',
      useMemo: (factory, dependencies) => {
        if (!hookFrame) return factory();
        const index = hookFrame.memoIndex++;
        const previous = flyoutHooks.memos[index];
        if (!previous || !sameDependencies(previous.dependencies, dependencies)) {
          flyoutHooks.memos[index] = { dependencies, value: factory() };
        }
        return flyoutHooks.memos[index].value;
      },
      useRef: (initial) => {
        if (!hookFrame) return { current: initial };
        const index = hookFrame.refIndex++;
        return flyoutHooks.refs[index] ??= { current: initial };
      },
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
    '@deepseek-ai/dsh-client-ui-primitives': { Menu: () => null },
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
  const api = registration.factory((name) => {
    assert.ok(name in modules, 'unexpected runtime module: ' + name);
    return modules[name];
  });
  const store = api.INTERNALS.createMatrixStore({ eventTarget: null });
  api.INTERNALS.registerRailHistory(context, store.railHistory);
  const history = components.get('matrix-session-history');
  assert.equal(history?.options.name, 'sidebar.footer.action');
  const setMode = (mode) => store.setSettings({ sidebarCollapse: mode });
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
      workspaceId: 'project', title: 'Project', path: 'D:' + '\\Projects\\Matrix',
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
  const inside = {};
  const nestedPortal = {};
  const outside = {};
  const railItem = {};
  const railListeners = new Map();
  const rail = {
    contains: (target) => target === rail || target === trigger || target === railItem,
    addEventListener: (type, listener) => {
      assert.equal(railListeners.has(type), false, `duplicate rail ${type} listener`);
      railListeners.set(type, listener);
    },
    removeEventListener: (type, listener) => {
      assert.equal(railListeners.get(type), listener);
      railListeners.delete(type);
    },
  };
  let focused = null;
  let triggerRect = { left: 16, right: 52, top: 412, bottom: 448 };
  const trigger = {
    contains: (target) => target === trigger,
    focus: () => { focused = trigger; document.activeElement = trigger; },
    closest: (selector) => {
      assert.equal(selector, '[class$="_sidebarCol"]');
      return rail;
    },
    getBoundingClientRect: () => triggerRect,
  };
  const panelElement = {
    contains: (target) => target === panelElement || target === inside,
    focus: () => { focused = inside; document.activeElement = inside; },
    style: { values: new Map(), setProperty(name, value) { this.values.set(name, value); } },
  };
  const pointer = (target, options = {}) => ({
    target, currentTarget: target, pointerType: 'mouse', relatedTarget: null, ...options,
  });
  const click = (options = {}) => ({
    ...pointer(trigger), detail: 0, pointerType: undefined, ...options,
  });
  let mountedTriggerRef = null;
  let mountedPanelRef = null;
  const renderControl = () => {
    hookFrame = { refIndex: 0, memoIndex: 0, effectIndex: 0 };
    let children;
    try {
      children = control.child.type(control.child.props).props.children;
    } finally {
      hookFrame = null;
    }
    const [button, portal] = children;
    mountedTriggerRef = button.props.ref;
    mountedTriggerRef.current = trigger;
    const nextPanelRef = portal?.child.props.ref ?? null;
    const mountingPanel = nextPanelRef !== null && mountedPanelRef !== nextPanelRef;
    if (mountedPanelRef && mountedPanelRef !== nextPanelRef) {
      mountedPanelRef.current = null;
    }
    mountedPanelRef = nextPanelRef;
    if (mountingPanel) panelElement.style.values.clear();
    if (mountedPanelRef) mountedPanelRef.current = panelElement;
    for (const effect of flyoutHooks.pendingLayout.splice(0)) effect();
    if (mountingPanel) {
      // This is the first paint boundary: DOM refs exist and layout effects have
      // run, but passive effects cannot repair missing initial coordinates yet.
      assert.equal(
        panelElement.style.values.get('--mx-history-left'), `${triggerRect.right + 8}px`,
        'the newly mounted panel must be horizontally anchored before passive effects',
      );
      assert.equal(
        panelElement.style.values.get('--mx-history-top'), `${triggerRect.top}px`,
        'the newly mounted panel must be vertically anchored before passive effects',
      );
    }
    for (const effect of flyoutHooks.pendingPassive.splice(0)) effect();
    return children;
  };
  const unlisten = () => {
    for (const effect of flyoutHooks.effects) effect?.cleanup?.();
    flyoutHooks.effects.length = 0;
  };
  const clickTrigger = (options = {}) => renderControl()[0].props.onClick(click(options));
  const [closedButton, noPanel] = renderControl();
  assert.equal(noPanel, null);
  assert.equal(closedButton.props['aria-expanded'], false);
  closedButton.props.onClick(click());
  const [button, portal] = renderControl();
  const panel = portal.child;
  assert.equal(portal.target, document.body);
  assert.equal(button.props['aria-controls'], panel.props.id);
  assert.equal(button.props['aria-expanded'], true);
  assert.equal(panel.props.popover, undefined);
  assert.equal(panel.props.ref.current.style.values.get('--mx-history-left'), '60px');
  assert.equal(panel.props.ref.current.style.values.get('--mx-history-top'), '412px');
  assert.equal(panel.props.ref.current.style.values.get('--mx-history-width'), '380px');
  assert.equal(panel.props.ref.current.style.values.get('--mx-history-height'), '480px');
  assert.equal(typeof windowListeners.get('resize'), 'function');
  assert.equal(typeof windowListeners.get('scroll:capture'), 'function');
  assert.equal(focused, inside);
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
  clickTrigger();
  renderControl();
  document.listeners.get('pointerdown')(pointer(outside));
  assert.equal(opened, null);
  renderControl();
  unlisten();
  assert.equal(document.listeners.size, 0);
  assert.equal(windowListeners.size, 0);
  assert.equal(railListeners.size, 0);

  // Hover owns neither focus nor click dismissal, and touch never opens on enter.
  document.activeElement = outside;
  focused = null;
  renderControl()[0].props.onPointerEnter(pointer(trigger, { pointerType: 'touch' }));
  assert.equal(opened, null, 'touch pointerenter must not open history');
  timers.advance(220);
  assert.equal(opened, null);
  const hoverOpen = () => {
    document.activeElement = outside;
    focused = null;
    renderControl()[0].props.onPointerEnter(pointer(trigger));
    assert.notEqual(opened, null, 'mouse pointerenter must open without a timer');
    const [hoverButton, hoverPortal] = renderControl();
    assert.equal(hoverButton.props['aria-expanded'], true);
    assert.equal(hoverPortal.target, document.body);
    const body = hoverPortal.child.props.children;
    effects = [];
    let listTree;
    let mountList;
    try {
      const list = body.type(body.props);
      listTree = list.type(list.props);
      mountList = effects;
    } finally {
      effects = null;
    }
    const [, controls] = listTree.props.children;
    const [searchField] = controls.props.children;
    if (searchField.props.ref) {
      searchField.props.ref.current = {
        focus: () => { focused = inside; document.activeElement = inside; },
      };
    }
    for (const effect of mountList) effect();
    assert.equal(focused, null, 'hover opening must not focus the panel or search field');
    assert.equal(document.activeElement, outside);
    assert.equal(typeof railListeners.get('pointerenter'), 'function');
    assert.equal(typeof railListeners.get('pointerleave'), 'function');
    return hoverPortal.child;
  };
  const railEnter = (options = {}) => railListeners.get('pointerenter')(pointer(rail, options));
  const railLeave = (options = {}) => railListeners.get('pointerleave')(pointer(rail, options));
  const panelEnter = (currentPanel, target = inside, options = {}) => {
    return currentPanel.props.onPointerEnter(pointer(target, { currentTarget: panelElement, ...options }));
  };
  const panelLeave = (currentPanel, target = inside, options = {}) =>
    currentPanel.props.onPointerLeave(pointer(target, { currentTarget: panelElement, ...options }));
  const assertClosed = () => {
    assert.equal(opened, null);
    const [, missingPanel] = renderControl();
    assert.equal(missingPanel, null);
    assert.equal(mountedPanelRef, null);
    assert.equal(railListeners.size, 0, 'closed history must release native rail listeners');
    assert.equal(document.listeners.size, 0);
    assert.equal(windowListeners.size, 0);
    assert.equal(timers.pending, 0, 'closed history must release hover timers');
  };
  let hoverPanel = hoverOpen();
  clickTrigger({ detail: 1, pointerType: 'mouse' });
  assert.notEqual(opened, null, 'the first click after hover must keep history open');
  hoverPanel = renderControl()[1].child;
  assert.equal(focused, null);
  assert.equal(document.activeElement, outside);

  // Staying anywhere in the rail keeps the body portal open.
  railEnter({ relatedTarget: trigger });
  timers.advance(500);
  assert.notEqual(opened, null);
  railLeave({ relatedTarget: outside });
  timers.advance(219);
  assert.notEqual(opened, null, 'history must stay open until the 220 ms deadline');
  assert.equal(focused, null);
  timers.advance(1);
  assertClosed();

  // Reopening mounts a fresh panel and must measure the button's new position
  // before paint; cached style values from the previous mount cannot satisfy it.
  const originalTriggerRect = triggerRect;
  triggerRect = { left: 56, right: 92, top: 288, bottom: 324 };
  hoverPanel = hoverOpen();
  document.listeners.get('pointerdown')(pointer(outside));
  assertClosed();
  triggerRect = originalTriggerRect;

  // Reentering either the rail or panel cancels the pending close.
  hoverPanel = hoverOpen();
  railLeave({ relatedTarget: outside });
  timers.advance(219);
  railEnter({ relatedTarget: outside });
  timers.advance(221);
  assert.notEqual(opened, null, 'rail reentry must cancel delayed close');
  railLeave({ relatedTarget: panelElement });
  panelEnter(hoverPanel, inside, { relatedTarget: railItem });
  timers.advance(220);
  assert.notEqual(opened, null, 'moving from rail to body portal must keep history open');
  panelLeave(hoverPanel, inside, { relatedTarget: outside });
  timers.advance(219);
  panelEnter(hoverPanel, inside, { relatedTarget: outside });
  timers.advance(221);
  assert.notEqual(opened, null, 'panel reentry must cancel delayed close');
  panelLeave(hoverPanel, inside, { relatedTarget: railItem });
  railEnter({ relatedTarget: panelElement });
  timers.advance(220);
  assert.notEqual(opened, null, 'moving from body portal to rail must keep history open');
  panelEnter(hoverPanel);
  railLeave({ relatedTarget: outside });
  timers.advance(220);
  assert.notEqual(opened, null, 'rail leave must not close while the panel is occupied');
  railEnter();
  panelLeave(hoverPanel);
  timers.advance(220);
  assert.notEqual(opened, null, 'panel leave must not close while the rail is occupied');

  // React enter/leave from nested portals belongs to the logical panel region.
  railLeave({ relatedTarget: nestedPortal });
  panelEnter(hoverPanel, nestedPortal, { relatedTarget: railItem });
  assert.equal(panelElement.contains(nestedPortal), false);
  timers.advance(220);
  assert.notEqual(opened, null, 'nested child portal hover must keep history open');
  panelLeave(hoverPanel, nestedPortal, { relatedTarget: outside });
  timers.advance(219);
  panelEnter(hoverPanel, nestedPortal, { relatedTarget: outside });
  timers.advance(221);
  assert.notEqual(opened, null, 'nested portal reentry must cancel delayed close');
  assert.equal(focused, null);
  assert.equal(document.activeElement, outside);
  panelLeave(hoverPanel, nestedPortal, { relatedTarget: outside });
  timers.advance(219);
  assert.notEqual(opened, null);
  timers.advance(1);
  assertClosed();

  // Click-driven opens retain keyboard/touch focus and immediate dismissal.
  for (const event of [{ detail: 0 }, { detail: 1, pointerType: 'touch' }]) {
    document.activeElement = outside;
    focused = null;
    clickTrigger(event);
    renderControl();
    assert.notEqual(opened, null);
    assert.equal(focused, inside, 'keyboard and touch clicks must focus the panel');
    assert.equal(document.activeElement, inside);
    document.listeners.get('pointerdown')(pointer(outside));
    assertClosed();
  }
  hoverPanel = hoverOpen();
  railLeave({ relatedTarget: outside });
  const hoverEscape = press(trigger);
  document.listeners.get('keydown')(hoverEscape);
  assert.equal(hoverEscape.defaultPrevented, true);
  assert.equal(focused, trigger);
  assertClosed();
  timers.advance(220);
  assert.equal(opened, null);

  // Real HistoryFlyout integration: capture sees HTML5 dragstart even when BW
  // stops bubbling on the session row, and every leave/timer path stays locked.
  hoverPanel = hoverOpen();
  panelEnter(hoverPanel);
  document.listeners.get('dragstart:capture')({ type: 'dragstart', target: inside });
  panelLeave(hoverPanel, inside, { relatedTarget: outside });
  document.listeners.get('dragover:capture')({ type: 'dragover', target: outside });
  timers.advance(1000);
  assert.notEqual(opened, null, 'native drag over the conversation must not close the real flyout');
  document.listeners.get('dragend:capture')({ type: 'dragend', target: inside });
  timers.advance(219);
  assert.notEqual(opened, null);
  timers.advance(1);
  assertClosed();

  hoverPanel = hoverOpen();
  inside.closest = () => inside;
  document.listeners.get('pointerdown:capture')({ ...pointer(inside), button: 0, pointerId: 9 });
  panelLeave(hoverPanel, inside, { relatedTarget: outside });
  document.listeners.get('pointermove:capture')({ target: outside });
  timers.advance(1000);
  assert.notEqual(opened, null, 'pointer drag over the conversation must remain held');
  document.listeners.get('pointerup:capture')({ type: 'pointerup', target: outside, pointerId: 9 });
  timers.advance(220);
  assertClosed();
  delete inside.closest;

  const openPanel = () => {
    if (opened === null) clickTrigger();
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
  assert.deepEqual(labelsIn(search('d:' + '/projects/matrix').results), [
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
  const sharedActions = [
    { id: 'official/pin', label: 'Pin', icon: { key: 'workspace.pin' } },
    { id: 'bw-session-extras/bw-move-group', label: 'Move to group', separatorBefore: true },
  ];
  const sharedSelections = [];
  const sharedMenus = { resolve: () => ({
    source: { subscribe: () => () => {}, getSnapshot: () => sharedActions },
    ready: Promise.resolve(), select: (id) => sharedSelections.push(id), dispose() {},
  }) };
  const face = {
    localStore: () => local,
    setMenuBridge: bridge,
    contextMenuFaceOf: () => sharedMenus,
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
  const browserAdapter = api.INTERNALS.betterWorkspaceBrowser;
  for (const locale of [undefined, null, {}, { bind: null }, { bind: 'unsupported' }]) {
    assert.equal(browserAdapter({ locale }, better), null, 'missing optional locale binding must select Matrix fallback');
  }
  assert.equal(browserAdapter({ locale: { bind: () => null } }, better), null, 'a non-translator binding must select Matrix fallback');
  const boundBrowser = browserAdapter(context, better);
  assert.equal(boundBrowser.component, better.component);
  assert.equal(boundBrowser.t('workspace'), 'betterWorkspace:workspace', 'compatible bound hosts retain Better Workspace integration');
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
    return wrapper.props.children[0];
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
  assert.equal(typeof browser.props.setMenuBridge, 'function');
  assert.notEqual(browser.props.setMenuBridge, bridge, 'the sidebar bridge is never published by the flyout');
  assert.equal(typeof browser.props.contextMenuFaceOf().open, 'function');
  assert.equal(browser.props.shippedBrowserFace(), null);
  assert.equal(face.setMenuBridge, bridge);
  const menuRender = getBoundary().render();
  const menuWrapper = menuRender.type(menuRender.props);
  const [menuBrowser, menuNode] = menuWrapper.props.children;
  let movedPayload = null;
  menuBrowser.props.setMenuBridge({ moveGroup: (...args) => { movedPayload = args; } });
  menuBrowser.props.contextMenuFaceOf().open({ kind: 'session', value: { sessionId: 'past', displayTitle: 'Work session' } }, { x: 20, y: 30 });
  await new Promise((resolve) => {
    const unsubscribe = menuBrowser.props.contextMenuFaceOf().active.subscribe(() => { unsubscribe(); resolve(); });
  });
  const occurrence = menuNode.type(menuNode.props);
  const menuElement = occurrence.type(occurrence.props);
  assert.equal(menuElement.props.portal, true);
  assert.equal(menuElement.props.contextual, true);
  assert.deepEqual(Array.from(menuElement.props.items, (item) => item.id), [
    'official/pin', 'bw-session-extras/bw-move-group:separator', 'bw-session-extras/bw-move-group',
  ]);
  menuElement.props.onSelect('bw-session-extras/bw-move-group');
  assert.equal(movedPayload[0], 'session');
  assert.equal(movedPayload[1].id, 'past');
  assert.equal(sharedSelections.length, 0, 'BW actions must not invoke the hidden sidebar dialog');
  assert.notEqual(opened, null, 'moving to a group does not navigate away or close the flyout');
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
  clickTrigger(); // dismiss before the async navigation completes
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
  const checkRendered = effects.at(-1);
  effects = null;
  checkRendered();
  assert.equal(render.type(render.props), render.props.fallback);
  monitorBrowser = false;
  assert.ok(!Array.from(components.values()).some(({ options }) => options.name === 'sidebar.workspaces'));
  unlisten();
  if (mountedPanelRef) mountedPanelRef.current = null;
  mountedTriggerRef.current = null;
  assert.equal(document.listeners.size, 0);
  assert.equal(windowListeners.size, 0);
  assert.equal(railListeners.size, 0);
  assert.equal(timers.pending, 0);
}

// Render the shipped native configuration through the real keyed-slot entry.
// Host-only dependencies stay lazy, and optional UI primitives are absent here.
function checkNativeConfiguration(registration) {
  const jsx = (type, props, key) => ({ type, props: props || {}, key });
  const modules = {
    'react/jsx-runtime': { jsx, jsxs: jsx },
    react: { useId: () => 'matrix-config', useSyncExternalStore: (_subscribe, getSnapshot) => getSnapshot() },
  };
  const api = registration.factory((name) => {
    if (!Object.prototype.hasOwnProperty.call(modules, name)) throw new Error('optional host dependency unavailable');
    return modules[name];
  });
  assert.equal(typeof api.INTERNALS.mountThinkPreview, 'function', 'native think engine is exported');
  const store = api.INTERNALS.createMatrixStore({ eventTarget: null });
  let registrationRecord;
  let removed = false;
  const ctx = {
    locale: {}, // The configuration slot must not require a locale.bind API.
    slots: {
      inject(slot, register) { assert.equal(slot, 'plugins.bundle.config'); return register(); },
      register(options, component) { registrationRecord = { options, component }; return () => { removed = true; }; },
    },
  };
  let dispose;
  try {
    dispose = api.INTERNALS.registerConfigPanel(ctx, store);
    assert.equal(typeof dispose, 'function', 'configuration registration retains its cleanup handle');
    assert.equal(registrationRecord.options.name, 'plugins.bundle.config');
    assert.equal(registrationRecord.options.key, 'dsh-matrix-theme');
    assert.equal(registrationRecord.options.locale, 'settings.matrix');
    assert.equal(registrationRecord.component({ view: 'sidebar' }), null);
    function render() {
      const component = registrationRecord.component({ view: 'page', t: (key) => key });
      const root = component.type(component.props);
      const groups = [], rows = [];
      function visit(node) {
        if (!node || typeof node !== 'object') return;
        if (Array.isArray(node)) { node.forEach(visit); return; }
        if (node.type === 'fieldset') groups.push(node);
        if (node.props?.['data-mx-setting']) rows.push(node);
        visit(node.props?.children);
      }
      visit(root);
      return { groups, rows };
    }
    const initial = render();
    assert.equal(initial.groups.length, 4, 'native configuration has four semantic groups');
    assert.equal(initial.rows.length, 17, 'native configuration exposes exactly seventeen controls');
    assert.equal(Object.keys(api.INTERNALS.DEFAULTS).length, 17, 'every native setting has a control');
    assert.equal(new Set(initial.rows.map((row) => row.props['data-mx-setting'])).size, 17);
    store.setSettings({ thinkEnabled: false, toolAlwaysExpanded: false });
    const tool = render().rows.find((row) => row.props['data-mx-setting'] === 'toolAlwaysExpanded');
    assert.ok(tool, 'independent tool disclosure control remains available');
    assert.ok(!tool.props['aria-disabled'], 'tool expansion is independent of the think switch');
    const control = tool.props.children[1].props.children;
    assert.ok(!control.props.disabled, 'native tool toggle is interactive with think disabled');
    control.props.onClick();
    const snapshot = store.getSnapshot();
    assert.equal((snapshot.settings || snapshot).toolAlwaysExpanded, true);
  } finally {
    if (typeof dispose === 'function') dispose();
    store.dispose();
  }
  assert.equal(removed, true, 'configuration slot cleanup is retained');
}

// 1. Parse and register the built browser module in the same classic-script
//    shape DSH uses, then verify the factory's public face.
const client = read('lib/client.js');
try {
  let registration;
  const timers = createTimers();
  const listeners = new Map();
  const browserWindowListeners = new Map();
  const browserWindow = {
    listeners: browserWindowListeners,
    innerWidth: 1280,
    innerHeight: 900,
    setTimeout: timers.setTimeout,
    clearTimeout: timers.clearTimeout,
    addEventListener: (type, listener, capture) => browserWindowListeners.set(type + (capture ? ':capture' : ''), listener),
    removeEventListener: (type, listener, capture) => {
      const key = type + (capture ? ':capture' : '');
      assert.equal(browserWindowListeners.get(key), listener);
      browserWindowListeners.delete(key);
    },
  };
  const document = {
    body: {},
    documentElement: {},
    listeners,
    addEventListener: (type, listener, capture) => listeners.set(type + (capture ? ':capture' : ''), listener),
    removeEventListener: (type, listener, capture) => {
      const key = type + (capture ? ':capture' : '');
      assert.equal(listeners.get(key), listener);
      listeners.delete(key);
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
    setTimeout: timers.setTimeout,
    clearTimeout: timers.clearTimeout,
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
  assert.ok(client.includes('plugins.bundle.config'), 'plugin page is not registered');
  assert.ok(!client.includes("'settings.general.item'"), 'obsolete general setting rows remain registered');
  assert.ok(client.includes("startupBehavior === 'collapsed'"), 'startup collapse preference is not applied');
  assert.ok(client.includes('ctx.layout.toggleSidebar()'), 'startup behavior does not use DSH layout service');
  assert.ok(client.includes("'dsh-matrix:startup-sidebar'"), 'startup preference is not persisted');
  assert.match(client, /[.]mountThinkPreview\s*\(\s*store\s*[,)]/, 'entry mounts the native think engine');
  checkNativeConfiguration(registration);
  await checkRail(registration, document, browserWindow, timers);
} catch (error) {
  failures.push(`lib/client.js client or rail regression: ${error.stack || error.message}`);
}

// 2. Marker replaced and CSS present.
if (client.includes('__MATRIX_CSS__')) failures.push('CSS marker still present in lib/client.js');
if (!client.includes('data-dsh-matrix')) failures.push('root marker missing from client bundle');

// 3. Tokenized CSS/source guards cover every stylesheet and discovered source.
const css = read('src/styles/matrix.css') + '\n' + read('src/styles/features.css');
const audit = runStaticChecks(root);
failures.push(...audit.failures);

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

// 4. Typography, gradient allowlisting and feature contracts run in check-static.

// 5. Manifest and patch resolve.
const pkg = JSON.parse(read('package.json'));
for (const [key, rel] of Object.entries({ main: pkg.main, client: pkg.exports?.['./client'] })) {
  if (typeof rel !== 'string' || !fs.existsSync(path.join(root, rel))) failures.push(`package ${key} path missing: ${rel}`);
}
if (pkg.dsh?.bundle?.patch !== './cordis.patch.yml') failures.push('package dsh.bundle.patch is not ./cordis.patch.yml');
if (!pkg.dsh?.client?.inject?.includes('@deepseek-ai/dsh-client-ui-theme')) failures.push('client inject does not require ui-theme');
if (!read('cordis.patch.yml').includes("name: 'dsh-matrix-theme'")) failures.push('cordis patch does not insert the package');
// 6. Discovery in check-static includes all src JS, stylesheet CSS, script
//    modules, localized READMEs, and package/browser artifacts (no hand list).
for (const script of fs.readdirSync(path.join(root, 'scripts')).filter((name) => /^check-.+[.]mjs$/.test(name) && name !== 'check-static.mjs').sort()) {
  try { await import(new URL('./' + script, import.meta.url)); }
  catch (error) { failures.push(script + ': ' + (error?.stack || error)); }
}
if (failures.length > 0) {
  console.error('FAIL');
  for (const failure of failures) console.error(' -', failure);
  process.exitCode = 1;
} else {
  console.log('OK: bundle, preserved rail, all discovered engine/config tests, CSS, package and ' + audit.files.length + ' audited files.');
}
