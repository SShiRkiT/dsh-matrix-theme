const { railInteraction } = require('./rail-interaction');
const { createRailMenu, railMenuEntries } = require('./rail-menu');

const COLLAPSE_NAMESPACE = 'settings.matrix';

/**
 * Group navigable host-list sessions in native workspace order.
 * @param {import('@deepseek-ai/dsh-api-session-controller/client').SessionListState} sessions
 * @param {import('@deepseek-ai/dsh-api-workspace-controller/client').WorkspaceSnapshot} workspaces
 */
function groupRailSessions(sessions, workspaces) {
  const listed = new Set(sessions.ids);
  const archived = new Set(workspaces.archivedSessionIds);
  const assigned = new Set();
  const visible = (id) => {
    const row = sessions.byId[id];
    if (!listed.has(id) || !row || archived.has(id) || row.origin === 'subagent') {
      return [];
    }
    const current = (row.retainedBy?.mainView ?? 0) > 0;
    return row.blank && !current ? [] : [{ ...row, current }];
  };
  const groups = workspaces.items.map((workspace) => ({
    id: workspace.workspaceId,
    path: workspace.path,
    label: workspace.title || workspace.path.split(/[\\/]/).filter(Boolean).pop()
      || workspace.path,
    rows: workspace.sessionIds.flatMap((id) => {
      if (assigned.has(id)) return [];
      assigned.add(id);
      return visible(id);
    }),
  }));
  const remaining = sessions.ids.flatMap((id) => assigned.has(id) ? [] : visible(id));
  if (remaining.length > 0) groups.push({ id: null, label: '', rows: remaining });
  return groups;
}

const WORKSPACE_SLOT = 'sidebar.workspaces';
const BETTER_WORKSPACE_LOCALE = 'betterWorkspace';
const EMPTY_CATALOG = [];

/**
 * Read the active Better Workspace contribution, not a shadowed registration.
 * Optional slot APIs and unknown plugin versions leave the native view intact.
 * @param {import('@deepseek-ai/cordis').Context['slots']} slots
 */
function activeBetterWorkspace(slots) {
  try {
    const entry = slots.entriesOfSlot?.(WORKSPACE_SLOT)?.[0];
    return entry?.locale === BETTER_WORKSPACE_LOCALE ? entry : null;
  } catch {
    return null;
  }
}

/** @param {string} text */
function searchText(text) {
  return text.normalize('NFKC').toLowerCase().replaceAll('\\', '/');
}

/**
 * Read Better Workspace's own browser props, not a copy of its preferences.
 * The 0.48.1 browser owns its view store and publishes a singleton menu bridge.
 * @param {import('@deepseek-ai/cordis').Context} ctx
 * @param {NonNullable<ReturnType<typeof activeBetterWorkspace>>} entry
 */
function betterWorkspaceBrowser(ctx, entry) {
  try {
    if (typeof entry.component !== 'function') return null;
    const face = entry.inject?.();
    const local = face?.localStore?.();
    if (typeof local?.useStore !== 'function' || !local.actions) return null;
    if (!['open', 'startSession', 'openWorkspace'].every((key) => typeof face[key] === 'function')) {
      return null;
    }
    if (typeof face.contextMenuFaceOf !== 'function' || typeof face.setMenuBridge !== 'function'
      || typeof face.contextMenuFaceOf()?.resolve !== 'function') return null;
    const { hooks, ...props } = face;
    const directoryFlow = hooks?.directoryFlow;
    const locale = ctx.locale;
    // Some hosts expose only dictionary registration. Keep the native Matrix
    // fallback rather than assume the optional namespace binding API exists.
    if (typeof locale?.bind !== 'function') return null;
    const t = locale.bind(entry.locale);
    if (typeof t !== 'function') return null;
    return { component: entry.component, props, directoryFlow, t,
      translate: (namespace) => locale.bind(namespace) };
  } catch {
    return null;
  }
}

/**
 * Search the Matrix fallback without changing the host's grouping or row order.
 * @param {ReturnType<typeof groupRailSessions>} groups
 * @param {string[]} terms - Normalized non-empty search tokens.
 * @param {(key: string) => string} t - Translate fallback titles.
 */
