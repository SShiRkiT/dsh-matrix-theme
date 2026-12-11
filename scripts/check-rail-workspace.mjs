/** Deterministic 0.48.1 contract tests; no installed plugin/profile is required. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

function load(name) {
  const module = { exports: {} };
  runInNewContext(readFileSync(new URL('../src/modules/' + name + '.js', import.meta.url), 'utf8'), { module, console });
  return module.exports;
}
const { createRailMenu, railMenuEntries } = load('rail-menu');
const { railInteraction } = load('rail-interaction');
const plain = (value) => JSON.parse(JSON.stringify(value));
let checks = 0;
async function check(name, run) { await run(); checks++; console.log('PASS: rail workspace: ' + name); }
function source(initial) {
  let value = initial;
  const listeners = new Set();
  return { getSnapshot: () => value, subscribe: (listener) => { listeners.add(listener); return () => listeners.delete(listener); },
    set(next) { value = next; for (const listener of listeners) listener(); } };
}
function timers() {
  let time = 0, next = 0;
  const pending = new Map();
  return {
    pending,
    setTimeout(run, delay = 0) { const id = ++next; pending.set(id, { run, due: time + delay }); return id; },
    clearTimeout(id) { pending.delete(id); },
    advance(ms) {
      const end = time + ms;
      for (;;) {
        const row = [...pending].filter(([, item]) => item.due <= end).sort((a, b) => a[1].due - b[1].due || a[0] - b[0])[0];
        if (!row) break;
        pending.delete(row[0]); time = row[1].due; row[1].run();
      }
      time = end;
    },
  };
}
function events() {
  const listeners = new Map();
  return { listeners,
    addEventListener(type, callback, capture = false) {
      const key = type + ':' + capture;
      assert(!listeners.has(key)); listeners.set(key, callback);
    },
    removeEventListener(type, callback, capture = false) {
      const key = type + ':' + capture;
      assert.equal(listeners.get(key), callback); listeners.delete(key);
    },
    dispatch(type, input = {}, atTarget) {
      const event = { type, button: 0, pointerId: 1, defaultPrevented: false, cancelBubble: false,
        preventDefault() { this.defaultPrevented = true; },
        stopPropagation() { this.cancelBubble = true; }, ...input };
      listeners.get(type + ':true')?.(event);
      if (!event.cancelBubble) atTarget?.(event);
      if (!event.cancelBubble) listeners.get(type + ':false')?.(event);
      return event;
    },
  };
}
function region() {
  const clock = timers(), document = events(), window = { ...events(), ...clock };
  const panel = {}, outside = {}, roots = [];
  const row = { closest: () => row };
  const observers = [];
  window.MutationObserver = class {
    constructor(callback) { this.callback = callback; observers.push(this); }
    observe() { this.active = true; }
    disconnect() { this.active = false; }
  };
  document.body = {};
  document.querySelectorAll = () => roots.filter((root) => root.isConnected);
  let closed = false, deadline = null, releases = 0;
  const cancelClose = () => { if (deadline !== null) clock.clearTimeout(deadline); deadline = null; };
  const contains = (node) => node === row || node === panel;
  let activity;
  const leave = (target = outside) => {
    if (contains(target) || activity.owns(target) || activity.held()) return;
    cancelClose();
    deadline = clock.setTimeout(() => { deadline = null; if (!activity.held()) closed = true; }, 220);
  };
  activity = railInteraction({ document, window, contains, cancelClose,
    resume: (target) => { releases++; leave(target); } });
  function overlay() {
    const root = { isConnected: true, contains: (node) => node === root || node === root.child, child: {} };
    roots.push(root); mutate(); return root;
  }
  function mutate() { for (const observer of observers) if (observer.active) observer.callback([]); }
  function clean() {
    activity.dispose(); cancelClose();
    assert.equal(document.listeners.size, 0); assert.equal(window.listeners.size, 0);
    assert(observers.every((observer) => !observer.active)); assert.equal(clock.pending.size, 0);
  }
  return { clock, document, window, row, panel, outside, activity, leave, overlay, mutate, clean,
    get closed() { return closed; }, get releases() { return releases; } };
}

// Mirrors the public MenuResolution and the BW 0.48.1 contribution namespace.
// Critically, a session's menu payload contains id/title, NOT workspaceId.
function registry() {
  let selected = [], disposed = 0;
  const views = source([
    { id: 'official/pin', label: 'Pin', icon: { key: 'workspace.pin' }, commandId: 'session.pin' },
    { id: 'official/rename', label: 'Rename' },
    { id: 'third-party/action', label: 'Extension', danger: true },
    { id: 'bw-session-extras/bw-move-group', label: 'Move to group', separatorBefore: true },
    { id: 'bw-session-extras/bw-select', label: 'Select' },
    { id: 'bw-session-extras/bw-customize', label: 'Appearance', afterContent: true },
    { id: 'other/submenu', label: 'More', children: [{ id: 'other/submenu/child', label: 'Child', disabled: true }] },
  ]);
  const face = { active: source(null), close() {}, resolve(target) {
    let live = true;
    return { source: views, ready: Promise.resolve(),
      select(id) { if (live) { selected.push([target, id]); live = false; } },
      dispose() { if (live) disposed++; live = false; },
    };
  } };
  return { face, views, selected, get disposed() { return disposed; } };
}
const target = { kind: 'session', value: { sessionId: 'session-a', displayTitle: 'Unchanged title' } };
function owner() {
  let dialog = null, selected = false;
  const membership = new Map();
  // This is the newer bridge's recovery path, NOT the retired local menu's
  // payload.workspaceId path. Assignments never rewrite the session title.
  const workspaces = [{ workspaceId: 'workspace-a', sessionIds: ['session-a'] }];
  const face = {
    label: (key) => key === 'batch.select' ? 'Select' : 'Deselect', selectedIn: () => selected,
    toggleSelect: () => { selected = !selected; }, customize() {},
    moveGroup(kind, payload) {
      const workspace = workspaces.find((row) => row.sessionIds.includes(payload.id));
      dialog = { kind, id: payload.id, workspaceId: workspace?.workspaceId,
        confirm(groupId) { assert(this.workspaceId); membership.set(this.id, { workspaceId: this.workspaceId, groupId }); dialog = null; } };
    },
  };
  return { face, membership, get dialog() { return dialog; }, get selected() { return selected; } };
}
await check('shared registry preserves every official/third-party entry, separators, icons, shortcuts and nested submenu flags', () => {
  const r = registry(), o = owner(), menu = createRailMenu(() => r.face);
  menu.setBridge(o.face); menu.faceOf().open(target, { x: 10, y: 20 });
  const catalog = [{ id: 'session.pin', keys: ['Ctrl', 'P'] }];
  const project = (actions) => railMenuEntries(actions, catalog, (icon) => icon.key, target, o.face);
  // Independent expected projection of the native View.tsx contract, not the
  // same projection function on both sides of an equality assertion.
  const sidebar = [
    { id: 'official/pin', label: 'Pin', icon: 'workspace.pin', shortcut: catalog[0] },
    { id: 'official/rename', label: 'Rename' },
    { id: 'third-party/action', label: 'Extension', danger: true },
    { type: 'separator', id: 'bw-session-extras/bw-move-group:separator' },
    { id: 'bw-session-extras/bw-move-group', label: 'Move to group' },
    { id: 'bw-session-extras/bw-select', label: 'Select' },
    { id: 'bw-session-extras/bw-customize', label: 'Appearance' },
    { id: 'other/submenu', label: 'More', submenu: [{ id: 'other/submenu/child', label: 'Child', disabled: true }] },
  ];
  const flyout = project(menu.getSnapshot().resolution.source.getSnapshot());
  assert.deepEqual(plain(flyout), plain(sidebar));
  assert.equal(flyout[0].icon, 'workspace.pin'); assert.equal(flyout[0].shortcut, catalog[0]);
  assert.equal(flyout[3].type, 'separator'); assert.equal(flyout.at(-1).submenu[0].disabled, true);
  menu.select('third-party/action'); assert.equal(r.selected[0][1], 'third-party/action');
  menu.dispose();
});
await check('move-group resolves workspace, opens the floating owner dialog, confirms durable membership and survives body portals', () => {
  const h = region(), r = registry(), o = owner(), menu = createRailMenu(() => r.face);
  let nativeWrites = 0;
  r.face.setMenuBridge = () => nativeWrites++;
  menu.setBridge(o.face);
  h.document.dispatch('contextmenu', { target: h.row });
  menu.faceOf().open(target, { x: 1, y: 2 });
  const popup = h.overlay();
  h.leave(h.outside); h.clock.advance(1000); assert.equal(h.closed, false);
  h.document.dispatch('pointerdown', { target: popup.child });
  menu.select('bw-session-extras/bw-move-group');
  assert.equal(o.dialog.workspaceId, 'workspace-a'); assert.equal(r.selected.length, 0);
  popup.isConnected = false;
  const dialog = h.overlay(); h.mutate();
  h.leave(h.outside); h.clock.advance(1000); assert.equal(h.closed, false);
  h.document.dispatch('pointerdown', { target: dialog.child });
  o.dialog.confirm('target-group');
  assert.deepEqual(o.membership.get('session-a'), { workspaceId: 'workspace-a', groupId: 'target-group' });
  assert.equal(target.value.displayTitle, 'Unchanged title'); assert.equal(nativeWrites, 0);
  dialog.isConnected = false; h.mutate(); h.clock.advance(440); assert.equal(h.closed, true);
  menu.dispose(); h.clean();
});
await check('local selection and labels follow the floating bridge, not the hidden sidebar selection state', () => {
  const r = registry(), o = owner(), menu = createRailMenu(() => r.face);
  menu.setBridge(o.face); menu.faceOf().open(target, {}); menu.select('bw-session-extras/bw-select');
  assert.equal(o.selected, true);
  menu.faceOf().open(target, {});
  const projected = railMenuEntries(r.views.getSnapshot(), [], () => null, target, o.face);
  assert.equal(projected.find((item) => item.id === 'bw-session-extras/bw-select').label, 'Deselect');
  menu.dispose();
});
await check('removed/disabled/submenu parent actions cannot execute, close/dispose cancel resolutions, and delayed callbacks are inert', () => {
  const r = registry(), o = owner(), menu = createRailMenu(() => r.face);
  menu.setBridge(o.face); menu.faceOf().open(target, {});
  menu.select('other/submenu'); menu.select('other/submenu/child'); assert(menu.getSnapshot());
  r.views.set([]); menu.select('bw-session-extras/bw-move-group'); assert.equal(o.dialog, null);
  menu.close(); assert.equal(r.disposed, 1);
  menu.select('official/pin'); assert.equal(r.selected.length, 0);
  menu.dispose();
});
await check('HTML5 drag holds across external conversation, pointercancel, leave deadlines and stale timers, then resumes outside close', () => {
  const h = region();
  h.leave(h.outside); // a pre-existing timer must be canceled at dragstart capture
  h.document.dispatch('dragstart', { target: h.row });
  h.document.dispatch('pointercancel', { target: h.row });
  h.document.dispatch('dragover', { target: h.outside });
  h.leave(); h.clock.advance(10000); assert.equal(h.closed, false);
  h.document.dispatch('dragend', { target: h.row });
  h.clock.advance(219); assert.equal(h.closed, false);
  h.clock.advance(1); assert.equal(h.closed, true); h.clean();
});
await check('drop handlers complete before unlock; an internal drop keeps the panel open', () => {
  const h = region(); h.document.dispatch('dragstart', { target: h.row });
  h.document.dispatch('drop', { target: h.panel });
  assert.equal(h.closed, false); h.clock.advance(1000); assert.equal(h.closed, false);
  h.document.dispatch('pointermove', { target: h.outside }); h.leave(); h.clock.advance(220);
  assert.equal(h.closed, true); h.clean();
});
await check('pointer drag stays held until matching pointerup/cancel and restores hover behavior', () => {
  for (const finish of ['pointerup', 'pointercancel']) {
    const h = region(); h.document.dispatch('pointerdown', { target: h.row, pointerId: 7 });
    h.document.dispatch('pointermove', { target: h.outside }); h.leave();
    h.document.dispatch('pointerup', { target: h.outside, pointerId: 8 });
    h.clock.advance(1000); assert.equal(h.closed, false);
    h.document.dispatch(finish, { target: h.outside, pointerId: 7 }); h.clock.advance(220);
    assert.equal(h.closed, true); h.clean();
  }
});
await check('escape and window cancellation release drag; unrelated external drags never acquire a lease', () => {
  const native = region(); native.document.dispatch('dragstart', { target: native.row });
  native.document.dispatch('dragover', { target: native.outside }); native.window.dispatch('blur');
  native.clock.advance(1000); assert.equal(native.closed, false, 'window blur must not unlock an ongoing HTML5 drag');
  native.document.dispatch('keydown', { target: native.row, key: 'Escape' });
  native.clock.advance(220); assert.equal(native.closed, true); native.clean();
  const pointer = region(); pointer.document.dispatch('pointerdown', { target: pointer.row });
  pointer.document.dispatch('pointermove', { target: pointer.outside }); pointer.window.dispatch('blur');
  pointer.clock.advance(440); assert.equal(pointer.closed, true); pointer.clean();
  const h = region(); h.document.dispatch('dragstart', { target: h.outside });
  h.leave(); h.clock.advance(220); assert.equal(h.closed, true); h.clean();
});
await check('portal submenus stay owned across menu replacement while pre-existing unrelated dialogs never pin the flyout', () => {
  const h = region(), oldDialog = h.overlay();
  h.document.dispatch('contextmenu', { target: h.row });
  const popup = h.overlay(); h.clock.advance(220);
  const submenu = h.overlay(); h.document.dispatch('pointermove', { target: h.outside });
  h.leave(); h.clock.advance(1000); assert.equal(h.closed, false);
  popup.isConnected = false; h.mutate(); assert.equal(h.activity.held(), true);
  submenu.isConnected = false; h.mutate(); h.clock.advance(220); assert.equal(h.closed, true);
  assert.equal(oldDialog.isConnected, true); h.clean();
});
await check('disposing during a pending gesture removes every timer/listener/observer and cannot revive the flyout', () => {
  const h = region(); h.document.dispatch('pointerdown', { target: h.row });
  h.document.dispatch('dragstart', { target: h.row }); h.overlay(); h.clean();
  h.clock.advance(10000); assert.equal(h.closed, false);
});
await check('async metadata preparation holds the flyout before portal mount and cannot resurrect a dismissed occurrence', async () => {
  const h = region(), r = registry(), o = owner();
  let ready;
  const pending = new Promise((resolve) => { ready = resolve; });
  const resolve = r.face.resolve;
  r.face.resolve = (target) => ({ ...resolve(target), ready: pending });
  const menu = createRailMenu(() => r.face, () => null, () => {}, (active) => h.activity.setMenuActive(active));
  menu.setBridge(o.face); menu.faceOf().open(target, {});
  h.document.dispatch('pointermove', { target: h.outside }); h.leave();
  h.clock.advance(10000); assert.equal(h.closed, false); assert.equal(menu.getSnapshot().prepared, false);
  const prepared = new Promise((resolve) => {
    const unsubscribe = menu.subscribe(() => {
      if (menu.getSnapshot()?.prepared) { unsubscribe(); resolve(); }
    });
  });
  ready(); await prepared; assert.equal(menu.getSnapshot().prepared, true);
  menu.close(); h.clock.advance(440); assert.equal(h.closed, true);
  menu.dispose(); h.clean();
  const another = createRailMenu(() => r.face); another.setBridge(o.face);
  another.faceOf().open(target, {}); another.close(); await Promise.resolve();
  assert.equal(another.getSnapshot(), null); another.dispose();
});
await check('gesture end hit-testing handles source-targeted dragend and captured pointerup outside the panel', () => {
  for (const kind of ['native', 'pointer']) {
    const h = region(); h.document.elementFromPoint = () => h.outside;
    if (kind === 'native') h.document.dispatch('dragstart', { target: h.row });
    else h.document.dispatch('pointerdown', { target: h.row });
    h.clock.advance(1000); assert.equal(h.closed, false);
    h.document.dispatch(kind === 'native' ? 'dragend' : 'pointerup', { target: h.row, clientX: 500, clientY: 200 });
    h.clock.advance(220); assert.equal(h.closed, true); h.clean();
  }
});
await check('repeated gestures toggle the same target like the shared popup without touching the sidebar bridge', () => {
  const r = registry(), menu = createRailMenu(() => r.face); menu.setBridge(owner().face);
  menu.faceOf().open(target, { x: 10, y: 20 }); assert(menu.getSnapshot());
  menu.faceOf().open(target, { x: 11, y: 21 }); assert.equal(menu.getSnapshot(), null); menu.dispose();
});
await check('incompatible menu callbacks or resolutions fail closed into the caller fallback', () => {
  let unavailable = 0;
  const menu = createRailMenu(() => ({ resolve: () => ({}) }), () => null, () => unavailable++);
  menu.setBridge({}); assert.equal(unavailable, 1);
  menu.setBridge(owner().face);
  assert.throws(() => menu.faceOf().open(target, {}), /unsupported menu resolution/);
  assert.equal(unavailable, 2); assert.equal(menu.getSnapshot(), null); menu.dispose();
});
await check('an already-cancelled dragstart never acquires a native lease and pointerup restores leave-close', async () => {
  const h = region();
  h.document.dispatch('pointerdown', { target: h.row, pointerId: 7 });
  h.document.dispatch('dragstart', { target: h.row, defaultPrevented: true });
  h.document.dispatch('pointerup', { target: h.outside, pointerId: 7 });
  await Promise.resolve();
  h.clock.advance(220);
  assert.equal(h.activity.held(), false);
  h.clock.advance(220);
  assert.equal(h.closed, true);
  h.clean();
});
await check('target-stage drag cancellation releases only its own lease and disposed checks stay inert', async () => {
  const h = region();
  h.document.dispatch('pointerdown', { target: h.row });
  const event = h.document.dispatch('dragstart', { target: h.row }, (event) => event.preventDefault());
  assert.equal(event.defaultPrevented, true);
  h.document.dispatch('pointermove', { target: h.outside });
  h.leave(h.outside);
  await Promise.resolve();
  h.clock.advance(220);
  assert.equal(h.activity.held(), false, 'cancelled native start must not leave either gesture lease behind');
  h.clock.advance(220);
  assert.equal(h.closed, true, 'no dragend is dispatched for a cancelled start');
  h.clean();

  // Browser-driven dispatch can checkpoint microtasks between capture and
  // target listeners, unlike a nested JavaScript dispatchEvent call.
  const native = region();
  native.document.dispatch('pointerdown', { target: native.row });
  const nativeEvent = { type: 'dragstart', target: native.row, defaultPrevented: false };
  native.document.listeners.get('dragstart:true')(nativeEvent);
  await Promise.resolve();
  nativeEvent.defaultPrevented = true; // target listener runs after the checkpoint
  native.document.dispatch('pointermove', { target: native.outside });
  native.leave(native.outside);
  native.clock.advance(440);
  assert.equal(native.activity.held(), false);
  assert.equal(native.closed, true, 'post-dispatch validation must observe target cancellation');
  native.clean();

  const replacement = region();
  replacement.document.dispatch('dragstart', { target: replacement.row }, (event) => event.preventDefault());
  replacement.document.dispatch('dragstart', { target: replacement.row });
  await Promise.resolve();
  replacement.document.dispatch('dragover', { target: replacement.outside });
  replacement.clock.advance(1000);
  assert.equal(replacement.activity.held(), true, 'a stale cancellation must not release a newer drag');
  replacement.document.dispatch('drop', { target: replacement.outside });
  replacement.clock.advance(220);
  assert.equal(replacement.closed, true);
  replacement.clean();

  const disposed = region();
  disposed.document.dispatch('dragstart', { target: disposed.row }, (event) => event.preventDefault());
  disposed.clean();
  await Promise.resolve();
  assert.equal(disposed.clock.pending.size, 0, 'late cancellation cannot recreate timers after dispose');
});
await check('BW stopPropagation without preventDefault keeps the native lease until an actual drop', async () => {
  const h = region();
  h.document.dispatch('pointerdown', { target: h.row });
  const event = h.document.dispatch('dragstart', { target: h.row }, (event) => event.stopPropagation());
  assert.equal(event.cancelBubble, true);
  assert.equal(event.defaultPrevented, false);
  await Promise.resolve();
  h.document.dispatch('pointercancel', { target: h.row });
  h.document.dispatch('dragover', { target: h.outside });
  h.window.dispatch('blur');
  h.leave(h.outside);
  h.clock.advance(10000);
  assert.equal(h.activity.held(), true);
  assert.equal(h.closed, false);
  h.document.dispatch('drop', { target: h.outside });
  h.clock.advance(220);
  assert.equal(h.activity.held(), false);
  assert.equal(h.closed, true);
  h.clean();
});
await check('throwing official and third-party selections dispose exactly once and preserve the original exception', () => {
  for (const id of ['official/throw', 'third-party/throw']) {
    const r = registry(), calls = [], failure = new Error(id);
    r.views.set([{ id, label: id }]);
    r.face.resolve = () => ({ source: r.views, ready: Promise.resolve(),
      select(selected) { assert.equal(selected, id); calls.push('select'); throw failure; },
      dispose() { calls.push('dispose'); },
    });
    const menu = createRailMenu(() => r.face);
    menu.setBridge(owner().face);
    menu.faceOf().open(target, { x: 10, y: 20 });
    assert.throws(() => menu.select(id), (error) => error === failure);
    assert.deepEqual(calls, ['select', 'dispose']);
    assert.equal(menu.getSnapshot(), null);
    menu.close(); menu.dispose();
    assert.deepEqual(calls, ['select', 'dispose'], 'later close/dispose must not release twice');
  }
});
console.log('OK: ' + checks + ' shared-menu/drag/portal contract regressions.');
