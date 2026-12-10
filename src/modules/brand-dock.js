/**
 * Move the sidebar brand into the account footer: the original logo row is
 * hidden, and a dock holding a visual copy of the brand sits on the sidebar
 * column, above the account row. The dock opens the existing account menu;
 * the three-dot button lives in the dock so signing in cannot cover it.
 * @returns disposer for the observer and dock.
 */
function mountBrandDock() {
  let dock;
  let sidebarHost;
  let scheduled;
  let disposed = false;
  const ignoredSelector = '[data-conversation-scroll]';

  const launcherButton = (sidebar) => {
    const row = sidebar.querySelector('[class*="_triggerRow"]');
    const candidates = row?.querySelectorAll(
      'button[aria-haspopup="menu"], button[aria-haspopup="dialog"]',
    ) ?? [];
    return [...candidates].find((button) => !button.disabled
      && !button.closest('[hidden], [inert], [class*="_notifications"], [role="menu"]')) ?? null;
  };

  /**
   * Copy the brand identity into the dock visual. The brand button only exists
   * while the sidebar is expanded, so a dock built in the rail starts empty and
   * is filled the next time the brand shows up.
   */
  const fillVisual = (visual, brand) => {
    if (brand === null || visual.childElementCount > 0) return;
    const identity = brand.querySelector('[class*="_brandIdentity"]');
    if (identity !== null) visual.append(identity.cloneNode(true));
  };

  const buildDock = (sidebar, brand) => {
    const next = document.createElement('div');
    next.dataset.dshBrandDock = '';
    const visual = document.createElement('span');
    visual.dataset.dshBrandVisual = '';
    fillVisual(visual, brand);
    const dots = document.createElement('button');
    dots.type = 'button';
    dots.dataset.dshAccountDots = '';
    dots.setAttribute('aria-label', 'Account menu');
    dots.setAttribute('aria-haspopup', 'menu');
    next.append(visual, dots);
    next.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      launcherButton(sidebar)?.click();
    });
    sidebar.append(next);
    return next;
  };

  const ensure = () => {
    const sidebar = document.querySelector('[class$="_sidebarCol"]');
    if (sidebar === null) return;
    sidebarHost = sidebar;
    if (launcherButton(sidebar) === null) {
      dock?.remove();
      return;
    }
    const brand = sidebar.querySelector('button[class*="_brand"]')
      ?? sidebar.querySelector('[class*="_logoRow"] > [class*="_brand"]');
    if (dock !== undefined && dock.isConnected && dock.parentElement === sidebar) {
      const visual = dock.querySelector('[data-dsh-brand-visual]');
      if (visual !== null) fillVisual(visual, brand);
      return;
    }
    dock?.remove();
    dock = buildDock(sidebar, brand);
  };

  const schedule = () => {
    if (disposed) return;
    scheduled ??= requestAnimationFrame(() => {
      scheduled = undefined;
      if (!disposed) ensure();
    });
  };
  const relevantMutation = (entry) => {
    const changed = [...(entry.addedNodes ?? []), ...(entry.removedNodes ?? [])];
    // A real dock/sidebar removal wins even if React moved its host into an
    // otherwise ignored subtree. Inspect node identity, not copied attributes.
    if (changed.some((node) => (dock && (node === dock || node.contains?.(dock)))
      || (sidebarHost && (node === sidebarHost || node.contains?.(sidebarHost))))) return true;
    const target = entry.target.nodeType === 1 ? entry.target : entry.target.parentElement;
    if (target?.closest?.(ignoredSelector)) return false;
    return true;
  };

  schedule();
  const observer = new MutationObserver((entries) => {
    if (!disposed && entries.some(relevantMutation)) schedule();
  });
  observer.observe(document.documentElement, { childList: true, subtree: true });
  return () => {
    if (disposed) return;
    disposed = true;
    observer.disconnect();
    if (scheduled !== undefined) cancelAnimationFrame(scheduled);
    scheduled = undefined;
    dock?.remove();
    dock = sidebarHost = undefined;
  };
}


module.exports = { mountBrandDock };
