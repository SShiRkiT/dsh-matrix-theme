/**
 * Matrix theme — browser half.
 *
 * A flat near-black canvas with a Codex-Matrix accent, a flush sidebar, a flat
 * session header and two frosted panes (sidebar and composer). The Windows
 * caption row is absorbed into the canvas so the window buttons sit directly on
 * the page. Typography stays with DSH's own font settings.
 *
 * Everything lives in one ctx.effect: the style sheet, the token layer, the
 * <html> marker and the dark pin are removed together when the plugin is
 * disabled or unloaded.
 */

/** Marker attribute gating every rule in the stylesheet. */
const ROOT_ATTRIBUTE = 'data-dsh-matrix';

/** Identity of the token override layer (visible in theme inspection). */
const OVERRIDE_SOURCE = 'dsh-matrix-theme';

/** The stylesheet, inlined by scripts/build.mjs. */
const CSS = __MATRIX_CSS__;

/** Scheme-invariant token value. */
const both = (value) => ({ light: value, dark: value });

/**
 * Flat Matrix palette. Neutral ink carries the text; the mint accent belongs to
 * icons and active controls, and the pale foreground ink is used for hairlines
 * and layout strokes. Fonts and font sizes are deliberately absent.
 */
const TOKENS = {
  // ---------- Ground ----------
  '--dsw-alias-bg-base': both('#040405'),
  '--dsw-alias-bg-layer-1': both('#080808'),
  '--dsw-alias-bg-layer-2': both('#0b0b0b'),
  '--dsw-alias-bg-layer-3': both('#0f0f0f'),
  '--dsw-alias-bg-overlay': both('#0d0d0d'),
  '--dsw-alias-bg-module-platform': both('#080808'),
  '--dsw-alias-bg-multi-select': both('#0b0b0b'),
  '--dsw-alias-bg-skeleton': both('rgba(255, 255, 255, 0.06)'),
  '--dsw-alias-bg-mask-1': both('rgba(0, 0, 0, 0.62)'),
  '--dsw-alias-bg-mask-2': both('rgba(0, 0, 0, 0.32)'),
  '--dsw-alias-bg-mask-3': both('rgba(0, 0, 0, 0.56)'),
  '--dsw-alias-bg-mask-drop': both('rgba(4, 4, 5, 0.76)'),
  '--dsw-alias-bg-mask-photo': both('rgba(0, 0, 0, 0.86)'),
  '--dsw-alias-bg-document-preview': both('#040405'),
  '--dsw-alias-bg-document-selection': both('rgba(198, 255, 213, 0.28)'),
  '--dsw-alias-label-document-preview': both('#a6a6a6'),

  // ---------- Hairlines: foreground ink as the layout stroke ----------
  '--dsw-alias-border-l1': both('rgba(217, 255, 226, 0.10)'),
  '--dsw-alias-border-l2': both('rgba(217, 255, 226, 0.16)'),
  '--dsw-alias-border-l2-darkmode-thin': both('rgba(217, 255, 226, 0.12)'),
  '--dsw-alias-border-l3': both('rgba(217, 255, 226, 0.24)'),
  '--dsw-alias-border-l4': both('rgba(217, 255, 226, 0.34)'),
  '--dsw-alias-border-inverted': both('rgba(217, 255, 226, 0.07)'),
  '--dsw-alias-border-inverted2': both('rgba(217, 255, 226, 0.10)'),

  // ---------- Ink: neutral text, mint reserved for icons ----------
  '--dsw-alias-label-primary': both('#ededed'),
  '--dsw-alias-label-secondary': both('#a6a6a6'),
  '--dsw-alias-label-tertiary': both('#7a7a7a'),
  '--dsw-alias-label-caption': both('#5c5c5c'),
  '--dsw-alias-label-dimmed': both('#3a3a3a'),
  '--dsw-alias-label-primary-bluish': both('#ededed'),
  '--dsw-alias-label-primary-dimmed': both('#d6d6d6'),
  '--dsw-alias-label-primary-inverted': both('#080808'),
  '--dsw-alias-label-primary-foreground': both('#080808'),
  '--dsw-alias-label-shimmer': both('rgba(237, 237, 237, 0.30)'),
  '--dsw-alias-label-deep-diving': both('#c6ffd5'),
  '--dsw-alias-label-deep-diving-shimmer': both('#d9ffe2'),
  '--dsw-alias-menu-icon': both('#c6ffd5'),
  '--dsw-alias-link': both('#c6ffd5'),

  // ---------- Brand ----------
  '--dsw-alias-brand-primary': both('#ededed'),
  '--dsw-alias-brand-text': both('#ededed'),
  '--dsw-alias-brand-primary-invert': both('#080808'),
  '--dsw-alias-brand-primary-new-colorprimary-new-color': both('#c6ffd5'),

  // ---------- Semantic states ----------
  '--dsw-alias-state-business-primary': both('#c6ffd5'),
  '--dsw-alias-state-business-tertiary': both('rgba(198, 255, 213, 0.10)'),
  '--dsw-alias-state-success-primary': both('#4ed17e'),
  '--dsw-alias-state-success-secondary': both('#7be39f'),
  '--dsw-alias-state-success-tertiary': both('rgba(78, 209, 126, 0.12)'),
  '--dsw-alias-state-warn-primary': both('#f7ad31'),
  '--dsw-alias-state-warn-secondary': both('#f7ad31'),
  '--dsw-alias-state-warn-label': both('#f7ad31'),
  '--dsw-alias-state-warn-tertiary': both('rgba(247, 173, 49, 0.12)'),
  '--dsw-alias-state-error-primary': both('#f25a5a'),
  '--dsw-alias-state-error-secondary': both('#f25a5a'),
  '--dsw-alias-state-idle-primary': both('#5a5a5a'),

  // ---------- Buttons ----------
  '--dsw-alias-button-primary-fill': both('#c6ffd5'),
  '--dsw-alias-button-primary-hover': both('#d9ffe2'),
  '--dsw-alias-button-primary-dimmed': both('rgba(198, 255, 213, 0.12)'),
  '--dsw-alias-button-info-fill': both('#c6ffd5'),
  '--dsw-alias-button-info-hover': both('#d9ffe2'),
  '--dsw-alias-button-elevated-fill': both('#0e0e0e'),
  '--dsw-alias-button-floating-fill': both('#0c0c0c'),
  '--dsw-alias-button-floating-hover': both('#141414'),
  '--dsw-alias-button-contrast-fill': both('#ededed'),
  '--dsw-alias-button-ghost-active-fill': both('rgba(217, 255, 226, 0.08)'),
  '--dsw-alias-button-ghost-active-hover': both('rgba(217, 255, 226, 0.12)'),
  '--dsw-alias-button-ghost-active-border': both('rgba(217, 255, 226, 0.28)'),
  '--dsw-alias-button-tool-bar-fill': both('rgba(217, 255, 226, 0.08)'),
  '--dsw-alias-button-tool-bar-hover': both('rgba(217, 255, 226, 0.14)'),
  '--dsw-alias-button-tool-bar-fill-invisible': both('rgba(4, 4, 5, 0.42)'),

  // ---------- Interaction fills ----------
  '--dsw-alias-interactive-bg-hover': both('rgba(217, 255, 226, 0.06)'),
  '--dsw-alias-interactive-bg-hover-accent': both('rgba(198, 255, 213, 0.12)'),
  '--dsw-alias-interactive-bg-active': both('rgba(217, 255, 226, 0.10)'),
  '--dsw-alias-interactive-bg-hover-danger': both('rgba(242, 90, 90, 0.14)'),
  '--dsw-alias-interactive-bg-hover-solid': both('rgba(217, 255, 226, 0.08)'),

  // ---------- Markdown / code ----------
  '--dsw-alias-markdown-code-block': both('#070707'),
  '--dsw-alias-markdown-code-block-banner': both('#0a0a0a'),
  '--dsw-alias-markdown-inline-code': both('#101010'),
  '--dsw-alias-markdown-citation': both('#0a0a0a'),
  '--dsw-alias-markdown-tag': both('#0c0c0c'),
  '--dsw-alias-markdown-placeholder': both('#080808'),
  '--dsw-alias-markdown-code-segment-selected': both('#111111'),
  '--dsw-alias-markdown-code-segment-unselected': both('#080808'),

  // ---------- Scrollbars ----------
  '--dsw-alias-scrollbar-bg-l1': both('rgba(217, 255, 226, 0.18)'),
  '--dsw-alias-scrollbar-bg-l2': both('rgba(217, 255, 226, 0.26)'),
  '--dsw-alias-scrollbar-hover-l1': both('rgba(217, 255, 226, 0.32)'),
  '--dsw-alias-scrollbar-hover-l2': both('rgba(217, 255, 226, 0.40)'),

  // ---------- Specific surfaces ----------
  // Solid black here on purpose: the Electron Windows caption bar samples this
  // token for its own fill, so the native strip stays flush with the canvas.
  '--dsw-specific-sidebar-fill': both('#040405'),
  '--dsw-specific-sidebar-nav-item-active': both('rgba(198, 255, 213, 0.08)'),
  '--dsw-specific-sidebar-nav-item-hover': both('rgba(217, 255, 226, 0.04)'),
  '--dsw-specific-sidebar-nav-item-active-accent': both('#c6ffd5'),
  '--dsw-specific-input-major': both('rgba(8, 8, 8, 0.62)'),
  '--dsw-specific-login-input': both('rgba(8, 8, 8, 0.62)'),
  '--dsw-specific-menu': both('#0a0a0a'),
  '--dsw-specific-selector': both('rgba(217, 255, 226, 0.06)'),
  '--dsw-specific-bubble': both('rgba(255, 255, 255, 0.045)'),
  '--dsw-specific-bubble-highlight': both('rgba(198, 255, 213, 0.08)'),
  '--dsw-specific-tip': both('rgba(255, 255, 255, 0.04)'),
  '--dsw-menu-surface-fill': both('#0a0a0a'),
  '--dsw-alias-menu-group-header-fill': both('#0d0d0d'),
  '--dsw-alias-toast-bg': both('#0d0d0d'),
  '--dsw-alias-toast-label': both('#ededed'),
  '--dsw-alias-tooltip-bg': both('#0c0c0c'),
  '--dsw-alias-tooltip-key-bg': both('rgba(217, 255, 226, 0.10)'),
  '--dsw-alias-switch-thumb': both('#c6ffd5'),
  '--dsw-alias-turn-trigger-bg': both('rgba(217, 255, 226, 0.05)'),
  '--dsw-alias-turn-trigger-bg-hover': both('rgba(217, 255, 226, 0.09)'),

  // ---------- Depth ----------
  '--dsw-shadow-lv1': both('0 1px 2px rgba(0, 0, 0, 0.60)'),
  '--dsw-shadow-lv1-blur': both('0 2px 8px rgba(0, 0, 0, 0.50)'),
  '--dsw-shadow-lv2': both('0 4px 12px rgba(0, 0, 0, 0.55)'),
  '--dsw-shadow-lv3': both('0 8px 24px rgba(0, 0, 0, 0.65)'),
  '--dsw-elevation-stroke-color': both('rgba(217, 255, 226, 0.14)'),
  '--dsw-menu-backdrop-filter': both('blur(18px) saturate(120%)'),

  // ---------- Static accents consumed by shared components ----------
  '--dsw-static-deepseek-400': both('#c6ffd5'),
  '--dsw-static-deepseek-450': both('#b4f2c6'),
  '--dsw-static-deepseek-500': both('#8fd3a5'),
  '--dsw-static-deepseek-600': both('#5e9e74'),
  '--dsw-static-deepseek-800': both('#173322'),
  '--dsw-static-deepseek-900': both('#0e2116'),
};