function railResults(groups, terms, t) {
  const matches = (...fields) => {
    if (terms.length === 0) return true;
    const haystack = searchText(fields.filter(Boolean).join(' '));
    return terms.every((term) => haystack.includes(term));
  };
  return groups.flatMap((group) => {
    const label = group.label || t('history.ungrouped');
    const fields = [label, group.path];
    const workspaceMatch = matches(...fields);
    const rows = group.rows.flatMap((row) => {
      const display = row.title || row.displayTitle || t('history.untitled');
      if (!workspaceMatch && !matches(...fields, display, row.displayTitle)) return [];
      return [{ ...row, display }];
    });
    if (rows.length === 0 && (group.id === null || !workspaceMatch)) return [];
    return [{ ...group, label, rows }];
  });
}

/**
 * Register an additive history control without replacing DSH's workspace browser.
 * @param {import('@deepseek-ai/cordis').Context} ctx - Client context.
 * @param {ReturnType<import('@deepseek-ai/dsh-client-store').createSnapshotStore<{mode: string}>>} modeStore - Live Matrix preference.
 */
function registerRailHistory(ctx, modeStore) {
  modeStore = modeStore.railHistory ?? modeStore;
  const {
    Component, useEffect, useId, useLayoutEffect, useMemo, useRef, useState,
    useSyncExternalStore,
  } = require('react');
  const { createPortal } = require('react-dom');
  const { jsx, jsxs } = require('react/jsx-runtime');
  const getBetterWorkspace = () => activeBetterWorkspace(ctx.slots);
  const subscribeWorkspaceSlot = (listener) => ctx.slots.subscribe?.(WORKSPACE_SLOT, listener)
    ?? (() => {});

  class BetterWorkspaceBoundary extends Component {
    state = { unavailable: false };

    static getDerivedStateFromError() {
      return { unavailable: true };
    }

    render() {
      return this.state.unavailable ? this.props.fallback : this.props.children;
    }
  }

  return ctx.inject(['uiWorkspace'], (child) => {
    const RailHistory = ({ useMode, wide, ...props }) => {
      const mode = useMode((snapshot) => snapshot.mode);
      const [mountPoint, setMountPoint] = useState(undefined);
      useEffect(() => {
        if (wide || mode !== 'rail') {
          setMountPoint(undefined);
          return undefined;
        }
        const root = document.querySelector(
          'html[data-windows-titlebar][data-dsh-matrix][data-dsh-sidebar-collapse="rail"] '
          + '[class$="_frame"][data-sidebar-collapsed]:not([data-sidebar-drawer]) '
          + '> [class$="_sidebarCol"] > [data-slot="sidebar"] [class*="_root"]',
        );
        const target = root?.querySelector('[class*="_panelList"]')
          ?? root?.querySelector('[class*="_scrollArea"]');
        setMountPoint(target);
        return undefined;
      }, [wide, mode]);
      if (wide || mode !== 'rail' || !mountPoint) return null;
      return createPortal(jsx(HistoryFlyout, props), mountPoint);
    };

    const HistoryFlyout = ({ t, ...hostProps }) => {
      /** Grace period that lets the pointer travel rail <-> panel without closing. */
      const CLOSE_DELAY = 220;
      const panelId = useId();
      const trigger = useRef(null);
      const panel = useRef(null);
      const rail = useRef(null);
      const closeTimer = useRef(null);
      const latest = useRef(null);
      const interaction = useRef(null);
      /** 'hover' while a pointer opened the flyout; 'hover-click' once adopted. */
      const hoverOrigin = useRef(null);
      /** Whether the pointer currently rests in the rail / in the panel itself. */
      const occupied = useRef({ rail: false, panel: false });
      const [opened, setOpened] = useState(null);
      const portalEvents = useMemo(() => new WeakSet(), []);
      const open = opened !== null;
      // Handlers bound in the open-time effect read the live state from here.
      latest.current = opened;

      /** Drop a pending hover close so a reopened panel owns a fresh timer. */
      const cancelClose = () => {
        if (closeTimer.current === null) return;
        window.clearTimeout(closeTimer.current);
        closeTimer.current = null;
      };

      /** Remember that the pointer entered one of the two flyout regions. */
      const occupy = (region) => {
        occupied.current[region] = true;
        cancelClose();
      };

      /**
       * Close without arming a timer. Also releases the hover origin so a later
       * explicit open focuses the panel again.
       */
      const closeNow = () => {
        cancelClose();
        hoverOrigin.current = null;
        occupied.current = { rail: false, panel: false };
        setOpened(null);
      };

      /**
       * Open or close from an explicit activation (click/keyboard/touch).
       * The first real click on a hover-opened flyout adopts it instead of
       * closing it; it stays leave-closable and the next click dismisses it.
       * @param {'click' | 'touch'} nextReason - Reason to open with when closed.
       */
      const activate = (nextReason) => {
        cancelClose();
        setOpened((previous) => {
          if (previous !== null && hoverOrigin.current === 'hover') {
            // Keep the open object: the effect identity and the pending
            // navigation comparison must still match this panel.
            hoverOrigin.current = 'hover-click';
            return previous;
          }
          hoverOrigin.current = null;
          return previous === null ? { reason: nextReason } : null;
        });
      };

      /**
       * The rail, the trigger and the body-portal panel form one region: a
       * pointer hop between them, or into a Better Workspace React portal,
       * never closes the flyout. `null`/`window` relatedTargets count as leaving.
       * @param {EventTarget | null | undefined} node
       * @returns {boolean} whether the node belongs to the open flyout region.
       */
      const insideFlyout = (node) => {
        if (node === null || node === undefined || node === window) return false;
        return Boolean(trigger.current?.contains?.(node)
          || panel.current?.contains?.(node)
          || rail.current?.contains?.(node));
      };

      const insideRegion = (node) => insideFlyout(node) || interaction.current?.owns(node);

      /**
       * Arm the shared delayed close, unless the pointer stayed in the region or
       * still rests in the other half of it.
       * @param {'rail' | 'panel'} region - The half the pointer just left.
       * @param {EventTarget | null | undefined} relatedTarget - Where it went.
       */
      const leaveRegion = (region, relatedTarget) => {
        occupied.current[region] = false;
        if (latest.current === null || insideRegion(relatedTarget) || interaction.current?.held()) return;
        // Leaving the rail for the panel (or the reverse) keeps the flyout open,
        // because the pointer already rests in the other half.
        if (occupied.current.rail || occupied.current.panel) return;
        const owner = latest.current;
        cancelClose();
        closeTimer.current = window.setTimeout(() => {
          closeTimer.current = null;
          // A stale timer must never dismiss a panel opened after it was armed.
          setOpened((currentValue) => {
            if (currentValue !== owner || interaction.current?.held()) return currentValue;
            hoverOrigin.current = null;
            return null;
          });
        }, CLOSE_DELAY);
      };

      const positionPanel = () => {
        const button = trigger.current;
        const element = panel.current;
        if (!button || !element) return;
        const rect = button.getBoundingClientRect();
        const gap = 8;
        const maxHeight = Math.min(720, window.innerHeight - gap * 2);
        const minimumHeight = Math.min(240, maxHeight);
        const top = Math.min(rect.top, window.innerHeight - minimumHeight - gap);
        const height = Math.min(maxHeight, window.innerHeight - Math.max(gap, top) - gap);
        const width = Math.min(380, window.innerWidth - rect.right - gap * 2);
        element.style.setProperty('--mx-history-left', `${rect.right + gap}px`);
        element.style.setProperty('--mx-history-top', `${Math.max(gap, top)}px`);
        element.style.setProperty('--mx-history-width', `${Math.max(240, width)}px`);
        element.style.setProperty('--mx-history-height', `${height}px`);
      };

      // Position before the first paint so the panel never flashes at its
      // unstyled default spot when the open-time effect is too late.
      useLayoutEffect(() => {
        if (open) positionPanel();
      }, [open]);

      // Listeners and focus for one open. The rail control's mount effect stays
      // first so this one only exists while a panel is open.
      useEffect(() => {
        if (!open) return undefined;
        const element = panel.current;
        // A hover open leaves the caret where the user put it; explicit clicks
        // and keyboard opens still move focus into the panel.
        if (hoverOrigin.current !== 'hover' && element
          && !element.contains(document.activeElement)) {
          element.focus({ preventScroll: true });
        }
        // The trigger lives inside the rail, so native enter/leave bound to the
        // whole rail column also covers every other rail icon. The panel renders
        // through a body portal and Better Workspace nests React portals inside
        // it, which native panel listeners would miss; React handlers cover both.
        const ownerRail = trigger.current?.closest?.('[class$="_sidebarCol"]') ?? null;
        rail.current = ownerRail;
        occupied.current = { rail: false, panel: false };
        const onRailEnter = (event) => {
          if (event?.pointerType !== 'mouse') return;
          occupy('rail');
        };
        const onRailLeave = (event) => leaveRegion('rail', event?.relatedTarget);
        ownerRail?.addEventListener?.('pointerenter', onRailEnter);
        ownerRail?.addEventListener?.('pointerleave', onRailLeave);
        const activity = railInteraction({
          document, window, contains: insideFlyout, cancelClose,
          resume: (target) => {
            if (insideRegion(target)) return;
            occupied.current = { rail: false, panel: false };
            leaveRegion('panel', target);
          },
        });
        interaction.current = activity;
        const onPointerDown = (event) => {
          if (activity.held() || insideRegion(event.target) || portalEvents.has(event) || element?.contains(event.target)
            || trigger.current?.contains(event.target)) return;
          closeNow();
        };
        const onKeyDown = (event) => {
          if (event.key !== 'Escape' || event.defaultPrevented || portalEvents.has(event)
            || activity.cancelledDrag(event)) return;
          if (!element?.contains(event.target) && !trigger.current?.contains(event.target)) return;
          event.preventDefault();
          // Focus returns to the trigger only because this guard already
          // proved focus is inside the flyout; a hover open that left the
          // caret in another control returns above and keeps it there.
          trigger.current?.focus({ preventScroll: true });
          closeNow();
        };
        document.addEventListener('pointerdown', onPointerDown);
        document.addEventListener('keydown', onKeyDown);
        window.addEventListener('resize', positionPanel);
        window.addEventListener('scroll', positionPanel, true);
        return () => {
          activity.dispose();
          if (interaction.current === activity) interaction.current = null;
          cancelClose();
          if (rail.current === ownerRail) rail.current = null;
          occupied.current = { rail: false, panel: false };
          ownerRail?.removeEventListener?.('pointerenter', onRailEnter);
          ownerRail?.removeEventListener?.('pointerleave', onRailLeave);
          document.removeEventListener('pointerdown', onPointerDown);
          document.removeEventListener('keydown', onKeyDown);
          window.removeEventListener('resize', positionPanel);
          window.removeEventListener('scroll', positionPanel, true);
        };
      }, [open, portalEvents]);

      // React events from child portals bubble through the panel even though
      // the menu/dialog DOM is outside it. Do not light-dismiss those events.
      const noteNestedPortal = (event) => {
        if (!panel.current?.contains(event.target)) portalEvents.add(event.nativeEvent);
      };
      return jsxs('div', {
        'data-dsh-rail-history': '',
        children: [
          jsx('button', {
            type: 'button',
            ref: trigger,
            'data-dsh-rail-history-button': '',
            'aria-label': t('history.title'),
            'aria-haspopup': 'dialog',
            'aria-controls': open ? panelId : undefined,
            'aria-expanded': open,
            title: t('history.title'),
            onPointerEnter: (event) => {
              // Touch and pen only ever toggle through their own click.
              if (event?.pointerType !== 'mouse') return;
              occupy('rail');
              // Hover never replaces an open flyout; it only adds one.
              setOpened((currentValue) => {
                if (currentValue !== null) return currentValue;
                hoverOrigin.current = 'hover';
                return { reason: 'hover' };
              });
            },
            onPointerLeave: (event) => {
              // Covers a pointer that leaves right after a hover open, before
              // the rail column sees its own pointerleave.
              if (opened === null) return;
              leaveRegion('rail', event?.relatedTarget);
            },
            onClick: (event) => {
              activate(event?.pointerType === 'touch' ? 'touch' : 'click');
            },
            children: jsx('svg', {
              width: 18, height: 18, viewBox: '0 0 24 24', fill: 'none',
              stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round',
              strokeLinejoin: 'round', 'aria-hidden': true,
              children: jsx('path', {
                d: 'M3 18V6a1 1 0 0 1 1-1h5l2 2h9a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1Zm5-6h8m-8 3h8',
              }),
            }),
          }),
          open ? createPortal(jsx('section', {
            id: panelId,
            ref: panel,
            role: 'dialog',
            tabIndex: -1,
            'aria-label': t('history.title'),
            'data-dsh-rail-history-panel': '',
            onPointerDownCapture: noteNestedPortal,
            onKeyDownCapture: noteNestedPortal,
            onPointerEnter: () => occupy('panel'),
            onPointerLeave: (event) => leaveRegion('panel', event?.relatedTarget),
            children: jsx(HistoryBody, {
              t,
              hostProps,
              onMenuActive: (value) => interaction.current?.setMenuActive(value),
              // A hover open must not take the caret away from the host input.
              autoFocus: hoverOrigin.current !== 'hover',
              // A delayed navigation from a dismissed flyout must not close a new one.
              onNavigate: () => setOpened((current) => {
                if (current !== opened) return current;
                hoverOrigin.current = null;
                return null;
              }),
            }),
          }), document.body) : null,
        ],
      });
    };

    const HistoryBody = ({ t, hostProps, onNavigate, onMenuActive, autoFocus = true }) => {
      const entry = useSyncExternalStore(subscribeWorkspaceSlot, getBetterWorkspace);
      const BetterBrowser = useMemo(() => {
        const browser = entry && betterWorkspaceBrowser(ctx, entry);
        if (!browser) return null;
        let Menu;
        try { ({ Menu } = require('@deepseek-ai/dsh-client-ui-primitives')); }
        catch { return null; }
        if (typeof Menu !== 'function') return null;
        const { component, props: injected, directoryFlow } = browser;
        const useDirectoryFlow = typeof directoryFlow?.subscribe === 'function'
          && typeof directoryFlow.getSnapshot === 'function'
          ? (select) => select(useSyncExternalStore(directoryFlow.subscribe,
            directoryFlow.getSnapshot)) : undefined;

        // The footer's renderSlot is NOT authorized for the menu owner's child
        // holes. Read the same keyed root seats, like BW's own row decorators,
        // rather than borrowing that capability or re-declaring those holes.
        const MenuSeat = ({ name, owner, entryKey, host }) => {
          useSyncExternalStore(
            (listener) => ctx.slots.subscribe?.(name, listener) ?? (() => {}),
            () => ctx.slots.getVersion?.(name) ?? 0,
          );
          const seat = ctx.slots.entriesOfSlot?.(name)?.find((row) => row.key === entryKey);
          const face = useMemo(() => seat?.inject?.() ?? {}, [seat]);
          const bound = { ...face };
          delete bound.hooks;
          for (const [key, source] of Object.entries(face.hooks ?? {})) {
            bound['use' + key[0].toUpperCase() + key.slice(1)] = (select) =>
              select(useSyncExternalStore(source.subscribe, source.getSnapshot));
          }
          return seat ? jsx(seat.component, {
            ...host, ...bound, ...owner,
            ...(seat.locale ? { t: browser.translate(seat.locale) } : {}),
          }) : null;
        };
        const SharedMenu = ({ menu, host }) => {
          const occurrence = useSyncExternalStore(menu.subscribe, menu.getSnapshot);
          return occurrence?.prepared ? jsx(MenuOccurrence, { menu, host, occurrence }) : null;
        };
        const MenuOccurrence = ({ menu, host, occurrence }) => {
          const { target, point, resolution, bridge } = occurrence;
          const items = useSyncExternalStore(resolution.source.subscribe, resolution.source.getSnapshot);
          let catalogSource;
          try { catalogSource = injected.shippedBrowserFace?.()?.hooks?.shortcuts; }
          catch { /* Optional catalog; never consume its command/request channels. */ }
          const catalog = useSyncExternalStore(
            catalogSource?.subscribe ?? (() => () => {}),
            catalogSource?.getSnapshot ?? (() => EMPTY_CATALOG),
          );
          const icon = (value) => jsx(MenuSeat, { name: 'contextMenu.icon', owner: { icon: value }, entryKey: value.key, host });
          const entries = (rows) => railMenuEntries(rows, catalog, icon, target, bridge);
          return jsx(Menu, {
            open: true, anchor: null, portal: true, autoFocus: true, contextual: true,
            anchorPoint: point, returnFocus: () => occurrence.returnFocus,
            items: entries(items.filter((item) => !item.afterContent)),
            footer: entries(items.filter((item) => item.afterContent)),
            onClose: menu.close, onSelect: menu.select,
            submenuBackLabel: browser.translate('contextMenu')('back'),
            isExternalTrigger: (node) => Boolean((node?.closest ? node : node?.parentElement)?.closest?.('[data-context-menu-trigger]')),
            children: jsx(MenuSeat, { name: 'contextMenu.content', owner: { target, dismiss: menu.close }, entryKey: target.kind, host }),
          });
        };
        const RenderBrowser = ({ fallback, host, close }) => {
          const container = useRef(null);
          const [empty, setEmpty] = useState(false);
          const menu = useMemo(() => createRailMenu(injected.contextMenuFaceOf,
            () => document.activeElement, () => setEmpty(true), onMenuActive), []);
          useEffect(() => () => menu.dispose(), [menu]);
          useEffect(() => {
            const element = container.current;
            if (!element) return undefined;
            // Better Workspace wraps its seat in its own boundary that returns
            // null on failure; our outer error boundary cannot see that error.
            const check = () => {
              if (!element.querySelector(':scope > .bw-root')) { menu.close(); setEmpty(true); }
            };
            check();
            if (typeof MutationObserver !== 'function') return undefined;
            const observer = new MutationObserver(check);
            observer.observe(element, { childList: true });
            return () => observer.disconnect();
          }, [empty]);
          if (empty) return fallback;

          const navigate = (action) => (...args) => {
            const result = action(...args);
            if (typeof result?.then === 'function') {
              return Promise.resolve(result).then((value) => {
                close();
                return value;
              });
            }
            close();
            return result;
          };
          return jsxs('div', {
            ref: container,
            'data-dsh-rail-better-workspace': '',
            children: [jsx(component, {
              ...host,
              ...injected,
              t: browser.t,
              wide: true,
              expandSidebar: () => {},
              useDirectoryFlow,
              shippedBrowserFace: () => null,
              // Collect this instance's callbacks without ever overwriting the
              // original sidebar's singleton bridge or shortcut consumer.
              setMenuBridge: menu.setBridge,
              contextMenuFaceOf: menu.faceOf,
              open: navigate(injected.open),
              startSession: navigate(injected.startSession),
              openWorkspace: navigate(injected.openWorkspace),
            }), jsx(SharedMenu, { menu, host })],
          });
        };

        // Reset both boundaries when the elected slot entry changes.
        return function BetterBrowser({ fallback, ...props }) {
          return jsx(BetterWorkspaceBoundary, {
            fallback, children: jsx(RenderBrowser, { fallback, ...props }),
          });
        };
      }, [entry]);
      const { useSessions, useWorkspaces } = hostProps;
      // Hover opens must not steal the caret, so the list skips its autofocus.
      const fallback = jsx(HistoryList, {
        t, useSessions, useWorkspaces, onNavigate, autoFocus,
      });
      return BetterBrowser ? jsx(BetterBrowser, { fallback, host: hostProps, close: onNavigate })
        : fallback;
    };

    /**
     * @param {object} props
     * @param {boolean} [props.autoFocus] - False when a pointer hover opened the
     *   flyout: the caret stays in the host input instead of the search field.
     */
    const HistoryList = ({ t, useSessions, useWorkspaces, onNavigate, autoFocus = true }) => {
      const search = useRef(null);
      const [query, setQuery] = useState('');
      useEffect(() => {
        if (autoFocus) search.current?.focus({ preventScroll: true });
      }, []);
      const terms = searchText(query).trim().split(/\s+/).filter(Boolean);
      return jsxs('div', {
        children: [
          jsx('div', { 'data-dsh-rail-history-heading': '', children: t('history.title') }),
          jsxs('div', {
            role: 'search',
            'data-dsh-rail-search': '',
            children: [
              jsx('input', {
                type: 'text',
                role: 'searchbox',
                ref: search,
                value: query,
                'aria-label': t('history.search'),
                placeholder: t('history.searchPlaceholder'),
                onChange: (event) => setQuery(event.currentTarget.value),
              }),
              query ? jsx('button', {
                type: 'button',
                onClick: () => {
                  setQuery('');
                  search.current?.focus({ preventScroll: true });
                },
                children: t('history.clearSearch'),
              }) : null,
            ],
          }),
          jsx(HistoryResults, { t, useSessions, useWorkspaces, onNavigate, terms }),
        ],
      });
    };

    const HistoryResults = ({ t, useSessions, useWorkspaces, onNavigate, terms }) => {
      const sessions = useSessions((snapshot) => snapshot);
      const workspaces = useWorkspaces((snapshot) => snapshot);
      const [failed, setFailed] = useState(false);
      const [busy, setBusy] = useState(false);
      const ready = sessions.phase === 'ready' && workspaces.phase === 'ready'
        && workspaces.state !== 'loading';
      const hostGroups = useMemo(() => ready ? groupRailSessions(sessions, workspaces) : [],
        [ready, sessions, workspaces]);
      const groups = railResults(hostGroups, terms, t);
      const searching = terms.length > 0;

      const navigate = async (action) => {
        setFailed(false);
        setBusy(true);
        try {
          await action();
          onNavigate();
        } catch (error) {
          console.warn('[matrix] rail navigation failed:', error);
          setFailed(true);
        } finally {
          setBusy(false);
        }
      };

      return jsxs('div', {
        children: [
          failed ? jsx('p', { role: 'status', children: t('history.openFailed') }) : null,
          !ready ? jsx('p', { role: 'status', children: t('history.loading') }) : null,
          ready && groups.length === 0 ? jsx('p', {
            role: 'status', children: t(searching ? 'history.noResults' : 'history.empty'),
          }) : null,
          ...groups.map(({ id, label, path, rows }) => jsxs(searching ? 'section' : 'details', {
            ...(searching ? { 'data-dsh-rail-match-group': '' } : { open: true }),
            children: [
              jsx(searching ? 'h3' : 'summary', { title: path, children: label }),
              ...rows.map((row) => jsx('button', {
                type: 'button',
                disabled: busy,
                'data-dsh-rail-history-item': '',
                'aria-current': row.current ? 'true' : undefined,
                onClick: () => navigate(() => child.uiWorkspace.openSession(row.id)),
                children: row.display,
              }, row.id)),
              id !== null ? jsx('button', {
                type: 'button',
                disabled: busy,
                'data-dsh-rail-history-item': '',
                'data-dsh-rail-open-workspace': '',
                onClick: () => navigate(() => child.uiWorkspace.openWorkspace(id)),
                children: t('history.openWorkspace'),
              }) : null,
            ],
          }, id ?? 'ungrouped')),
        ],
      });
    };

    return child.slots.inject('sidebar.footer.action', () => child.slots.register({
      name: 'sidebar.footer.action',
      id: 'matrix-session-history',
      order: 100,
      locale: COLLAPSE_NAMESPACE,
      inject: () => ({ hooks: { mode: modeStore } }),
    }, RailHistory));
  });
}


module.exports = { registerRailHistory, groupRailSessions, activeBetterWorkspace, searchText, betterWorkspaceBrowser, railResults };
