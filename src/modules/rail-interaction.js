/**
 * Own only interactions started in this flyout. Shared context menus are mounted
 * by another React root, so React bubbling alone cannot identify their portals.
 * Snapshot existing overlays before an action, then follow newly mounted menus,
 * submenus and dialogs through their whole lifetime (including menu -> dialog).
 */
function railInteraction({ document, window, contains, cancelClose, resume }) {
  const selector = '[role="menu"], [role="dialog"], [role="alertdialog"], .bw-ctx-overlay';
  const overlays = new Set();
  const cancelledDrags = new WeakSet();
  let baseline = new Set();
  let accepting = false;
  let armTimer = null;
  let releaseTimer = null;
  let dragging = false;
  let dragToken = null;
  let dragCheckTimer = null;
  let menuActive = false;
  let pointer = null;
  let lastTarget = null;
  let disposed = false;
  const listeners = [];
  const query = () => Array.from(document.querySelectorAll?.(selector) ?? []);
  const refresh = () => {
    const follow = accepting || overlays.size > 0;
    for (const root of overlays) if (!root.isConnected) overlays.delete(root);
    if (follow) {
      for (const root of query()) {
        if (!baseline.has(root) && !contains(root)) overlays.add(root);
      }
    }
    return overlays.size > 0;
  };
  const owns = (node) => Boolean(node && (contains(node)
    || Array.from(overlays).some((root) => root.contains?.(node))));
  const held = () => dragging || pointer !== null || menuActive || accepting || refresh();
  const reconsider = () => {
    if (!disposed && !held()) resume(lastTarget);
  };
  const beginOverlay = () => {
    if (disposed) return;
    if (!accepting && !refresh()) baseline = new Set(query());
    accepting = true;
    cancelClose();
    if (armTimer !== null) window.clearTimeout(armTimer);
    // Covers deferred React commits, without claiming unrelated future dialogs.
    armTimer = window.setTimeout(() => {
      armTimer = null;
      refresh();
      accepting = false;
      reconsider();
    }, 220);
  };
  const track = (event) => {
    lastTarget = event.target;
    if (owns(lastTarget)) cancelClose();
  };
  const end = (event, all = false) => {
    if (event?.type === 'drop' || event?.type === 'dragover') track(event);
    // dragend and captured pointerup target the SOURCE, not the node under
    // the pointer. Re-evaluate the actual destination once at gesture end.
    if (Number.isFinite(event?.clientX) && Number.isFinite(event?.clientY)
      && (event.clientX !== 0 || event.clientY !== 0) && document.elementFromPoint) {
      lastTarget = document.elementFromPoint(event.clientX, event.clientY);
    }
    if (all) {
      dragging = false; dragToken = null; pointer = null;
      if (dragCheckTimer !== null) window.clearTimeout(dragCheckTimer);
      dragCheckTimer = null;
    }
    else if (!dragging) pointer = null;
    if (releaseTimer !== null) window.clearTimeout(releaseTimer);
    // Drop handlers and menu actions must finish before leave-close is restored.
    releaseTimer = window.setTimeout(() => {
      releaseTimer = null;
      reconsider();
    }, 0);
  };
  const listen = (target, type, handler) => {
    target.addEventListener(type, handler, true);
    listeners.push(() => target.removeEventListener(type, handler, true));
  };
  listen(document, 'pointermove', track);
  listen(document, 'pointerover', track);
  listen(document, 'pointerdown', (event) => {
    track(event);
    refresh();
    if (!owns(event.target)) return;
    beginOverlay();
    if (event.button !== 0 || !contains(event.target)) return;
    if (event.target?.closest?.('[draggable="true"]')) {
      pointer = event.pointerId;
      cancelClose();
    }
  });
  listen(document, 'contextmenu', (event) => {
    track(event);
    if (owns(event.target)) beginOverlay();
  });
  listen(document, 'keydown', (event) => {
    if (event.key !== 'Escape' && owns(event.target)) beginOverlay();
    if (event.key === 'Escape' && (dragging || pointer !== null)) {
      cancelledDrags.add(event);
      end(event, true);
    }
  });
  listen(document, 'dragstart', (event) => {
    if (event.defaultPrevented || !contains(event.target)) return;
    const token = {};
    dragToken = token;
    dragging = true;
    cancelClose();
    // Target/React handlers run after capture; a cancelled start has no dragend.
    // stopPropagation alone is valid BW dragging, so only cancellation unlocks.
    const checkCancelled = () => {
      if (disposed || dragToken !== token || !event.defaultPrevented) return;
      end(event, true);
    };
    Promise.resolve().then(checkCancelled);
    // Native dispatch may checkpoint microtasks between listeners. Validate
    // once after dispatch too, even when BW stops propagation at the target.
    if (dragCheckTimer !== null) window.clearTimeout(dragCheckTimer);
    dragCheckTimer = window.setTimeout(() => { dragCheckTimer = null; checkCancelled(); }, 0);
  });
  listen(document, 'dragover', track);
  listen(document, 'drop', (event) => end(event, true));
  listen(document, 'dragend', (event) => end(event, true));
  for (const type of ['pointerup', 'pointercancel']) {
    listen(document, type, (event) => {
      if (type === 'pointerup') track(event);
      if (pointer === event.pointerId) end(event);
    });
  }
  // Losing window focus is not proof that an HTML5 drag ended (it may be
  // crossing into another window). Only drop/dragend/Escape release that lease.
  listen(window, 'blur', (event) => { if (!dragging) end(event, true); });
  const Observer = window.MutationObserver;
  const observer = typeof Observer === 'function' ? new Observer(() => {
    const hadOverlays = overlays.size > 0;
    refresh();
    if (hadOverlays && !overlays.size) reconsider();
  }) : null;
  observer?.observe(document.body, { childList: true, subtree: true });
  return {
    held, owns, beginOverlay, cancelledDrag: (event) => cancelledDrags.has(event),
    setMenuActive(value) { menuActive = value; beginOverlay(); },
    dispose() {
      if (disposed) return;
      disposed = true;
      dragToken = null;
      if (dragCheckTimer !== null) window.clearTimeout(dragCheckTimer);
      dragCheckTimer = null;
      observer?.disconnect();
      for (const unlisten of listeners) unlisten();
      if (armTimer !== null) window.clearTimeout(armTimer);
      if (releaseTimer !== null) window.clearTimeout(releaseTimer);
      overlays.clear();
    },
  };
}

module.exports = { railInteraction };