/**
 * Force the built-in dark palette. Matrix is a dark theme: a light preference
 * would leave the bright-specific component rules fighting this token layer,
 * so the preference is pinned while the plugin is applied.
 */
function pinDark(ctx) {
  let pinning = false;
  const pin = () => {
    if (pinning) return;
    try {
      const snapshot = ctx.theme.getTheme();
      if (snapshot.preference === 'dark' && snapshot.active.colorScheme === 'dark') return;
      pinning = true;
      ctx.theme.setTheme('dark');
    } catch {
      // A host without the modern theme service keeps its own palette; the
      // stylesheet still supplies the canvas and the glass.
    } finally {
      pinning = false;
    }
  };
  pin();
  return ctx.on('theme/change', pin);
}

/**
 * Move the sidebar brand into the account footer: the original logo row is
 * hidden, and a dock holding a visual copy of the brand sits on the sidebar
 * column, above the account row. The dock opens the existing account menu;
 * the three-dot button lives in the dock so signing in cannot cover it.
 * @returns disposer for the observer and dock.
 */
function mountBrandDock() {
  let dock;
  let scheduled;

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
    scheduled ??= requestAnimationFrame(() => {
      scheduled = undefined;
      ensure();
    });
  };

  schedule();
  const observer = new MutationObserver(schedule);
  observer.observe(document.documentElement, { childList: true, subtree: true });
  return () => {
    observer.disconnect();
    if (scheduled !== undefined) cancelAnimationFrame(scheduled);
    dock?.remove();
  };
}

