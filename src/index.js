const { TOKENS, both } = require('./tokens');
const CSS = require('./styles/matrix.css');
const FEATURES_CSS = require('./styles/features.css');
const { DEFAULTS, normalizeSettings, createMatrixStore } = require('./store');
const { NAMESPACE, DICTIONARY } = require('./locales');
const { mountBrandDock } = require('./modules/brand-dock');
const rail = require('./modules/rail-history');
const cursor = require('./modules/smooth-cursor');
const think = require('./modules/think-preview');
const tools = require('./modules/tool-disclosure');
const scrolling = require('./modules/smooth-scroll');
const recycling = require('./modules/turn-recycle');
const { registerConfigPanel } = require('./modules/config-panel');

const ROOT_ATTRIBUTE = 'data-dsh-matrix';
const COLLAPSE_ATTRIBUTE = 'data-dsh-sidebar-collapse';
const OVERRIDE_SOURCE = 'dsh-matrix-theme';
const inject = ['theme', 'slots', 'locale', 'layout'];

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


/** All feature resources share the same host effect lifetime. */
function apply(ctx) {
  ctx.effect(() => {
    const cleanups = [];
    const retain = (resource) => {
      if (typeof resource === 'function') cleanups.push(resource);
      else if (typeof resource?.dispose === 'function') cleanups.push(() => resource.dispose());
      return resource;
    };
    const safe = (name, mount) => {
      try { return retain(mount()); }
      catch (error) { console.warn('[matrix] ' + name + ' unavailable:', error); return undefined; }
    };
    const root = document.documentElement;
    const previousRoot = root.getAttribute(ROOT_ATTRIBUTE);
    const previousCollapse = root.getAttribute(COLLAPSE_ATTRIBUTE);
    root.setAttribute(ROOT_ATTRIBUTE, '');
    cleanups.push(() => {
      if (previousRoot === null) root.removeAttribute(ROOT_ATTRIBUTE);
      else root.setAttribute(ROOT_ATTRIBUTE, previousRoot);
      if (previousCollapse === null) root.removeAttribute(COLLAPSE_ATTRIBUTE);
      else root.setAttribute(COLLAPSE_ATTRIBUTE, previousCollapse);
    });
    const store = retain(createMatrixStore());
    const syncSidebar = () => root.setAttribute(COLLAPSE_ATTRIBUTE, store.getSnapshot().sidebarCollapse);
    syncSidebar();
    retain(store.subscribe(syncSidebar));
    const startupBehavior = store.getSnapshot().startupSidebar;
    // Avoid toggling an already-collapsed restored layout back open.
    if (startupBehavior === 'collapsed'
      && !document.querySelector('[class$="_frame"][data-sidebar-collapsed]')) {
      safe('startup sidebar', () => { ctx.layout.toggleSidebar(); });
    }
    for (const [name, text] of [['matrix.css', CSS], ['features.css', FEATURES_CSS]]) {
      const style = document.createElement('style');
      style.dataset.plugin = OVERRIDE_SOURCE;
      style.dataset.pluginCss = OVERRIDE_SOURCE + '/' + name;
      style.textContent = text;
      document.head.append(style);
      retain(() => style.remove());
    }
    safe('token layer', () => ctx.theme.overrideTokens(OVERRIDE_SOURCE, TOKENS));
    safe('dark palette pin', () => pinDark(ctx));
    safe('brand dock', () => mountBrandDock());
    safe('locale dictionaries', () => ctx.locale.register(NAMESPACE, DICTIONARY));
    safe('rail history', () => rail.registerRailHistory(ctx, store));
    safe('configuration panel', () => registerConfigPanel(ctx, store));
    safe('smooth caret', () => cursor.mountSmoothCursor(store));
    safe('tool disclosure', () => tools.mountToolDisclosure(store));
    safe('reasoning preview', () => think.mountThinkPreview(store));
    safe('conversation scrolling', () => scrolling.mountSmoothScroll(store));
    safe('older turn optimization', () => recycling.mountTurnRecycle(store));
    return () => {
      for (const dispose of cleanups.reverse()) {
        try { dispose(); } catch (error) { console.warn('[matrix] cleanup failed:', error); }
      }
    };
  }, 'dsh-matrix: theme layer and feature engines');
}

exports.inject = inject;
exports.apply = apply;
exports.MATRIX_TOKENS = TOKENS;
exports.INTERNALS = {
  DEFAULTS, normalizeSettings, createMatrixStore, both, pinDark, mountBrandDock,
  ...rail, ...cursor, ...tools, ...think, ...scrolling, ...recycling, registerConfigPanel,
};