/** Attribute on <html> carrying the chosen collapse behaviour. */
const COLLAPSE_ATTRIBUTE = 'data-dsh-sidebar-collapse';

/** localStorage key remembering the collapse behaviour. */
const COLLAPSE_STORAGE_KEY = 'dsh-matrix:sidebar-collapse';

/** localStorage key remembering the startup sidebar behaviour. */
const STARTUP_SIDEBAR_STORAGE_KEY = 'dsh-matrix:startup-sidebar';

/** Selectable startup behaviours. */
const STARTUP_SIDEBAR_BEHAVIORS = ['open', 'collapsed'];

/** Startup behaviour used until the user picks one. */
const DEFAULT_STARTUP_SIDEBAR_BEHAVIOR = 'open';

/** Locale namespace of the settings row. */
const COLLAPSE_NAMESPACE = 'settings.matrix';

/** Selectable behaviours: 'rail' keeps a slim icon rail, 'hidden' hides the sidebar. */
const COLLAPSE_MODES = ['rail', 'hidden'];

/** Behaviour used until the user picks one. */
const DEFAULT_COLLAPSE_MODE = 'rail';

/** Row labels. Keys follow the `settings.*` dictionaries of the stock rows. */
const COLLAPSE_DICTIONARY = {
  zh: {
    'collapse.title': '侧边栏收起方式',
    'collapse.description': '收起侧边栏时，是完全隐藏，还是保留一条图标导航栏（仅 Windows 桌面端生效）',
    'collapse.hidden': '导航栏隐藏',
    'collapse.rail': '导航栏缩略',
    'startup.title': '启动时侧边栏行为',
    'startup.description': '进入 DSH 时保持默认展开，或自动收起侧边栏',
    'startup.open': '保持打开',
    'startup.collapsed': '启动时收起',
    'history.title': '工作区与历史会话',
    'history.ungrouped': '未分组',
    'history.empty': '没有历史会话',
    'history.loading': '正在加载会话…',
    'history.search': '搜索工作区和会话',
    'history.searchPlaceholder': '搜索标题或工作区路径…',
    'history.clearSearch': '清除',
    'history.noResults': '没有匹配的工作区或会话',
    'history.untitled': '未命名会话',
    'history.openWorkspace': '打开工作区',
    'history.openFailed': '无法打开，请重试。',
  },
  en: {
    'collapse.title': 'Sidebar collapse',
    'collapse.description': 'When the sidebar collapses, hide it completely or keep a slim icon rail (Windows desktop only)',
    'collapse.hidden': 'Hide navigation',
    'collapse.rail': 'Icon rail',
    'startup.title': 'Startup sidebar behavior',
    'startup.description': 'Keep the sidebar open or collapse it when DSH starts',
    'startup.open': 'Keep open',
    'startup.collapsed': 'Collapse on startup',
    'history.title': 'Workspaces and session history',
    'history.ungrouped': 'Ungrouped',
    'history.empty': 'No past sessions',
    'history.loading': 'Loading sessions…',
    'history.search': 'Search workspaces and sessions',
    'history.searchPlaceholder': 'Search titles or workspace paths…',
    'history.clearSearch': 'Clear',
    'history.noResults': 'No matching workspaces or sessions',
    'history.untitled': 'Untitled session',
    'history.openWorkspace': 'Open workspace',
    'history.openFailed': 'Could not open. Try again.',
  },
};

/**
 * Read the stored collapse behaviour.
 * @returns a member of COLLAPSE_MODES; the default when nothing valid is stored.
 */
function readCollapseMode() {
  try {
    const stored = window.localStorage.getItem(COLLAPSE_STORAGE_KEY);
    return COLLAPSE_MODES.includes(stored) ? stored : DEFAULT_COLLAPSE_MODE;
  } catch {
    return DEFAULT_COLLAPSE_MODE;
  }
}

/**
 * Remember the collapse behaviour; storage failures are not fatal.
 * @param mode - a member of COLLAPSE_MODES.
 */
function writeCollapseMode(mode) {
  try {
    window.localStorage.setItem(COLLAPSE_STORAGE_KEY, mode);
  } catch {
    // Private mode or a full quota: the choice then lasts for this session only.
  }
}

/**
 * Read the startup sidebar preference.
 * @returns 'open' or 'collapsed'.
 */
function readStartupSidebarBehavior() {
  try {
    const stored = window.localStorage.getItem(STARTUP_SIDEBAR_STORAGE_KEY);
    return STARTUP_SIDEBAR_BEHAVIORS.includes(stored)
      ? stored : DEFAULT_STARTUP_SIDEBAR_BEHAVIOR;
  } catch {
    return DEFAULT_STARTUP_SIDEBAR_BEHAVIOR;
  }
}

/**
 * Persist the startup sidebar preference; storage failures are non-fatal.
 * @param behavior - 'open' or 'collapsed'.
 */
function writeStartupSidebarBehavior(behavior) {
  try {
    window.localStorage.setItem(STARTUP_SIDEBAR_STORAGE_KEY, behavior);
  } catch {
    // Private mode or a full quota: the choice then lasts for this session only.
  }
}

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
 * The 0.44.2 browser uses its private store rather than the renderer store.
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
    const { hooks, ...props } = face;
    const directoryFlow = hooks?.directoryFlow;
    const t = ctx.locale.bind(entry.locale);
    if (typeof t !== 'function') return null;
    return { component: entry.component, props, directoryFlow, t };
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
  const {
    Component, useEffect, useId, useMemo, useRef, useState, useSyncExternalStore,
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

  ctx.inject(['uiWorkspace'], (child) => {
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
      const panelId = useId();
      const trigger = useRef(null);
      const panel = useRef(null);
      const [opened, setOpened] = useState(null);
      const portalEvents = useMemo(() => new WeakSet(), []);
      const open = opened !== null;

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
      useEffect(() => {
        if (!open) return undefined;
        const element = panel.current;
        positionPanel();
        if (element && !element.contains(document.activeElement)) {
          element.focus({ preventScroll: true });
        }
        const onPointerDown = (event) => {
          if (portalEvents.has(event) || element?.contains(event.target)
            || trigger.current?.contains(event.target)) return;
          setOpened(null);
        };
        const onKeyDown = (event) => {
          if (event.key !== 'Escape' || event.defaultPrevented || portalEvents.has(event)) return;
          if (!element?.contains(event.target) && !trigger.current?.contains(event.target)) return;
          event.preventDefault();
          trigger.current?.focus({ preventScroll: true });
          setOpened(null);
        };
        document.addEventListener('pointerdown', onPointerDown);
        document.addEventListener('keydown', onKeyDown);
        window.addEventListener('resize', positionPanel);
        window.addEventListener('scroll', positionPanel, true);
        return () => {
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
            onClick: () => setOpened((previous) => previous === null ? {} : null),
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
            children: jsx(HistoryBody, {
              t, hostProps,
              // A delayed navigation from a dismissed flyout must not close a new one.
              onNavigate: () => setOpened((current) => current === opened ? null : current),
            }),
          }), document.body) : null,
        ],
      });
    };

    const HistoryBody = ({ t, hostProps, onNavigate }) => {
      const entry = useSyncExternalStore(subscribeWorkspaceSlot, getBetterWorkspace);
      const BetterBrowser = useMemo(() => {
        const browser = entry && betterWorkspaceBrowser(ctx, entry);
        if (!browser) return null;
        const { component, props: injected, directoryFlow } = browser;
        const useDirectoryFlow = typeof directoryFlow?.subscribe === 'function'
          && typeof directoryFlow.getSnapshot === 'function'
          ? (select) => select(useSyncExternalStore(directoryFlow.subscribe,
            directoryFlow.getSnapshot)) : undefined;

        const RenderBrowser = ({ fallback, host, close }) => {
          const container = useRef(null);
          const [empty, setEmpty] = useState(false);
          useEffect(() => {
            const element = container.current;
            if (!element) return undefined;
            // Better Workspace wraps its seat in its own boundary that returns
            // null on failure; our outer error boundary cannot see that error.
            const check = () => {
              if (!element.querySelector(':scope > .bw-root')) setEmpty(true);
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
          return jsx('div', {
            ref: container,
            'data-dsh-rail-better-workspace': '',
            children: jsx(component, {
              ...host,
              ...injected,
              t: browser.t,
              wide: true,
              expandSidebar: () => {},
              useDirectoryFlow,
              shippedBrowserFace: () => null,
              setMenuBridge: undefined,
              // Use Better Workspace's local context menu, not the shared
              // menu wired to the original sidebar instance's action bridge.
              contextMenuFaceOf: undefined,
              open: navigate(injected.open),
              startSession: navigate(injected.startSession),
              openWorkspace: navigate(injected.openWorkspace),
            }),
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
      const fallback = jsx(HistoryList, { t, useSessions, useWorkspaces, onNavigate });
      return BetterBrowser ? jsx(BetterBrowser, { fallback, host: hostProps, close: onNavigate })
        : fallback;
    };

    const HistoryList = ({ t, useSessions, useWorkspaces, onNavigate }) => {
      const search = useRef(null);
      const [query, setQuery] = useState('');
      useEffect(() => { search.current?.focus({ preventScroll: true }); }, []);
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

    child.slots.inject('sidebar.footer.action', () => child.slots.register({
      name: 'sidebar.footer.action',
      id: 'matrix-session-history',
      order: 100,
      locale: COLLAPSE_NAMESPACE,
      inject: () => ({ hooks: { mode: modeStore } }),
    }, RailHistory));
  });
}

/**
 * Register the "sidebar collapse" row in the General settings section and keep
 * the <html> attribute in step with the choice.
 * @param ctx - client cordis context (needs `slots` and `locale`).
 * @returns object with `sync()` that re-applies the attribute and `dispose()`
 *   that removes it.
 */
function mountCollapseSetting(ctx) {
  const root = document.documentElement;
  let mode = readCollapseMode();
  let active = false;

  const writeAttribute = () => {
    if (active) root.setAttribute(COLLAPSE_ATTRIBUTE, mode);
  };

  try {
    const { createSnapshotStore } = require('@deepseek-ai/dsh-client-store');
    const { jsx, jsxs } = require('react/jsx-runtime');
    const store = createSnapshotStore({ mode });

    const setMode = (next) => {
      if (!COLLAPSE_MODES.includes(next)) return;
      mode = next;
      writeCollapseMode(next);
      writeAttribute();
      store.set({ mode: next });
    };

    const CollapseRow = ({ t, useMode, setMode: choose }) => {
      const current = useMode((snapshot) => snapshot.mode);
      return jsxs('div', {
        'data-dsh-collapse-row': '',
        children: [
          jsx('div', { 'data-dsh-collapse-title': '', children: t('collapse.title') }),
          jsx('div', { 'data-dsh-collapse-description': '', children: t('collapse.description') }),
          jsx('div', {
            'data-dsh-collapse-options': '',
            children: COLLAPSE_MODES.map((id) => jsx('button', {
              type: 'button',
              'data-dsh-collapse-option': id,
              'aria-pressed': current === id,
              onClick: () => choose(id),
              children: t(`collapse.${id}`),
            }, id)),
          }),
        ],
      });
    };

    const startupStore = createSnapshotStore({ behavior: readStartupSidebarBehavior() });
    const setStartupBehavior = (next) => {
      if (!STARTUP_SIDEBAR_BEHAVIORS.includes(next)) return;
      writeStartupSidebarBehavior(next);
      startupStore.set({ behavior: next });
    };

    const StartupSidebarRow = ({ t, useBehavior, setBehavior: choose }) => {
      const current = useBehavior((snapshot) => snapshot.behavior);
      return jsxs('div', {
        'data-dsh-collapse-row': '',
        children: [
          jsx('div', { 'data-dsh-collapse-title': '', children: t('startup.title') }),
          jsx('div', { 'data-dsh-collapse-description': '', children: t('startup.description') }),
          jsx('div', {
            'data-dsh-collapse-options': '',
            children: STARTUP_SIDEBAR_BEHAVIORS.map((id) => jsx('button', {
              type: 'button',
              'data-dsh-collapse-option': id,
              'aria-pressed': current === id,
              onClick: () => choose(id),
              children: t(`startup.${id}`),
            }, id)),
          }),
        ],
      });
    };

    ctx.effect(
      () => ctx.locale.register(COLLAPSE_NAMESPACE, COLLAPSE_DICTIONARY),
      'dsh-matrix: settings row dictionaries',
    );
    ctx.slots.inject('settings.general.item', () => ctx.slots.register({
      name: 'settings.general.item',
      id: 'matrix-sidebar-collapse',
      order: 12,
      locale: COLLAPSE_NAMESPACE,
      inject: () => ({ hooks: { mode: store }, setMode }),
    }, CollapseRow));
    ctx.slots.inject('settings.general.item', () => ctx.slots.register({
      name: 'settings.general.item',
      id: 'matrix-sidebar-startup',
      order: 13,
      locale: COLLAPSE_NAMESPACE,
      inject: () => ({ hooks: { behavior: startupStore }, setBehavior: setStartupBehavior }),
    }, StartupSidebarRow));
    try {
      registerRailHistory(ctx, store);
    } catch (error) {
      console.warn('[matrix] rail history unavailable:', error);
    }
  } catch (error) {
    // The skin still follows the stored choice; only the in-app row is missing.
    console.warn('[matrix] sidebar collapse row unavailable:', error);
  }

  return {
    sync() {
      active = true;
      writeAttribute();
    },
    dispose() {
      active = false;
      root.removeAttribute(COLLAPSE_ATTRIBUTE);
    },
  };
}

/** Required client services. */
const inject = ['theme', 'slots', 'locale', 'layout'];

/**
 * Client plugin body.
 * @param ctx - client cordis context.
 */
function apply(ctx) {
  const collapse = mountCollapseSetting(ctx);
  const startupBehavior = readStartupSidebarBehavior();
  ctx.effect(() => {
    if (startupBehavior === 'collapsed') ctx.layout.toggleSidebar();
    const root = document.documentElement;
    root.setAttribute(ROOT_ATTRIBUTE, '');

    const style = document.createElement('style');
    style.dataset.plugin = 'dsh-matrix-theme';
    style.dataset.pluginCss = 'dsh-matrix-theme/matrix.css';
    style.textContent = CSS;
    document.head.append(style);

    let disposeTokens = () => {};
    try {
      disposeTokens = ctx.theme.overrideTokens(OVERRIDE_SOURCE, TOKENS);
    } catch (error) {
      // An older theme service may reject a layer; keep the stylesheet alive.
      console.warn('[matrix] token layer rejected:', error);
    }

    const offTheme = pinDark(ctx);
    const offDock = mountBrandDock();
    collapse.sync();

    return () => {
      collapse.dispose();
      offDock();
      offTheme();
      disposeTokens();
      style.remove();
      root.removeAttribute(ROOT_ATTRIBUTE);
    };
  }, 'dsh-matrix: theme layer');
}

// The bundle wrapper installed by scripts/build.mjs exposes `inject`, `apply`
// and the token table on module.exports.
