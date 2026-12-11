window.__ModuleLoader__.load({
  id: "dsh-matrix-theme",
  factory: function(hostRequire) {
    var modules = {
"./index.js": function(require, module, exports) {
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

},
"./locales.js": function(require, module, exports) {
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


Object.assign(COLLAPSE_DICTIONARY.zh, {
  title: 'Matrix 主题', description: '侧栏、输入光标、原生思考与工具展开收起、长会话性能；修改立即生效。',
  sidebarGroup: '侧栏与导航', cursorGroup: '平滑光标', disclosureGroup: '展开与收起',
  performanceGroup: '滚动与长会话',
  sidebarCollapse: '侧边栏收起方式', sidebarCollapseDesc: '保留图标轨道或完全隐藏导航（仅 Windows 桌面端）。',
  startupSidebar: '启动时侧边栏', startupSidebarDesc: '进入 DSH 时保持打开，或自动收起。',
  cursorEnabled: '启用平滑光标', cursorEnabledDesc: '使用轻量 DOM 光标替代原生插入光标，颜色跟随 Matrix 强调色。',
  cursorSmoothness: '跟随时间（毫秒）', cursorSmoothnessDesc: '15–120 毫秒；越小越灵敏，越大越柔和。',
  cursorBlink: '空闲闪烁', cursorBlinkDesc: '停下后以透明度闪烁；移动和输入法合成期间保持常亮。',
  cursorSize: '光标粗细', cursorSizeDesc: '细、中、粗分别为 1.5、2、2.5 像素。',
  thinkEnabled: '启用思考预览', thinkEnabledDesc: '管理原生思考内容的预览高度与展开收起。',
  thinkAutoExpand: '自动展开实时思考', thinkAutoExpandDesc: '仅展开正在运行的行，不干扰历史思考和手动选择。',
  thinkAlwaysExpanded: '思考始终展开', thinkAlwaysExpandedDesc: '启用思考预览时保持思考链展开，不限预览高度，也不自动收起；暂停自动展开、行数与收起设置。',
  toolAlwaysExpanded: '工具始终展开', toolAlwaysExpandedDesc: '保持原生工具披露内容展开；独立于思考预览开关。',
  thinkMaxLines: '预览最大行数', thinkMaxLinesDesc: '8–40 行；超出后在原生思考区域内滚动。',
  thinkCollapseDelayMs: '收起前停顿', thinkCollapseDelayMsDesc: '思考完成后等待多久再自动收起（默认 1500 ms）',
  thinkCollapseMs: '收起动画（毫秒）', thinkCollapseMsDesc: '0–400 毫秒；设为 0 则不播放高度动画。',
  smoothScrollEnabled: '顺滑跟随对话底部', smoothScrollEnabledDesc: '平滑接管底部跟随；主动向上阅读时暂停，不抢夺位置。',
  turnRecycleEnabled: '优化旧轮次', turnRecycleEnabledDesc: '隐藏远离视口的旧轮次渲染，保留真实高度；不移除会话内容。',
  turnRecycleKeepTurns: '保留最新轮次数', turnRecycleKeepTurnsDesc: '始终保留最近 1–50 个轮次。',
  turnRecycleMinutes: '阅读热度保留（分钟）', turnRecycleMinutesDesc: '0–120 分钟；近期访问的轮次暂不隐藏，0 表示不设时间保护。',
  rail: '图标轨道', hidden: '完全隐藏', open: '保持打开', collapsed: '启动时收起',
  small: '细', medium: '中', large: '粗',
  enabled: '已开启', disabled: '已关闭', resetDefaults: '恢复默认',
  unitMs: 'ms', unitLines: '行', unitTurns: '轮', unitMinutes: '分钟',
});
Object.assign(COLLAPSE_DICTIONARY.en, {
  title: 'Matrix theme', description: 'Sidebar, input caret, native reasoning and tool disclosures, and long-conversation performance. Changes apply immediately.',
  sidebarGroup: 'Sidebar and navigation', cursorGroup: 'Smooth caret', disclosureGroup: 'Expand and collapse',
  performanceGroup: 'Scrolling and long conversations',
  sidebarCollapse: 'Sidebar collapse', sidebarCollapseDesc: 'Keep an icon rail or fully hide navigation (Windows desktop only).',
  startupSidebar: 'Startup sidebar', startupSidebarDesc: 'Keep the sidebar open or collapse it when DSH starts.',
  cursorEnabled: 'Enable smooth caret', cursorEnabledDesc: 'Replace the native caret with a lightweight DOM caret using the Matrix accent.',
  cursorSmoothness: 'Follow time (ms)', cursorSmoothnessDesc: '15–120 ms. Lower is more responsive; higher is softer.',
  cursorBlink: 'Blink when idle', cursorBlinkDesc: 'Blink using opacity while idle; stay solid during movement and IME composition.',
  cursorSize: 'Caret width', cursorSizeDesc: 'Small, medium and large correspond to 1.5, 2 and 2.5 pixels.',
  thinkEnabled: 'Enable reasoning preview', thinkEnabledDesc: 'Manage preview height and disclosure for native reasoning content.',
  thinkAutoExpand: 'Expand live reasoning', thinkAutoExpandDesc: 'Only expand running rows; leave historical reasoning and manual choices untouched.',
  thinkAlwaysExpanded: 'Keep reasoning expanded', thinkAlwaysExpandedDesc: 'While reasoning preview is enabled, keep reasoning open without a height limit or automatic collapse; pause auto-expand, line and collapse settings.',
  toolAlwaysExpanded: 'Keep tools expanded', toolAlwaysExpandedDesc: 'Keep native tool disclosures open, independently of reasoning preview.',
  thinkMaxLines: 'Maximum preview lines', thinkMaxLinesDesc: '8–40 lines. Longer content scrolls inside the native reasoning area.',
  thinkCollapseDelayMs: 'Collapse delay', thinkCollapseDelayMsDesc: 'Wait time after reasoning completes before collapsing (default 1500 ms)',
  thinkCollapseMs: 'Collapse animation (ms)', thinkCollapseMsDesc: '0–400 ms. Set to zero to disable the height animation.',
  smoothScrollEnabled: 'Smooth conversation follow', smoothScrollEnabledDesc: 'Ease bottom-follow scrolling and pause when you scroll up to read.',
  turnRecycleEnabled: 'Optimize older turns', turnRecycleEnabledDesc: 'Skip rendering distant old turns while preserving their measured height and content.',
  turnRecycleKeepTurns: 'Keep latest turns', turnRecycleKeepTurnsDesc: 'Always retain the latest 1–50 turns.',
  turnRecycleMinutes: 'Reading warmth (minutes)', turnRecycleMinutesDesc: 'Protect recently viewed turns for 0–120 minutes; zero disables time protection.',
  rail: 'Icon rail', hidden: 'Fully hidden', open: 'Keep open', collapsed: 'Collapse on startup',
  small: 'Small', medium: 'Medium', large: 'Large',
  enabled: 'Enabled', disabled: 'Disabled', resetDefaults: 'Reset defaults',
  unitMs: 'ms', unitLines: 'lines', unitTurns: 'turns', unitMinutes: 'min',
});
module.exports = { NAMESPACE: 'settings.matrix', DICTIONARY: COLLAPSE_DICTIONARY };

},
"./modules/brand-dock.js": function(require, module, exports) {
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

},
"./modules/config-panel.js": function(require, module, exports) {
// SPDX-License-Identifier: MIT
// Clean-room feature controls; host dependencies are resolved only while rendering.

const { DEFAULTS } = require('../store');
const { DICTIONARY } = require('../locales');

const CONFIG_KEY = 'dsh-matrix-theme';
const CONFIG_LOCALE = 'settings.matrix';
const GROUPS = [
  { key: 'sidebarGroup', fields: [
    { key: 'sidebarCollapse', type: 'choice', options: ['rail', 'hidden'] },
    { key: 'startupSidebar', type: 'choice', options: ['open', 'collapsed'] },
  ] },
  { key: 'cursorGroup', fields: [
    { key: 'cursorEnabled', type: 'boolean' },
    { key: 'cursorSmoothness', type: 'number', min: 15, max: 120, unit: 'unitMs', requires: ['cursorEnabled'] },
    { key: 'cursorBlink', type: 'boolean', requires: ['cursorEnabled'] },
    { key: 'cursorSize', type: 'choice', options: ['small', 'medium', 'large'], requires: ['cursorEnabled'] },
  ] },
  { key: 'disclosureGroup', fields: [
    { key: 'thinkEnabled', type: 'boolean' },
    { key: 'thinkAutoExpand', type: 'boolean', requires: ['thinkEnabled'], disabledWhen: { thinkAlwaysExpanded: true } },
    { key: 'thinkAlwaysExpanded', type: 'boolean', requires: ['thinkEnabled'] },
    // Height and completion controls act only on the native reasoning disclosure.
    { key: 'thinkMaxLines', type: 'number', min: 8, max: 40, unit: 'unitLines', requires: ['thinkEnabled'], disabledWhen: { thinkAlwaysExpanded: true } },
    { key: 'thinkCollapseDelayMs', type: 'number', min: 0, max: 5000, step: 100, unit: 'unitMs', requires: ['thinkEnabled'], disabledWhen: { thinkAlwaysExpanded: true } },
    { key: 'thinkCollapseMs', type: 'number', min: 0, max: 400, unit: 'unitMs', requires: ['thinkEnabled'], disabledWhen: { thinkAlwaysExpanded: true } },
    { key: 'toolAlwaysExpanded', type: 'boolean' },
  ] },
  { key: 'performanceGroup', fields: [
    { key: 'smoothScrollEnabled', type: 'boolean' },
    { key: 'turnRecycleEnabled', type: 'boolean' },
    { key: 'turnRecycleKeepTurns', type: 'number', min: 1, max: 50, unit: 'unitTurns', requires: ['turnRecycleEnabled'] },
    { key: 'turnRecycleMinutes', type: 'number', min: 0, max: 120, unit: 'unitMinutes', requires: ['turnRecycleEnabled'] },
  ] },
];

function fallbackTranslation(key) {
  const document = globalThis.document;
  const language = String(document?.documentElement?.lang || document?.lang || 'en').trim().toLowerCase().split(/[-_]/)[0];
  const dictionary = DICTIONARY[language] || DICTIONARY.en;
  return dictionary[key] ?? DICTIONARY.en[key] ?? key;
}

/**
 * Register the Matrix bundle's full-page configuration, never a General row.
 * The caller owns settings persistence, validation and locale registration.
 * @param {object} ctx Context exposing the keyed slot registry.
 * @param {{ getSnapshot: Function, subscribe: Function, setSettings: Function }} store
 * @returns {*} The host slot injection's disposable handle.
 */
function registerConfigPanel(ctx, store) {
  let runtime;
  const subscribe = (listener) => store.subscribe(listener);
  const getSnapshot = () => store.getSnapshot();

  function getRuntime() {
    if (runtime) return runtime;
    const React = require('react');
    const { jsx, jsxs } = require('react/jsx-runtime');
    let Switch = null;
    try {
      ({ Switch } = require('@deepseek-ai/dsh-client-ui-primitives'));
    } catch {
      // Older hosts can still expose every setting through an accessible button.
    }
    runtime = { React, jsx, jsxs, Switch };
    return runtime;
  }

  function ConfigPage({ t: translate }) {
    const { React, jsx, jsxs, Switch } = getRuntime();
    const snapshot = React.useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
    const settings = snapshot?.settings || snapshot || {};
    const prefix = React.useId();
    // The keyed slot injects t; the locale service is only a registration API.
    const t = (key) => {
      const translated = typeof translate === 'function' ? translate(key) : undefined;
      return translated == null || translated === key ? fallbackTranslation(key) : translated;
    };

    const readValue = (field) => {
      const value = settings[field.key];
      if (field.type === 'boolean') return typeof value === 'boolean' ? value : DEFAULTS[field.key];
      if (field.type === 'choice') return field.options.includes(value) ? value : DEFAULTS[field.key];
      return Number.isFinite(value)
        ? Math.min(field.max, Math.max(field.min, Math.round(value))) : DEFAULTS[field.key];
    };

    const values = Object.fromEntries(GROUPS.flatMap((group) => group.fields.map((field) => [field.key, readValue(field)])));

    const renderControl = (field, value, id, descriptionId, disabled) => {
      const set = (next) => { if (!disabled) store.setSettings({ [field.key]: next }); };
      const accessible = { id, 'aria-labelledby': id + '-label', 'aria-describedby': descriptionId, 'aria-disabled': disabled };
      if (field.type === 'boolean') {
        const change = (next) => {
          const checked = typeof next === 'boolean' ? next : next?.target?.checked;
          if (typeof checked === 'boolean') set(checked);
        };
        return Switch ? jsx(Switch, {
          ...accessible,
          checked: value,
          disabled,
          onCheckedChange: change,
          onChange: change,
        }) : jsx('button', {
          ...accessible,
          className: 'mx-config-switch',
          type: 'button',
          role: 'switch',
          disabled,
          'aria-checked': value,
          onClick: () => set(!value),
          children: jsx('span', { className: 'mx-config-switch-thumb', 'aria-hidden': true }),
        });
      }
      if (field.type === 'choice') {
        return jsx('div', {
          ...accessible,
          className: 'mx-config-segments',
          role: 'radiogroup',
          children: field.options.map((option, index) => jsx('button', {
            className: 'mx-config-segment',
            type: 'button',
            role: 'radio',
            'aria-checked': value === option,
            disabled,
            tabIndex: !disabled && value === option ? 0 : -1,
            onClick: () => set(option),
            onKeyDown: (event) => {
              if (disabled) return;
              let next;
              if (event.key === 'ArrowRight' || event.key === 'ArrowDown') next = (index + 1) % field.options.length;
              else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') next = (index + field.options.length - 1) % field.options.length;
              else if (event.key === 'Home') next = 0;
              else if (event.key === 'End') next = field.options.length - 1;
              else return;
              event.preventDefault();
              set(field.options[next]);
              event.currentTarget.parentElement?.children[next]?.focus();
            },
            children: t(option),
          }, option)),
        });
      }
      return jsxs('div', {
        className: 'mx-config-range',
        children: [
          jsx('input', {
            ...accessible,
            type: 'range',
            disabled,
            'aria-valuetext': value + ' ' + t(field.unit),
            min: field.min,
            max: field.max,
            step: field.step ?? 1,
            value,
            onChange: (event) => {
              const next = Number(event.currentTarget.value);
              if (Number.isFinite(next)) set(Math.min(field.max, Math.max(field.min, Math.round(next))));
            },
          }),
          jsx('output', { htmlFor: id, className: 'mx-config-value', children: value + ' ' + t(field.unit) }),
        ],
      });
    };

    return jsxs('section', {
      className: 'mx-config',
      'data-mx-config-panel': '',
      'aria-labelledby': prefix + '-title',
      children: [
        jsxs('header', {
          className: 'mx-config-header',
          children: [
            jsxs('div', {
              className: 'mx-config-heading',
              children: [
                jsx('h2', { id: prefix + '-title', children: t('title') }),
                jsx('p', { children: t('description') }),
              ],
            }),
            jsx('button', {
              className: 'mx-config-reset mx-config-button--secondary',
              type: 'button',
              onClick: () => store.setSettings({ ...DEFAULTS }),
              children: t('resetDefaults'),
            }),
          ],
        }),
        ...GROUPS.map((group) => jsxs('fieldset', {
          className: 'mx-config-group',
          children: [
            jsx('legend', { children: t(group.key) }),
            ...group.fields.map((field) => {
              const id = prefix + '-' + field.key;
              const descriptionId = id + '-desc';
              const disabled = (field.requires?.some((key) => !values[key]) || false)
                || Object.entries(field.disabledWhen ?? {}).some(([key, value]) => values[key] === value);
              return jsxs('div', {
                className: 'mx-config-row' + (disabled ? ' mx-config-row--disabled' : ''),
                'data-mx-setting': field.key,
                'data-disabled': disabled ? 'true' : undefined,
                'aria-disabled': disabled,
                children: [
                  jsxs('div', {
                    className: 'mx-config-copy',
                    children: [
                      jsx(field.type === 'choice' ? 'span' : 'label', {
                        id: id + '-label', className: 'mx-config-label',
                        htmlFor: field.type === 'choice' ? undefined : id, children: t(field.key),
                      }),
                      jsx('p', { id: descriptionId, children: t(field.key + 'Desc') }),
                    ],
                  }),
                  jsx('div', {
                    className: 'mx-config-control',
                    children: renderControl(field, values[field.key], id, descriptionId, disabled),
                  }),
                ],
              }, field.key);
            }),
          ],
        }, group.key)),
      ],
    });
  }

  function MatrixConfigPanel(props) {
    if (props?.view !== 'page') return null;
    const { jsx } = getRuntime();
    return jsx(ConfigPage, props);
  }

  return ctx.slots.inject('plugins.bundle.config', () => ctx.slots.register({
    name: 'plugins.bundle.config',
    key: CONFIG_KEY,
    locale: CONFIG_LOCALE,
  }, MatrixConfigPanel));
}

module.exports = { registerConfigPanel };

},
"./modules/rail-history.js": function(require, module, exports) {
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

},
"./modules/rail-interaction.js": function(require, module, exports) {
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

},
"./modules/rail-menu.js": function(require, module, exports) {
/**
 * An independently owned occurrence of the host's shared menu registry. Never
 * publish to Better Workspace's singleton sidebar bridge: it has no owner token
 * or getter, and a second browser's cleanup would erase the sidebar's bridge.
 * Only BW's own contribution callbacks are rebound to this browser's live face;
 * all official and third-party actions remain owned by their registry provider.
 */
function createRailMenu(faceOf, focusedElement = () => null, unavailable = () => {}, onActive = () => {}) {
  let bridge = null;
  let current = null;
  const listeners = new Set();
  const notify = () => { for (const listener of listeners) listener(); };
  const close = () => {
    const previous = current;
    current = null;
    previous?.resolution.dispose();
    if (previous) onActive(false);
    notify();
  };
  const subscribe = (listener) => { listeners.add(listener); return () => listeners.delete(listener); };
  const facade = {
    active: { subscribe, getSnapshot: () => current?.target ?? null },
    open(target, point) {
      const face = faceOf();
      const returnFocus = focusedElement();
      if (typeof face?.resolve !== 'function' || !bridge) {
        close();
        unavailable();
        throw new Error('unsupported workspace menu contract');
      }
      const previousId = current?.target.value.sessionId ?? current?.target.value.workspaceId;
      const nextId = target.value.sessionId ?? target.value.workspaceId;
      if (current?.target.kind === target.kind && previousId === nextId
        && Math.hypot(current.point.x - point.x, current.point.y - point.y) <= 4) { close(); return; }
      face.close?.();
      close();
      let resolution;
      try {
        resolution = face.resolve(target);
        if (typeof resolution?.source?.subscribe !== 'function'
          || typeof resolution.source.getSnapshot !== 'function'
          || typeof resolution.select !== 'function' || typeof resolution.dispose !== 'function'
          || typeof resolution.ready?.then !== 'function') {
          throw new Error('unsupported menu resolution');
        }
      } catch (error) { resolution?.dispose?.(); unavailable(); throw error; }
      const occurrence = { target, point, resolution, bridge, returnFocus, prepared: false };
      current = occurrence;
      onActive(true);
      notify();
      Promise.resolve(resolution.ready).then(() => {
        if (current !== occurrence) return;
        current = { ...occurrence, prepared: true };
        notify();
      }, () => { if (current === occurrence) { close(); unavailable(); } });
    },
  };
  const find = (items, id) => {
    for (const item of items) {
      if (item.id === id) return item;
      const nested = item.children && find(item.children, id);
      if (nested) return nested;
    }
    return null;
  };
  const select = (id) => {
    const occurrence = current;
    if (!occurrence) return;
    const item = find(occurrence.resolution.source.getSnapshot(), id);
    if (!item || item.disabled || item.children) return;
    const { target, bridge: owner } = occurrence;
    const prefix = target.kind === 'session' ? 'bw-session-extras/' : 'bw-workspace-extras/';
    if (!id.startsWith(prefix)) {
      // select must run BEFORE disposal: the registry cancels disposed actions.
      current = null;
      onActive(false);
      notify();
      try { occurrence.resolution.select(id); }
      finally { occurrence.resolution.dispose(); }
      return;
    }
    const verb = id.slice(prefix.length);
    const value = target.value;
    const payload = target.kind === 'session'
      ? { id: value.sessionId, title: value.displayTitle }
      : { workspaceId: value.workspaceId, path: value.path, title: value.displayTitle, leaf: value.displayTitle };
    const handlers = {
      'bw-move-group': () => owner.moveGroup(target.kind, payload),
      'bw-move-out': () => owner.moveOut(payload),
      'bw-select': () => owner.toggleSelect(value.sessionId),
      'bw-customize': () => owner.customize(target.kind, payload),
      'bw-ws-preset': () => owner.workspacePreset(payload),
      'bw-archive-filter/bw-archive-follow': () => owner.setArchiveFilter(value.workspaceId, null),
      'bw-archive-filter/bw-archive-hide': () => owner.setArchiveFilter(value.workspaceId, 'default'),
      'bw-archive-filter/bw-archive-show': () => owner.setArchiveFilter(value.workspaceId, 'show'),
      'bw-archive-filter/bw-archive-only': () => owner.setArchiveFilter(value.workspaceId, 'only'),
    };
    const run = handlers[verb];
    if (!run) { close(); unavailable(); return; }
    close();
    try { Promise.resolve(run()).catch(() => faceOf()?.notify?.('Workspace action failed')); }
    catch { faceOf()?.notify?.('Workspace action failed'); }
  };
  return {
    subscribe, getSnapshot: () => current, close, select,
    faceOf: () => facade,
    setBridge: (value) => {
      bridge = value;
      if (value && typeof value.moveGroup !== 'function') { bridge = null; close(); unavailable(); }
    },
    dispose: () => { close(); bridge = null; listeners.clear(); },
  };
}

/** Same action-to-Menu projection as the host overlay, including submenus. */
function railMenuEntries(actions, catalog, renderIcon, target, bridge) {
  return actions.flatMap((action) => {
    let label = action.label;
    if (action.id === 'bw-session-extras/bw-select' && bridge.selectedIn) {
      label = bridge.label(bridge.selectedIn(target.value.sessionId) ? 'batch.deselect' : 'batch.select');
    }
    const shortcut = catalog.find((entry) => entry.id === action.commandId);
    const item = { id: action.id, label,
      ...(shortcut ? { shortcut } : {}),
      ...(action.disabled === undefined ? {} : { disabled: action.disabled }),
      ...(action.danger === undefined ? {} : { danger: action.danger }),
      ...(action.icon ? { icon: renderIcon(action.icon) } : {}),
      ...(action.children ? { submenu: railMenuEntries(action.children, catalog, renderIcon, target, bridge) } : {}),
    };
    return action.separatorBefore ? [{ type: 'separator', id: action.id + ':separator' }, item] : [item];
  });
}

module.exports = { createRailMenu, railMenuEntries };

},
"./modules/smooth-cursor.js": function(require, module, exports) {
// SPDX-License-Identifier: MIT
// Independent clean-room implementation. No third-party cursor code is used.

// Exactly the four native-caret hiding targets in features.css. A composer
// wrapper passes its inherited caret color to its textarea/editable descendants.
const EDITOR_SELECTORS = Object.freeze([
  'textarea[data-phase]',
  '[data-composer-input]',
  '[data-question-key] textarea',
  '[data-question-scroll] textarea',
]);
const EDITOR_SELECTOR = EDITOR_SELECTORS.join(',');
const MIRROR_SELECTOR = '[data-composer-mirror],[data-textarea-mirror],[data-caret-mirror],[data-phase-mirror],[data-mirror]';

// Mirror layout/typography, including explicit word-breaking and variable fonts.
// Wrap at clientWidth, not offsetWidth: a textarea scrollbar consumes line space.
const MIRROR_PROPERTIES = [
  'boxSizing', 'width', 'borderTopWidth', 'borderRightWidth',
  'borderBottomWidth', 'borderLeftWidth', 'paddingTop', 'paddingRight',
  'paddingBottom', 'paddingLeft', 'fontFamily', 'fontSize', 'fontWeight',
  'fontStyle', 'fontVariant', 'lineHeight', 'letterSpacing', 'wordSpacing',
  'textIndent', 'textTransform', 'textAlign', 'direction', 'tabSize',
  'wordBreak', 'fontStretch', 'fontKerning', 'fontFeatureSettings',
  'fontVariationSettings', 'textRendering', 'unicodeBidi',
];
const mounts = new WeakMap();
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const number = (value, fallback = 0) => Number.isFinite(parseFloat(value)) ? parseFloat(value) : fallback;

/** Normalize the store's public cursor settings without modifying its snapshot. */
function normalizeCursorSettings(snapshot = {}) {
  const source = snapshot?.settings ?? snapshot ?? {};
  const tau = Number(source.cursorSmoothness ?? 45);
  const size = source.cursorSize;
  return {
    cursorEnabled: source.cursorEnabled !== false,
    cursorSmoothness: Number.isFinite(tau) ? clamp(tau, 15, 120) : 45,
    cursorBlink: source.cursorBlink !== false,
    cursorSize: size === 'small' || size === 'large' ? size : 'medium',
    width: size === 'small' ? 1.5 : size === 'large' ? 2.5 : 2,
  };
}

/** Frame-rate-independent exponential smoothing; dt and tau are milliseconds. */
function smoothingAlpha(dt, tau = 45) {
  const delta = Number.isFinite(dt) ? clamp(dt, 0, 50) : 16;
  const duration = Number.isFinite(tau) ? clamp(tau, 15, 120) : 45;
  return 1 - Math.exp(-delta / duration);
}

function context(element, env = {}) {
  const document = env.document ?? element?.ownerDocument ?? env.window?.document ?? globalThis.document;
  const window = env.window ?? document?.defaultView ?? globalThis.window;
  return {
    document, window,
    style: env.getComputedStyle ?? (window?.getComputedStyle ? window.getComputedStyle.bind(window) : () => ({})),
  };
}

function usableRect(rect) {
  return rect && Number.isFinite(rect.left) && Number.isFinite(rect.top) && rect.height > 0;
}

function rangeRect(range) {
  try {
    const rects = range.getClientRects?.();
    for (const rect of Array.from(rects ?? [])) if (usableRect(rect)) return rect;
    const rect = range.getBoundingClientRect?.();
    return usableRect(rect) ? rect : null;
  } catch {
    return null;
  }
}

function lineHeight(style) {
  return number(style.lineHeight, number(style.fontSize, 16) * 1.2);
}

function caret(rect, x = rect.left, height = rect.height) {
  return { x, y: rect.top, height: Math.max(1, height) };
}

function textPoint(root, offset, document) {
  const walker = document.createTreeWalker(root, 4); // SHOW_TEXT, without a browser-global NodeFilter.
  let remaining = offset;
  let last = null;
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    last = node;
    if (remaining <= node.data.length) return [node, remaining];
    remaining -= node.data.length;
  }
  return last ? [last, last.data.length] : null;
}

function officialMirror(textarea, style, document, computed) {
  const parent = textarea.parentElement;
  if (!parent) return null;
  const value = textarea.value ?? '';
  const siblings = Array.from(parent.children).filter(node => node !== textarea);
  const candidates = siblings.filter(node => node.matches?.(MIRROR_SELECTOR));
  // Older official composers use an unlabelled, aria-hidden sibling mirror.
  candidates.push(...siblings.filter(node => !candidates.includes(node) && node.getAttribute?.('aria-hidden') === 'true'));
  for (const mirror of candidates) {
    const mirrorStyle = style(mirror);
    const typography = MIRROR_PROPERTIES.filter(property => !/^(boxSizing|width|border|padding)/.test(property));
    if (typography.some(property => (mirrorStyle[property] ?? '') !== (computed[property] ?? ''))) continue;
    const contentWidth = textarea.clientWidth - number(computed.paddingLeft) - number(computed.paddingRight);
    const mirrorWidth = mirror.clientWidth - number(mirrorStyle.paddingLeft) - number(mirrorStyle.paddingRight);
    if (Math.abs(contentWidth - mirrorWidth) > 1) continue;
    if (!mirror.matches?.(MIRROR_SELECTOR) && !/^(pre|pre-wrap|break-spaces)$/.test(mirrorStyle.whiteSpace ?? '')) continue;
    const text = mirror.textContent ?? '';
    if (!text.startsWith(value) || !/^[\n\r\u200b\ufeff]*$/.test(text.slice(value.length))) continue;
    const rect = mirror.getBoundingClientRect();
    if (!(rect.width > 0) || !(rect.height > 0)) continue;
    // A collapsed range at a terminal newline is inconsistent between engines;
    // the temporary mirror's trailing text sentinel handles that case instead.
    const offset = textarea.selectionDirection === 'backward' ? textarea.selectionStart : textarea.selectionEnd;
    if (offset > 0 && value[offset - 1] === '\n') continue;
    const point = textPoint(mirror, clamp(offset ?? 0, 0, value.length), document);
    if (!point) continue;
    const range = document.createRange();
    range.setStart(...point);
    range.collapse(true);
    const measured = rangeRect(range);
    if (measured) return { rect: measured, mirror, mirrorRect: rect, mirrorStyle };
  }
  return null;
}

/** Measure the active end of a textarea selection, in viewport CSS pixels. */
function measureTextareaCaret(textarea, env = {}) {
  const { document, style } = context(textarea, env);
  if (!document?.createRange || !textarea?.getBoundingClientRect) return null;
  const computed = style(textarea);
  const bounds = textarea.getBoundingClientRect();
  if (!(bounds.width > 0) || !(bounds.height > 0)) return null;
  const scaleX = textarea.offsetWidth > 0 ? bounds.width / textarea.offsetWidth : 1;
  const scaleY = textarea.offsetHeight > 0 ? bounds.height / textarea.offsetHeight : 1;
  const official = officialMirror(textarea, style, document, computed);
  if (official) {
    const { rect, mirror, mirrorRect, mirrorStyle } = official;
    const mirrorScaleX = mirror.offsetWidth > 0 ? mirrorRect.width / mirror.offsetWidth : 1;
    const mirrorScaleY = mirror.offsetHeight > 0 ? mirrorRect.height / mirror.offsetHeight : 1;
    const localX = (rect.left - mirrorRect.left) / mirrorScaleX
      - number(mirrorStyle.borderLeftWidth) - number(mirrorStyle.paddingLeft) + (mirror.scrollLeft || 0);
    const localY = (rect.top - mirrorRect.top) / mirrorScaleY
      - number(mirrorStyle.borderTopWidth) - number(mirrorStyle.paddingTop) + (mirror.scrollTop || 0);
    return {
      x: bounds.left + (number(computed.borderLeftWidth) + number(computed.paddingLeft) + localX - textarea.scrollLeft) * scaleX,
      y: bounds.top + (number(computed.borderTopWidth) + number(computed.paddingTop) + localY - textarea.scrollTop) * scaleY,
      height: Math.max(1, rect.height / mirrorScaleY * scaleY),
    };
  }

  const mirror = document.createElement('div');
  mirror.setAttribute('data-mx-cursor-measure', 'true');
  mirror.style.all = 'initial';
  for (const property of MIRROR_PROPERTIES) mirror.style[property] = computed[property];
  Object.assign(mirror.style, {
    display: 'block', position: 'fixed', left: '0', top: '0', margin: '0', visibility: 'hidden',
    pointerEvents: 'none', zIndex: '-2147483647', borderStyle: 'solid',
    borderColor: 'transparent', boxSizing: 'border-box', height: 'auto',
    minHeight: '0', minWidth: '0', maxWidth: 'none', maxHeight: 'none',
    overflow: 'hidden', whiteSpace: textarea.wrap === 'off' ? 'pre' : 'pre-wrap',
    overflowWrap: textarea.wrap === 'off' ? 'normal' : 'break-word',
  });
  const border = number(computed.borderLeftWidth) + number(computed.borderRightWidth);
  mirror.style.width = (textarea.clientWidth + border) + 'px';
  const value = textarea.value ?? '';
  const activeEnd = textarea.selectionDirection === 'backward' ? textarea.selectionStart : textarea.selectionEnd;
  const offset = clamp(activeEnd ?? 0, 0, value.length);
  mirror.appendChild(document.createTextNode(value.slice(0, offset)));
  const marker = document.createElement('span');
  // Retain the suffix so wrapping at the active selection end remains faithful.
  marker.textContent = value.slice(offset) || '\u200b';
  mirror.appendChild(marker);
  try {
    (document.body ?? document.documentElement).appendChild(mirror);
    const range = document.createRange();
    range.setStart(marker.firstChild, 0);
    range.collapse(true);
    const measured = rangeRect(range) ?? Array.from(marker.getClientRects?.() ?? []).find(usableRect);
    if (!measured) return null;
    const origin = mirror.getBoundingClientRect();
    return {
      x: bounds.left + (measured.left - origin.left - textarea.scrollLeft) * scaleX,
      y: bounds.top + (measured.top - origin.top - textarea.scrollTop) * scaleY,
      height: Math.max(1, measured.height * scaleY),
    };
  } finally {
    mirror.remove();
  }
}

function closestBlock(root, node, style) {
  let element = node?.nodeType === 1 ? node : node?.parentElement;
  while (element && element !== root) {
    if (/^(block|list-item|table-cell|flex|grid|flow-root)$/.test(style(element).display ?? '')) return element;
    element = element.parentElement;
  }
  return root;
}

function contentOrigin(element, style, end = false) {
  const rect = element.getBoundingClientRect();
  if (!(rect.width > 0) || !(rect.height > 0)) return null;
  const computed = style(element);
  const scaleX = element.offsetWidth > 0 ? rect.width / element.offsetWidth : 1;
  const scaleY = element.offsetHeight > 0 ? rect.height / element.offsetHeight : 1;
  const height = Math.max(1, lineHeight(computed) * scaleY);
  const left = rect.left + (number(computed.borderLeftWidth) + number(computed.paddingLeft)) * scaleX;
  const right = rect.right - (number(computed.borderRightWidth) + number(computed.paddingRight)) * scaleX;
  const align = computed.textAlign;
  const x = (align === 'center' ? (left + right) / 2
    : align === 'right' || ((align === 'start' || !align) && computed.direction === 'rtl') ? right : left)
    - (element.scrollLeft || 0) * scaleX;
  const top = rect.top + (number(computed.borderTopWidth) + number(computed.paddingTop)) * scaleY;
  const bottom = rect.bottom - (number(computed.borderBottomWidth) + number(computed.paddingBottom)) * scaleY;
  return { x, y: (end ? Math.max(top, bottom - height) : top) - (element.scrollTop || 0) * scaleY, height };
}

function glyphCaret(range, node, offset, editor, style) {
  if (node?.nodeType !== 3) return null;
  // A preceding newline has no useful glyph edge; try the following glyph.
  for (const previous of [true, false]) {
    const index = previous ? offset - 1 : offset;
    if (index < 0 || index >= node.data.length || /[\r\n]/.test(node.data[index])) continue;
    range.setStart(node, index);
    range.setEnd(node, index + 1);
    const glyph = rangeRect(range);
    if (glyph) {
      const rtl = style(node.parentElement ?? editor).direction === 'rtl';
      return caret(glyph, previous !== rtl ? glyph.right : glyph.left);
    }
  }
  return null;
}

function boundaryLeaf(node, start) {
  while (node?.childNodes?.length) node = node.childNodes[start ? 0 : node.childNodes.length - 1];
  return node;
}

function atBlockEnd(block, node, offset) {
  if (offset !== (node.nodeType === 3 ? node.data.length : node.childNodes.length)) return false;
  for (let child = node; child && child !== block; child = child.parentElement) {
    const siblings = child.parentElement?.childNodes;
    if (!siblings || siblings[siblings.length - 1] !== child) return false;
  }
  return true;
}

function placeholderBR(block) {
  let count = 0;
  const pending = [block];
  while (pending.length) {
    const node = pending.pop();
    if (node.nodeType === 3 && /[^\s\u200b\ufeff]/.test(node.data)) return false;
    if (node.tagName === 'BR') count += 1;
    pending.push(...(node.childNodes ?? []));
  }
  return count === 1;
}

/**
 * Five non-mutating Lexical fallbacks: collapsed focus range, adjacent glyph,
 * element/BR boundary, enclosing line block, then editor content origin.
 * Selection.focusNode/focusOffset preserves backward as well as forward ranges.
 */
function measureLexicalCaret(editor, env = {}) {
  const { document, window, style } = context(editor, env);
  const selection = env.getSelection?.() ?? window?.getSelection?.() ?? document?.getSelection?.();
  const node = selection?.focusNode;
  const offset = selection?.focusOffset ?? 0;
  if (!node || !editor?.contains(node) || !document?.createRange) return null;
  const range = document.createRange();
  try {
    // Layer 1: collapse at the focus, never at Range.end for a backward selection.
    range.setStart(node, offset);
    range.collapse(true);
    const measured = rangeRect(range);
    if (measured) return caret(measured);

    // Layer 2: a neighboring glyph supplies an edge when collapsed rects vanish.
    const glyph = glyphCaret(range, node, offset, editor, style);
    if (glyph) return glyph;

    // Layer 3: descend through inline wrappers, including nested BR placeholders.
    let neighbor = null;
    let start = false;
    if (node.nodeType === 1) {
      start = node.tagName === 'BR' ? offset === 0 : Boolean(node.childNodes[offset]);
      neighbor = node.tagName === 'BR' ? node : node.childNodes[offset] ?? node.childNodes[offset - 1];
      neighbor = boundaryLeaf(neighbor, start);
      if (neighbor?.nodeType === 1 && neighbor.tagName === 'BR') {
        range.selectNode(neighbor);
        const br = rangeRect(range) ?? neighbor.getBoundingClientRect();
        const block = closestBlock(editor, neighbor, style);
        const origin = contentOrigin(block, style);
        if (usableRect(br) && origin) {
          return { x: origin.x, y: br.top + (!start && !placeholderBR(block) ? origin.height : 0), height: origin.height };
        }
      } else if (neighbor?.nodeType === 3) {
        const edgeOffset = start ? 0 : neighbor.data.length;
        range.setStart(neighbor, edgeOffset);
        range.collapse(true);
        const edge = rangeRect(range);
        if (edge) return caret(edge);
        const adjacent = glyphCaret(range, neighbor, edgeOffset, editor, style);
        if (adjacent) return adjacent;
      }
    }

    // Layer 4: retain the adjacent paragraph even if the focus is the editor root.
    const block = closestBlock(editor, neighbor ?? node, style);
    if (block !== editor) {
      const end = neighbor ? !start : atBlockEnd(block, node, offset);
      const origin = contentOrigin(block, style, Boolean(block.textContent) && end);
      if (origin) return origin;
    }
    // Layer 5: an empty Lexical root, for which browsers may expose no Range rect.
    return contentOrigin(editor, style);
  } catch {
    return null;
  }
}

function clippingBounds(editor, style, window) {
  let top = 0;
  let bottom = window.innerHeight ?? editor.ownerDocument.documentElement.clientHeight;
  const viewport = window.visualViewport;
  if (viewport) {
    top = Math.max(top, viewport.offsetTop || 0);
    bottom = Math.min(bottom, (viewport.offsetTop || 0) + viewport.height);
  }
  for (let element = editor; element; element = element.parentElement) {
    const computed = style(element);
    if (element === editor && editor.tagName === 'TEXTAREA' || /^(auto|scroll|hidden|clip)$/.test(computed.overflowY ?? computed.overflow ?? '')) {
      const rect = element.getBoundingClientRect();
      const scale = element.offsetHeight > 0 ? rect.height / element.offsetHeight : 1;
      const innerTop = rect.top + (element.clientTop || number(computed.borderTopWidth)) * scale;
      top = Math.max(top, innerTop);
      bottom = Math.min(bottom, innerTop + element.clientHeight * scale);
    }
  }
  return { top, bottom };
}

/**
 * Mount one cursor per document. env can inject window, document,
 * getComputedStyle, getSelection, requestAnimationFrame, cancelAnimationFrame,
 * MutationObserver and ResizeObserver for browser/DOM tests. SSR is a no-op.
 */
function mountSmoothCursor(store, env = {}) {
  if (!store || typeof store.getSnapshot !== 'function' || typeof store.subscribe !== 'function') {
    throw new TypeError('mountSmoothCursor requires getSnapshot() and subscribe(callback)');
  }
  const { document, window, style } = context(null, env);
  if (!document?.createElement || !window) return { dispose() {} };
  const raf = env.requestAnimationFrame ?? env.raf ?? window.requestAnimationFrame?.bind(window);
  const caf = env.cancelAnimationFrame ?? env.caf ?? window.cancelAnimationFrame?.bind(window);
  const now = env.now ?? window.performance?.now?.bind(window.performance);
  if (!raf || !caf) return { dispose() {} };
  mounts.get(document)?.dispose();

  let settings = normalizeCursorSettings(store.getSnapshot());
  let disposed = false;
  let editor = null;
  let composing = false;
  let compositionData = '';
  let textareaCache = null;
  let frame = null;
  let dirty = false;
  let snap = true;
  let target = null;
  let position = null;
  let lastTime = null;
  let blinkMode = null;
  let focused = typeof document.hasFocus === 'function' ? document.hasFocus() : true;
  const listeners = [];
  const cursor = document.createElement('div');
  cursor.id = 'dsh-matrix-cursor';
  cursor.className = 'mx-cursor';
  cursor.setAttribute('data-mx-cursor', 'true');
  cursor.setAttribute('aria-hidden', 'true');
  Object.assign(cursor.style, {
    position: 'fixed', left: '0', top: '0', width: settings.width + 'px', height: '1px',
    margin: '0', padding: '0', border: '0', borderRadius: '0', pointerEvents: 'none',
    background: 'var(--mx-accent,#c6ffd5)', zIndex: '2147483647', visibility: 'hidden',
    transform: 'translate3d(0px, 0px, 0)', transformOrigin: '0 0',
  });
  // Matrix's scoped stylesheet owns blink keyframes and native-caret hiding.
  // Do not inject a second, globally named animation or unscoped caret rule.
  (document.body ?? document.documentElement).appendChild(cursor);
  const html = document.documentElement;
  const Resize = env.ResizeObserver ?? window.ResizeObserver;
  const Mutation = env.MutationObserver ?? window.MutationObserver;
  let resizeObserver = null;
  let mutationObserver = null;
  let unsubscribe;

  function ownNode(node) {
    return node === cursor || cursor.contains(node)
      || node?.nodeType === 1 && node.getAttribute('data-mx-cursor-measure') === 'true';
  }
  function ownMutation(record) {
    if (ownNode(record.target)) return true;
    const nodes = [...(record.addedNodes ?? []), ...(record.removedNodes ?? [])];
    return record.type === 'childList' && nodes.length > 0 && nodes.every(ownNode);
  }
  function onMutation(records) {
    if (disposed || !editor) return;
    if (!editor.isConnected || activeEditor() !== editor) { requestUpdate(true); return; }
    if (records.some(record => !ownMutation(record) && (editor.contains(record.target)
      || record.target.contains?.(editor) || record.target.matches?.(MIRROR_SELECTOR)))) requestUpdate();
  }

  function listen(object, event, callback, capture = false) {
    if (!object?.addEventListener) return;
    object.addEventListener(event, callback, capture);
    listeners.push(() => object.removeEventListener(event, callback, capture));
  }
  function cancel() {
    if (frame !== null) caf(frame);
    frame = null;
    lastTime = null;
  }
  function setStyle(property, value) {
    if (cursor.style[property] !== value) cursor.style[property] = value;
  }
  function state(moving = false) {
    // No repeated attribute writes: external animation observers must not see
    // an endless stream of identical cursor mutations while it is stationary.
    for (const [name, value] of [['data-moving', moving], ['data-composing', composing], ['data-blink', settings.cursorBlink]]) {
      const text = String(value);
      if (cursor.getAttribute(name) !== text) cursor.setAttribute(name, text);
    }
  }
  function hide() {
    state();
    setStyle('visibility', 'hidden');
    setStyle('animation', 'none');
    blinkMode = null;
    if (html.getAttribute('data-mx-cursor-active') !== null) html.removeAttribute('data-mx-cursor-active');
  }
  function pauseBlink() {
    if (blinkMode === 'blink') {
      setStyle('animation', 'none');
      blinkMode = 'steady';
    }
  }
  function activeEditor() {
    const active = document.activeElement;
    // Resolve only the actual editing host, never a focusable wrapper/button.
    if (!active || active.isConnected === false) return null;
    const editable = active.matches?.('[contenteditable="true"],[contenteditable="plaintext-only"]');
    if (active.tagName !== 'TEXTAREA' && !editable) return null;
    return active.matches?.(EDITOR_SELECTOR) || active.closest?.('[data-composer-input]') ? active : null;
  }
  function setEditor(next) {
    if (editor === next) return;
    editor = next;
    composing = false;
    compositionData = '';
    textareaCache = null;
    target = position = null;
    snap = true;
    cancel();
    hide();
    resizeObserver?.disconnect();
    if (editor) {
      for (let element = editor; element; element = element.parentElement) resizeObserver?.observe(element);
    }
  }
  function schedule() {
    if (!disposed && frame === null && settings.cursorEnabled && focused && editor && !document.hidden) {
      if (lastTime === null && position && !snap) {
        const time = now?.();
        if (Number.isFinite(time)) lastTime = time;
      }
      frame = raf(tick);
    }
  }
  function requestUpdate(instant = false, activity = false) {
    if (disposed) return;
    setEditor(activeEditor());
    if (!settings.cursorEnabled || !focused || !editor || document.hidden) { cancel(); hide(); return; }
    dirty = true;
    snap ||= instant;
    if (activity) pauseBlink();
    // Composition events are notifications, not a reason to freeze the caret.
    // rAF coalesces compositionupdate/input/selectionchange after the DOM commit.
    schedule();
  }
  function measureTextarea() {
    const value = editor.value ?? '';
    const bounds = editor.getBoundingClientRect();
    const computed = style(editor);
    // Read-only, small signature. Value equality also catches equal-length edits;
    // geometry and typography catch reflow/zoom/scroll without rebuilding a mirror
    // for repeated observer notifications whose actual layout is unchanged.
    const signature = JSON.stringify([
      editor.selectionStart, editor.selectionEnd, editor.selectionDirection, value.length,
      compositionData, editor.scrollTop, editor.scrollLeft, editor.clientWidth, editor.clientHeight,
      editor.offsetWidth, editor.offsetHeight, editor.wrap,
      bounds.left, bounds.top, bounds.width, bounds.height,
      ...MIRROR_PROPERTIES.map(property => computed[property] ?? ''),
    ]);
    if (textareaCache?.signature === signature && textareaCache.value === value) return textareaCache.point;
    const point = measureTextareaCaret(editor, env);
    textareaCache = point ? { signature, value, point } : null;
    return point;
  }
  function measure() {
    try {
      const point = editor.tagName === 'TEXTAREA' ? measureTextarea() : measureLexicalCaret(editor, env);
      if (!point || !Number.isFinite(point.x) || !Number.isFinite(point.y) || !(point.height > 0)) return null;
      return { ...point, clip: clippingBounds(editor, style, window) };
    } catch {
      return null;
    }
  }
  function draw(moving) {
    if (!settings.cursorEnabled || !focused || document.hidden || !position || !target) { hide(); return; }
    const visibleTop = Math.max(position.y, target.clip.top);
    const visibleBottom = Math.min(position.y + target.height, target.clip.bottom);
    const viewport = window.visualViewport;
    const viewportLeft = viewport?.offsetLeft || 0;
    const viewportRight = viewportLeft + (viewport?.width ?? window.innerWidth ?? html.clientWidth);
    if (visibleBottom <= visibleTop || position.x < viewportLeft || position.x + settings.width > viewportRight) { hide(); return; }
    state(moving);
    setStyle('width', settings.width + 'px');
    // Direct vertical clipping: retain the true animation position internally,
    // drawing only its visible segment. CSS alone owns the blinking opacity.
    setStyle('height', (visibleBottom - visibleTop) + 'px');
    setStyle('transform', 'translate3d(' + position.x.toFixed(3) + 'px, ' + visibleTop.toFixed(3) + 'px, 0)');
    setStyle('visibility', 'visible');
    if (html.getAttribute('data-mx-cursor-active') !== 'true') html.setAttribute('data-mx-cursor-active', 'true');
    const mode = settings.cursorBlink && !moving && !composing ? 'blink' : 'steady';
    if (mode !== blinkMode) {
      setStyle('animation', mode === 'blink' ? '' : 'none');
      blinkMode = mode;
      if (mode === 'blink') {
        // A key with no coordinate change can disable/re-enable CSS in one paint.
        // Reset only this opacity animation's clock, never force layout via width.
        // Quiet MO/Resize callbacks keep the same mode and do not restart blinking.
        try {
          for (const animation of cursor.getAnimations?.() ?? []) {
            if (animation.animationName === 'mx-cursor-blink') animation.currentTime = 0;
          }
        } catch { /* CSS starts from its bright keyframe on hosts without WAAPI. */ }
      }
    }
  }
  function tick(time) {
    frame = null;
    if (disposed) return;
    const next = activeEditor();
    if (next !== editor) { setEditor(next); dirty = true; }
    if (!settings.cursorEnabled || !focused || !editor?.isConnected || document.hidden) { cancel(); hide(); return; }
    if (dirty) {
      target = measure();
      dirty = false;
      if (!target) { position = null; lastTime = null; hide(); return; }
    }
    if (!target) return;
    if (snap || !position) {
      position = { x: target.x, y: target.y };
      snap = false;
    } else {
      const alpha = smoothingAlpha(lastTime === null ? 16 : time - lastTime, settings.cursorSmoothness);
      position.x += (target.x - position.x) * alpha;
      position.y += (target.y - position.y) * alpha;
    }
    const moving = Math.hypot(target.x - position.x, target.y - position.y) >= 0.1;
    if (!moving) position = { x: target.x, y: target.y };
    lastTime = moving ? time : null;
    draw(moving);
    if (moving) schedule();
  }
  function clearComposition() {
    composing = false;
    compositionData = '';
    state(cursor.getAttribute('data-moving') === 'true');
  }
  function compositionStart(event) {
    if (disposed || !settings.cursorEnabled || !focused || document.hidden) return;
    setEditor(activeEditor());
    if (!editor) return;
    composing = true;
    if (typeof event?.data === 'string') compositionData = event.data;
    state(cursor.getAttribute('data-moving') === 'true');
    requestUpdate(false, true);
  }
  function compositionEnd() {
    clearComposition();
    // Committed Han text can be narrower than its pre-edit pinyin. Glide back
    // from the current painted point instead of snapping across the input.
    requestUpdate(false, true);
  }
  function onFocusOut(event) {
    if (editor?.contains(event.relatedTarget)) return;
    setEditor(null);
  }
  function onSettings() {
    if (disposed) return;
    settings = normalizeCursorSettings(store.getSnapshot());
    cursor.style.width = settings.width + 'px';
    if (!settings.cursorEnabled) { clearComposition(); cancel(); hide(); snap = true; return; }
    requestUpdate();
  }

  listen(document, 'focusin', () => requestUpdate(true));
  listen(document, 'focusout', onFocusOut);
  for (const name of ['selectionchange', 'keyup', 'pointerup']) listen(document, name, () => requestUpdate());
  listen(document, 'keydown', event => {
    if (event.isComposing === false) clearComposition();
    requestUpdate(false, true);
  }, true);
  for (const name of ['pointerdown', 'click']) listen(document, name, event => {
    if (event.isComposing !== true) clearComposition();
    requestUpdate(false, true);
  }, true);
  listen(document, 'input', event => {
    // Chromium/Lexical can emit insertCompositionText *after* compositionend.
    // Explicit isComposing=false is authoritative; inputType never reopens IME.
    if (event.isComposing === true) compositionStart(event);
    else if (event.isComposing === false) clearComposition();
    requestUpdate(false, true);
  }, true);
  // Capture observes native IME notifications even if Lexical stops bubbling;
  // geometry is still read later, after the editor has committed its DOM update.
  listen(document, 'compositionstart', compositionStart, true);
  listen(document, 'compositionupdate', compositionStart, true);
  listen(document, 'compositionend', compositionEnd, true);
  listen(document, 'scroll', () => requestUpdate(), true);
  listen(window, 'scroll', () => requestUpdate(), true);
  listen(window, 'resize', () => requestUpdate());
  listen(window, 'blur', () => { focused = false; clearComposition(); cancel(); hide(); });
  listen(window, 'focus', () => { focused = true; requestUpdate(true); });
  listen(document, 'visibilitychange', () => {
    if (document.hidden) clearComposition();
    requestUpdate(true);
  });
  listen(window.visualViewport, 'resize', () => requestUpdate());
  listen(window.visualViewport, 'scroll', () => requestUpdate());
  listen(document.fonts, 'loadingdone', () => {
    // A loaded face can change glyph metrics without changing any computed CSS
    // string or textarea box size (fallback -> webfont). Invalidate explicitly.
    textareaCache = null;
    requestUpdate();
  });
  const handle = { dispose };
  try {
    resizeObserver = Resize ? new Resize(() => requestUpdate()) : null;
    mutationObserver = Mutation ? new Mutation(onMutation) : null;
    mutationObserver?.observe(document.documentElement, {
      childList: true, characterData: true, subtree: true, attributes: true,
      attributeFilter: ['class', 'style', 'hidden', 'dir', 'contenteditable', 'data-phase',
        'data-composer-input', 'data-question-key', 'data-question-scroll', 'data-lexical-editor'],
    });
    if (editor) for (let element = editor; element; element = element.parentElement) resizeObserver?.observe(element);
    unsubscribe = store.subscribe(onSettings);
    mounts.set(document, handle);
    requestUpdate(true);
  } catch (error) {
    dispose();
    throw error;
  }
  function dispose() {
    if (disposed) return;
    disposed = true;
    cancel();
    for (const remove of listeners.splice(0)) remove();
    resizeObserver?.disconnect();
    mutationObserver?.disconnect();
    try {
      if (typeof unsubscribe === 'function') unsubscribe();
      else unsubscribe?.unsubscribe?.();
    } finally {
      hide();
      cursor.remove();
      if (mounts.get(document)?.dispose === dispose) mounts.delete(document);
      editor = target = position = null;
      textareaCache = null;
      compositionData = '';
      composing = false;
    }
  }
  return handle;
}

module.exports = {
  EDITOR_SELECTORS, mountSmoothCursor, normalizeCursorSettings, smoothingAlpha,
  measureTextareaCaret, measureLexicalCaret,
};

},
"./modules/smooth-scroll.js": function(require, module, exports) {
// SPDX-License-Identifier: MIT
// Independently implemented using public DOM APIs; no third-party source.

/** Smooth host follow-scroll without taking wheel/touch scrolling away from readers. */
function mountSmoothScroll(store, env = {}) {
  const win = env.window ?? globalThis.window;
  const doc = env.document ?? win?.document ?? globalThis.document;
  const now = env.now ?? (() => win?.performance?.now?.() ?? Date.now());
  const later = env.setTimeout ?? win?.setTimeout?.bind(win) ?? globalThis.setTimeout;
  const clear = env.clearTimeout ?? win?.clearTimeout?.bind(win) ?? globalThis.clearTimeout;
  const raf = env.requestAnimationFrame ?? win?.requestAnimationFrame?.bind(win)
    ?? ((fn) => later(() => fn(now()), 16));
  const caf = env.cancelAnimationFrame ?? win?.cancelAnimationFrame?.bind(win) ?? clear;
  const Observer = env.MutationObserver ?? win?.MutationObserver ?? globalThis.MutationObserver;
  const Resize = env.ResizeObserver ?? win?.ResizeObserver ?? globalThis.ResizeObserver;
  const selector = '[data-conversation-scroll]';
  const roots = new Map();
  let enabled = false;
  let disposed = false;
  let observer;
  let scanFrame = null;

  function containsMarker(node, name) {
    if (!node || node.nodeType !== 1) return false;
    if (node.hasAttribute?.(name)) return true;
    return [...(node.children ?? [])].some(child => containsMarker(child, name));
  }
  function attach(element) {
    const ownTop = Object.getOwnPropertyDescriptor(element, 'scrollTop');
    let descriptor = ownTop;
    for (let proto = Object.getPrototypeOf(element); !descriptor && proto; proto = Object.getPrototypeOf(proto)) {
      descriptor = Object.getOwnPropertyDescriptor(proto, 'scrollTop');
    }
    if (!descriptor || ownTop?.configurable === false) return null;
    let value = descriptor.value;
    const read = descriptor.get ? () => descriptor.get.call(element) : () => value;
    const write = descriptor.set ? next => descriptor.set.call(element, next)
      : descriptor.writable ? next => { value = next; } : null;
    if (!write) return null;
    const originalMethods = new Map();
    const anchor = element.style.getPropertyValue('overflow-anchor');
    const anchorPriority = element.style.getPropertyPriority('overflow-anchor');
    const behavior = element.style.getPropertyValue('scroll-behavior');
    const behaviorPriority = element.style.getPropertyPriority('scroll-behavior');
    const listeners = [];
    let live = true, frame = null, releaseTimer = null;
    let held = false, intentUntil = -Infinity, touchY = null;
    let flow = null, spacer = null, resize, contentObserver;
    let lastFlowHeight = null;
    let bindingsDirty = true, growthPending = false, moving = false, exponential = false;
    let target = 0, lastTime = now();
    let lastTop = read();
    let lastMax = Math.max(0, element.scrollHeight - element.clientHeight);
    let following = lastMax - lastTop <= 25;

    function measure() {
      // One read phase. No geometry getter is called after writeNative in a tick.
      const scrollHeight = element.scrollHeight;
      const clientHeight = element.clientHeight;
      const current = read();
      return { max: Math.max(0, scrollHeight - clientHeight), current };
    }
    function compensation() {
      return !!flow?.hasAttribute?.('data-chat-motion')
        || (parseFloat(spacer?.style?.getPropertyValue('height') ?? spacer?.style?.height ?? '') || 0) > 0;
    }
    function cancelMotion() {
      if (frame !== null) caf(frame);
      frame = null;
      moving = growthPending = false;
    }
    function writeNative(next, max) {
      // next is already clamped using the read-phase snapshot. Remember the
      // calculated landing, not a forced-layout verification after the setter.
      lastTop = next;
      lastMax = max;
      write(next);
    }
    function queueFrame() {
      if (live && frame === null) { lastTime = now(); frame = raf(tick); }
    }
    function syncBindings() {
      bindingsDirty = false;
      let nextFlow = null, nextSpacer = null;
      const stack = [...(element.children ?? [])].reverse();
      while (stack.length) {
        const node = stack.pop();
        if (!node || node.nodeType !== 1 || node.hasAttribute?.('data-conversation-scroll')) continue;
        if (!nextFlow && node.hasAttribute?.('data-chat-flow')) nextFlow = node;
        if (!nextSpacer && node.hasAttribute?.('data-chat-turn-spacer')) nextSpacer = node;
        if (nextFlow && nextSpacer) break;
        const children = node.children ?? [];
        for (let index = children.length - 1; index >= 0; index--) stack.push(children[index]);
      }
      if (flow !== nextFlow) {
        if (flow) resize?.unobserve?.(flow);
        flow = nextFlow;
        lastFlowHeight = null;
        if (flow) resize?.observe(flow);
      }
      spacer = nextSpacer;
    }
    function tick() {
      frame = null;
      if (!live) return;
      if (bindingsDirty) syncBindings();
      if (held) { growthPending = false; return; }
      if (!moving && !(growthPending && following)) { growthPending = false; return; }
      const time = now();
      const dt = Math.max(1, Math.min(48, time - lastTime));
      lastTime = time;
      const metrics = measure();
      if (compensation()) { moving = growthPending = false; return; }
      if (growthPending && following) {
        target = metrics.max;
        exponential = moving ? exponential || target - metrics.current >= 800 : target - metrics.current >= 800;
        moving = target > metrics.current + 0.5;
      }
      growthPending = false;
      const destination = Math.min(metrics.max, Math.max(0, target));
      const distance = destination - metrics.current;
      // Growth smoothing is monotonic downward. Shrink/anchor compensation is
      // native work, never an asynchronous upward animation or a bounce to max.
      if (distance < -0.5) { moving = false; lastTop = metrics.current; lastMax = metrics.max; return; }
      if (distance <= 0.5) {
        moving = false;
        if (distance >= 0) writeNative(destination, metrics.max);
        else { lastTop = metrics.current; lastMax = metrics.max; }
        return;
      }
      const step = exponential ? distance * (1 - Math.exp(-dt / 130))
        : Math.min(distance * (1 - Math.exp(-dt / 70)), 1.2 * dt);
      const next = Math.min(destination, metrics.current + step);
      writeNative(next, metrics.max);
      frame = raf(tick);
    }
    function onResize(entries) {
      if (!live) return;
      if (!entries?.length) { onGrowth(); return; }
      let growth = false;
      for (const entry of entries) {
        if (entry.target === flow) {
          const height = entry.contentRect?.height;
          if (typeof height === 'number' && Number.isFinite(height) && height > 0) {
            const previous = lastFlowHeight;
            lastFlowHeight = height;
            // Collapse animation may report every frame. Cache its delivered
            // height only: no growth work, scroll metrics or new RAF for shrink.
            if (previous != null && height <= previous) continue;
          } else lastFlowHeight = null;
        }
        growth = true;
      }
      if (growth) onGrowth();
    }
    function onGrowth() {
      if (!live || held || !following) return;
      if (compensation()) { cancelMotion(); return; }
      growthPending = true;
      queueFrame();
    }
    function settle(metrics = measure()) {
      if (!live || now() < intentUntil || metrics.max - metrics.current > 45) return;
      held = false;
      following = true;
      if (compensation()) return;
      target = metrics.max;
      exponential = false;
      moving = target > metrics.current + 0.5;
      if (moving) queueFrame();
    }
    function readerIntent() {
      if (!live) return;
      held = true; following = false; intentUntil = now() + 700;
      cancelMotion();
      if (releaseTimer !== null) clear(releaseTimer);
      releaseTimer = later(() => { releaseTimer = null; if (live) settle(); }, 700);
    }
    function request(next, instant = false, relative = false) {
      if (!live) return;
      // Host fold code may create the spacer and write scrollTop in one stack,
      // before the MO checkpoint. Flush only our local queued records so the
      // synchronous compensation contract also holds for a newly mounted flow.
      const pending = contentObserver?.takeRecords?.() ?? [];
      if (pending.length) onContent(pending);
      if (bindingsDirty) syncBindings();
      const metrics = measure();
      const numeric = Number(next);
      const destination = Math.max(0, Math.min(metrics.max, (relative ? metrics.current : 0) + (Number.isFinite(numeric) ? numeric : 0)));
      const upward = destination < metrics.current - 0.5;
      const sync = upward || instant || compensation() || Math.abs(destination - metrics.current) <= 0.5;
      // Official jump/fold code writes and immediately reads scrollTop to size
      // its turn spacer. These paths must land synchronously, even while held.
      if (sync) {
        cancelMotion();
        following = !held && metrics.max - destination <= 25;
        writeNative(destination, metrics.max);
        return;
      }
      if (held && now() >= intentUntil && metrics.max - metrics.current <= 45) held = false;
      if (held) return;
      const tail = destination > metrics.current && metrics.max - destination <= 45;
      if (!tail) {
        cancelMotion(); following = false;
        writeNative(destination, metrics.max);
        return;
      }
      following = true;
      growthPending = false;
      target = destination;
      exponential = moving ? exponential || destination - metrics.current >= 800 : destination - metrics.current >= 800;
      moving = true;
      queueFrame();
    }
    function scrollMethod(relative, args) {
      if (!live) return;
      const options = args[0] !== null && typeof args[0] === 'object' ? args[0] : null;
      const left = options ? options.left : args[0];
      const top = options ? options.top : args[1];
      if (left !== undefined) {
        const number = Number(left);
        element.scrollLeft = (relative ? element.scrollLeft : 0) + (Number.isFinite(number) ? number : 0);
      }
      if (top !== undefined) request(top, options?.behavior === 'instant', relative);
    }
    function onScroll(event) {
      if (!live || (event?.target && event.target !== element)) return;
      const metrics = measure();
      const clamped = metrics.max < lastMax - 0.5 && lastTop > metrics.max - 0.5;
      const upward = metrics.current < lastTop - 0.5 && !clamped;
      const downward = metrics.current > lastTop + 0.5;
      lastTop = metrics.current; lastMax = metrics.max;
      if (upward) readerIntent();
      else if (metrics.max - metrics.current <= 45 && (downward || (held && now() >= intentUntil))) {
        held = false; intentUntil = -Infinity; settle(metrics);
      }
    }
    function onKey(event) {
      const active = doc.activeElement;
      if (!element.contains(event.target) && !element.contains(active) && event.target !== doc.body && event.target !== doc.documentElement) return;
      const input = event.target?.closest?.('input, textarea, select, [contenteditable]:not([contenteditable="false"])');
      if (input || event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
      if (['ArrowUp', 'PageUp', 'Home'].includes(event.key) || ((event.key === ' ' || event.key === 'Spacebar') && event.shiftKey)) readerIntent();
    }
    function listen(node, type, fn, options) {
      node?.addEventListener?.(type, fn, options);
      listeners.push(() => node?.removeEventListener?.(type, fn, options));
    }
    function onContent(changes) {
      if (!live) return;
      let real = false, rebind = !!flow && !element.contains(flow) || !!spacer && !element.contains(spacer);
      for (const change of changes) {
        const nodes = [...(change.addedNodes ?? []), ...(change.removedNodes ?? [])];
        real = true;
        if (change.type === 'attributes' && ['data-chat-flow', 'data-chat-turn-spacer'].includes(change.attributeName)) rebind = true;
        if (nodes.some(node => node === flow || node === spacer || node?.contains?.(flow) || node?.contains?.(spacer))) rebind = true;
        const search = !flow || change.target === element || change.target === flow || !flow.contains(change.target);
        if (search && nodes.some(node => containsMarker(node, 'data-chat-flow') || containsMarker(node, 'data-chat-turn-spacer'))) rebind = true;
      }
      if (rebind) { bindingsDirty = true; queueFrame(); }
      // RO owns established-flow growth. The no-RO/legacy fallback coalesces
      // source changes into the RAF read phase; this callback never reads layout.
      if (real && (!Resize || !flow) && following && !held) { growthPending = true; queueFrame(); }
    }
    function restore() {
      live = false; following = false;
      resize?.disconnect(); contentObserver?.disconnect(); flow = spacer = null;
      cancelMotion();
      if (releaseTimer !== null) clear(releaseTimer);
      releaseTimer = null;
      for (const remove of listeners) remove();
      for (const [name, original] of originalMethods) {
        if (original) Object.defineProperty(element, name, original); else delete element[name];
      }
      if (ownTop) Object.defineProperty(element, 'scrollTop', ownTop); else delete element.scrollTop;
      if (anchor) element.style.setProperty('overflow-anchor', anchor, anchorPriority); else element.style.removeProperty('overflow-anchor');
      if (behavior) element.style.setProperty('scroll-behavior', behavior, behaviorPriority); else element.style.removeProperty('scroll-behavior');
    }
    try {
      Object.defineProperty(element, 'scrollTop', { configurable: true, enumerable: descriptor.enumerable ?? true, get: read, set: next => request(next) });
      for (const [name, relative] of [['scrollTo', false], ['scrollBy', true]]) {
        originalMethods.set(name, Object.getOwnPropertyDescriptor(element, name));
        Object.defineProperty(element, name, { configurable: true, writable: true, enumerable: originalMethods.get(name)?.enumerable ?? false,
          value: function (...args) { scrollMethod(relative, args); } });
      }
      element.style.setProperty('overflow-anchor', 'none');
      element.style.setProperty('scroll-behavior', 'auto', 'important');
      listen(element, 'scroll', onScroll, { passive: true });
      listen(element, 'wheel', event => { if (event.deltaY) readerIntent(); }, { passive: true });
      listen(element, 'touchstart', event => { touchY = event.touches?.[0]?.clientY ?? null; if (touchY !== null) readerIntent(); }, { passive: true });
      listen(element, 'touchmove', event => { const next = event.touches?.[0]?.clientY ?? null; if (touchY !== null && next !== null && next !== touchY) readerIntent(); touchY = next; }, { passive: true });
      listen(element, 'touchend', () => { touchY = null; }, { passive: true });
      listen(element, 'touchcancel', () => { touchY = null; }, { passive: true });
      listen(doc, 'keydown', onKey);
      if (Resize) { resize = new Resize(onResize); resize.observe(element); }
      if (Observer) {
        contentObserver = new Observer(onContent);
        contentObserver.observe(element, { childList: true, subtree: true, characterData: !Resize, attributes: true,
          ...(Resize ? { attributeFilter: ['data-chat-flow', 'data-chat-turn-spacer'] } : {}) });
      }
      syncBindings();
    } catch { restore(); return null; }
    return restore;
  }
  function scan() {
    scanFrame = null;
    if (!enabled || disposed) return;
    const found = new Set(doc.querySelectorAll(selector));
    for (const [root, remove] of roots) {
      if (!found.has(root)) { remove(); roots.delete(root); }
    }
    for (const root of found) {
      if (roots.has(root)) continue;
      const remove = attach(root);
      if (remove) roots.set(root, remove);
    }
  }
  function stop() {
    observer?.disconnect();
    observer = undefined;
    if (scanFrame !== null) caf(scanFrame);
    scanFrame = null;
    for (const remove of roots.values()) remove();
    roots.clear();
  }
  function update() {
    if (disposed) return;
    const next = store.getSnapshot()?.smoothScrollEnabled !== false;
    if (next === enabled || !doc) return;
    enabled = next;
    if (!enabled) { stop(); return; }
    scan();
    if (Observer && doc.documentElement) {
      const active = new Observer(changes => {
        if (observer !== active || !enabled || disposed) return;
        const relevant = changes.some(change => {
          if (change.type === 'attributes') return change.attributeName === 'data-conversation-scroll';
          const nodes = [...(change.addedNodes ?? []), ...(change.removedNodes ?? [])];
          const owner = (change.target?.nodeType === 1 ? change.target : change.target?.parentElement)?.closest?.(selector);
          // The local root observer owns its flow. A Markdown tail replacement
          // inside an already attached scroller is not a document-root change.
          if (owner && roots.has(owner)) return nodes.some(node => node?.hasAttribute?.('data-conversation-scroll'));
          return nodes.some(node => containsMarker(node, 'data-conversation-scroll'));
        });
        if (relevant && scanFrame === null) scanFrame = raf(scan);
      });
      observer = active;
      observer.observe(doc.documentElement, {
        childList: true, subtree: true, attributes: true, attributeFilter: ['data-conversation-scroll'],
      });
    }
  }
  const unsubscribe = store.subscribe(update);
  update();
  return { dispose() {
    if (disposed) return;
    disposed = true;
    enabled = false;
    if (typeof unsubscribe === 'function') unsubscribe();
    stop();
  } };
}

module.exports = { mountSmoothScroll };

},
"./modules/think-preview.js": function(require, module, exports) {
// SPDX-License-Identifier: MIT
// React owns the disclosure and every original content node.
const DEFAULTS = Object.freeze({
  thinkEnabled: true, thinkAutoExpand: true, thinkAlwaysExpanded: false,
  thinkMaxLines: 24, thinkCollapseDelayMs: 1500, thinkCollapseMs: 180,
});
const NATIVE = 'data-mx-think-native';
const ROOT = 'data-mx-think-native-root';
const UNBOUNDED = 'data-mx-think-unbounded';
const USER = 'data-mx-think-user-toggled';
const COLLAPSING = 'data-mx-think-collapsing';
const STYLES = ['--mx-think-max-height', '--mx-think-max-lines', 'height', 'min-height', 'overflow', 'overflow-x', 'overflow-y'];
const RUNNING = new Set(['running', 'thinking', 'streaming']);
const ABORTED = new Set(['abort', 'aborted', 'interrupt', 'interrupted', 'error', 'failed', 'cancelled', 'canceled', 'stopped']);
const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
function configuration(snapshot) {
  const input = snapshot?.config ?? snapshot?.settings ?? snapshot ?? {};
  const config = { ...DEFAULTS };
  for (const key of ['thinkEnabled', 'thinkAutoExpand', 'thinkAlwaysExpanded']) if (typeof input[key] === 'boolean') config[key] = input[key];
  for (const [key, low, high] of [['thinkMaxLines', 8, 40], ['thinkCollapseDelayMs', 0, 5000], ['thinkCollapseMs', 0, 400]]) {
    if (typeof input[key] === 'number' && Number.isFinite(input[key])) config[key] = clamp(Math.round(input[key]), low, high);
  }
  return config;
}

function mountThinkPreview(store, env = {}) {
  const doc = env.document ?? globalThis.document;
  const win = env.window ?? doc?.defaultView ?? globalThis;
  const raf = env.requestAnimationFrame ?? win.requestAnimationFrame?.bind(win);
  const caf = env.cancelAnimationFrame ?? win.cancelAnimationFrame?.bind(win);
  const Observer = env.MutationObserver ?? win.MutationObserver;
  if (!doc?.querySelectorAll || !raf || !caf || !Observer) return { dispose() {} };
  const clock = env.now ?? (() => win.performance?.now?.() ?? Date.now());
  const timers = typeof env.setTimeout === 'function' && typeof env.clearTimeout === 'function' ? env
    : typeof win.setTimeout === 'function' && typeof win.clearTimeout === 'function' ? win : null;
  let config = configuration(store?.getSnapshot?.());
  let disposed = false, frame = null;
  const records = new Map(), sourceOwners = new WeakMap(), pending = new Set();
  const inComposer = node => Boolean(node?.closest?.('[data-composer-seat]'));
  const hidden = node => Boolean(node?.hidden || node?.closest?.('[hidden], [aria-hidden="true"]') || node?.getAttribute?.('data-state') === 'hidden');
  function attribute(node, name, value) {
    if (value == null) { if (node.hasAttribute(name)) node.removeAttribute(name); }
    else if (node.getAttribute(name) !== value) node.setAttribute(name, value);
  }
  function property(node, name, value, priority = '') {
    if (value) {
      if (node.style.getPropertyValue(name) !== value || node.style.getPropertyPriority(name) !== priority) node.style.setProperty(name, value, priority);
    } else if (node.style.getPropertyValue(name)) node.style.removeProperty(name);
  }
  function expanded(record) {
    const value = record.root.getAttribute('data-expanded') ?? record.row?.getAttribute('aria-expanded') ?? record.row?.getAttribute('data-expanded');
    if (value != null) return !['false', '0', 'closed', 'collapsed'].includes(value);
    return record.row?.getAttribute('data-state') === 'open' || record.root.hasAttribute('data-open');
  }
  function aborted(root) {
    for (let node = root; node; node = node.parentElement) {
      if (['data-state', 'data-status', 'data-chat-state'].some(key => ABORTED.has(node.getAttribute?.(key)))) return true;
      if (node.getAttribute?.('data-slot') === 'conversation.chat.flow') break;
    }
    return false;
  }
  function click(record) {
    if (!record.row || inComposer(record.row)) return;
    record.ownClick = true;
    try { record.row.click(); } finally { record.ownClick = false; }
  }
  function open(record) {
    if (expanded(record)) { record.openRequested = false; return; }
    if (record.openRequested || record.userToggled || !record.row || hidden(record.root) || inComposer(record.root)) return;
    record.autoOpened = record.openRequested = true;
    click(record);
  }
  function sourceFor(record) {
    const { root, row } = record;
    const valid = node => node && node !== root && node !== row && root.contains(node)
      && !(row && node.contains(row)) && !node.closest('[data-disclosure-header], [data-disclosure-row]')
      && !inComposer(node) && !node.querySelector?.('[data-composer-seat]');
    const next = first => { for (let node = first; node; node = node.nextElementSibling) if (valid(node)) return node; return null; };
    const controlled = row?.getAttribute('aria-controls');
    if (controlled) { const node = doc.getElementById?.(controlled); if (valid(node)) return node; }
    const header = row?.closest?.('[data-disclosure-header]') ?? root.querySelector('[data-disclosure-header]');
    const adjacent = next(header?.nextElementSibling) ?? next(row?.nextElementSibling);
    if (adjacent) return adjacent;
    for (const selector of ['[data-disclosure-content]', '[data-think-content]', '[data-slot="collapsible-content"]', '[role="region"]']) {
      for (const node of root.querySelectorAll(selector)) if (valid(node)) return node;
    }
    for (const markdown of root.querySelectorAll('[data-markdown-variant="compact"]')) {
      if (!valid(markdown)) continue;
      let node = markdown;
      while (valid(node.parentElement)) node = node.parentElement;
      return node;
    }
    let branch = row;
    while (branch && branch.parentElement !== root) branch = branch.parentElement;
    return next(branch?.nextElementSibling);
  }
  function schedule(record) {
    if (disposed || records.get(record.root) !== record) return;
    pending.add(record);
    if (frame === null) frame = raf(tick);
  }
  function cancelDwell(record, reset = true) {
    if (record.timer != null) timers?.clearTimeout(record.timer);
    record.timer = record.token = record.deadline = null;
    if (reset) record.dwellAt = null;
  }
  function dwellReady(record, time) {
    if (record.dwellAt == null) record.dwellAt = time;
    const deadline = record.dwellAt + config.thinkCollapseDelayMs;
    const remaining = deadline - time;
    if (remaining <= 0) { cancelDwell(record, false); return true; }
    if (timers && (record.timer == null || record.deadline !== deadline)) {
      cancelDwell(record, false);
      const token = {};
      record.token = token;
      record.deadline = deadline;
      record.timer = timers.setTimeout(() => {
        if (disposed || record.token !== token || records.get(record.root) !== record) return;
        record.timer = record.token = record.deadline = null;
        if (!config.thinkEnabled || record.userToggled || !record.root.isConnected || hidden(record.root)) { record.dwellAt = null; return; }
        schedule(record);
      }, remaining);
    }
    return false;
  }
  function rootMode(record, owned) {
    if (owned && !record.rootSnapshot) {
      record.rootSnapshot = { root: record.root.getAttribute(ROOT), unbounded: record.root.getAttribute(UNBOUNDED),
        lines: record.root.style.getPropertyValue('--mx-think-max-lines'), priority: record.root.style.getPropertyPriority('--mx-think-max-lines') };
    }
    if (!record.rootSnapshot) return;
    const old = record.rootSnapshot;
    attribute(record.root, ROOT, owned ? '1' : old.root);
    attribute(record.root, UNBOUNDED, owned && config.thinkAlwaysExpanded ? '1' : old.unbounded);
    property(record.root, '--mx-think-max-lines', owned ? String(config.thinkMaxLines) : old.lines, owned ? '' : old.priority);
    if (!owned) record.rootSnapshot = null;
  }
  function heightVariables(record) {
    const source = record.source;
    if (!source || record.collapseAt != null || record.collapsePending) return;
    if (record.layoutLines === config.thinkMaxLines && record.layoutAlways === config.thinkAlwaysExpanded) return;
    record.layoutLines = config.thinkMaxLines;
    record.layoutAlways = config.thinkAlwaysExpanded;
    if (config.thinkAlwaysExpanded) {
      property(source, '--mx-think-max-lines', '');
      property(source, '--mx-think-max-height', '');
      record.appliedStyle = source.style.cssText;
      record.appliedClass = source.className;
      return;
    }
    // Cache this style read: native text/attribute updates never re-read it.
    const lineHeight = win.getComputedStyle?.(source)?.lineHeight?.trim() ?? '';
    const pixels = /^(?:[0-9]+(?:[.][0-9]+)?|[.][0-9]+)px$/i.test(lineHeight) ? parseFloat(lineHeight) : 0;
    property(source, '--mx-think-max-lines', String(config.thinkMaxLines));
    property(source, '--mx-think-max-height', pixels > 0 ? (pixels * config.thinkMaxLines + 8) + 'px' : '');
    record.appliedStyle = source.style.cssText;
    record.appliedClass = source.className;
  }
  function restoreAnimation(record) {
    if (record.source && record.borrowed) {
      for (const [key, value, priority] of record.borrowed) if (!key.startsWith('--')) property(record.source, key, value, priority);
    }
    record.collapseAt = null;
    record.collapsePending = false;
    if (record.source) {
      attribute(record.source, COLLAPSING, record.oldCollapsing);
      record.appliedStyle = record.source.style.cssText;
      record.sourceObserver?.observe(record.source, { childList: true, characterData: true, subtree: true, attributes: true });
    }
  }
  function restoreNative(record) {
    cancelDwell(record);
    record.sourceObserver?.disconnect();
    record.sourceObserver = record.sourceChanges = null;
    if (record.source) {
      const source = record.source;
      source.removeEventListener('scroll', record.onScroll);
      sourceOwners.delete(source);
      for (const [key, value, priority] of record.borrowed) property(source, key, value, priority);
      attribute(source, NATIVE, record.oldNative);
      attribute(source, COLLAPSING, record.oldCollapsing);
    }
    rootMode(record, false);
    record.source = null;
    record.borrowed = null;
    record.layoutLines = record.layoutAlways = null;
    record.collapseAt = null;
    record.collapsePending = false;
    pending.delete(record);
    if (!pending.size && frame !== null) { caf(frame); frame = null; }
  }
  function trackScroll(record) {
    const source = record.source;
    record.follow = !record.historical;
    record.followTop = source.scrollTop;
    record.userScrollUp = 0;
    record.ownTop = null;
    record.onScroll = () => {
      if (disposed || record.source !== source || record.collapseAt != null || record.collapsePending) return;
      const top = source.scrollTop;
      if (record.ownTop != null && Math.abs(top - record.ownTop) <= 0.5) { record.ownTop = null; record.followTop = top; return; }
      record.ownTop = null;
      const delta = record.followTop - top;
      if (delta > 0) { record.userScrollUp += delta; cancelDwell(record); }
      else if (delta < -2) record.userScrollUp = 0;
      if (record.userScrollUp > 25) record.follow = false;
      // Preserve the user-returned-to-bottom signal before a same-batch body
      // append changes the maximum. Programmatic tail events returned above.
      if (!record.follow && delta < 0 && source.scrollHeight - source.clientHeight - top <= 4) {
        record.follow = true;
        record.userScrollUp = 0;
      }
      record.followTop = Math.max(0, top);
      schedule(record);
    };
    source.addEventListener('scroll', record.onScroll, { passive: true });
  }
  function attachNative(record, source) {
    if (!source?.parentNode || inComposer(source)) return;
    record.source = source;
    sourceOwners.set(source, record);
    record.oldNative = source.getAttribute(NATIVE);
    record.oldCollapsing = source.getAttribute(COLLAPSING);
    record.borrowed = STYLES.map(key => [key, source.style.getPropertyValue(key), source.style.getPropertyPriority(key)]);
    attribute(source, NATIVE, '1');
    rootMode(record, true);
    record.layoutLines = record.layoutAlways = null;
    heightVariables(record);
    trackScroll(record);
    record.sourceChanges = changes => {
      if (disposed || record.source !== source || inComposer(source) || record.collapseAt != null || record.collapsePending) return;
      if (changes.some(change => change.type === 'attributes' && change.target === source
        && ((change.attributeName === 'style' && source.style.cssText !== record.appliedStyle)
          || (change.attributeName === 'class' && source.className !== record.appliedClass)))) {
        record.layoutLines = record.layoutAlways = null;
        heightVariables(record);
      }
      const content = changes.some(change => change.type !== 'attributes' || change.target !== source);
      if (content) {
        cancelDwell(record);
        if (!config.thinkAlwaysExpanded) schedule(record);
      }
    };
    record.sourceObserver = new Observer(record.sourceChanges);
    record.sourceObserver.observe(source, { childList: true, characterData: true, subtree: true, attributes: true });
  }
  function bindNative(record) {
    const candidate = sourceFor(record);
    if (!candidate || candidate === record.source) return;
    const previous = record.source ? { top: record.source.scrollTop, follow: record.follow, up: record.userScrollUp } : null;
    if (record.source) restoreNative(record);
    attachNative(record, candidate);
    if (previous && record.source) {
      record.source.scrollTop = previous.top;
      record.ownTop = record.followTop = previous.top;
      record.follow = previous.follow;
      record.userScrollUp = previous.up;
    }
  }
  function syncRecord(record, checkSource = false) {
    const state = record.root.getAttribute('data-state');
    const rawRunning = RUNNING.has(state);
    if (expanded(record)) record.openRequested = false;
    if (record.seenRunning && !rawRunning) record.finished = true;
    if (!record.seenRunning && !rawRunning) record.historical = record.completed = true;
    if (!config.thinkEnabled || record.userToggled || hidden(record.root) || inComposer(record.root)
      || inComposer(record.source) || aborted(record.root)) {
      if (record.finished || aborted(record.root)) record.completed = true;
      restoreNative(record);
      return false;
    }
    if (config.thinkAlwaysExpanded) {
      cancelDwell(record);
      if (record.collapseAt != null || record.collapsePending) restoreAnimation(record);
      open(record);
      rootMode(record, true);
      if (expanded(record) && (!record.source || checkSource)) bindNative(record);
      if (record.source) heightVariables(record);
      return false;
    }
    if (record.collapsePending) { if (!expanded(record)) restoreNative(record); return false; }
    if (record.historical || record.completed) { restoreNative(record); return false; }
    if (rawRunning && !record.finished) {
      record.seenRunning = true;
      if (config.thinkAutoExpand) { rootMode(record, true); open(record); }
    }
    if (!expanded(record) && !record.openRequested) {
      if (record.finished) record.completed = true;
      restoreNative(record);
      return false;
    }
    rootMode(record, true);
    if (expanded(record) && (!record.source || checkSource)) bindNative(record);
    if (record.source) heightVariables(record);
    return Boolean(record.source || (record.finished && record.autoOpened));
  }
  function finishCollapse(record) {
    cancelDwell(record);
    record.completed = record.collapsePending = true;
    if (!record.userToggled && expanded(record)) click(record);
    if (record.userToggled || !expanded(record) || !record.root.isConnected) restoreNative(record);
    else schedule(record); // One acknowledgement check, never an open-state poll.
  }
  function animateCollapse(record, time) {
    if (!record.source) { finishCollapse(record); return false; }
    const fraction = config.thinkCollapseMs === 0 ? 1 : clamp((time - record.collapseAt) / config.thinkCollapseMs, 0, 1);
    property(record.source, 'height', (record.collapseHeight * Math.pow(1 - fraction, 3)) + 'px');
    if (fraction === 1) { finishCollapse(record); return false; }
    return true;
  }
  function beginCollapse(record, time, height) {
    cancelDwell(record);
    record.collapseAt = time;
    record.collapseHeight = height;
    if (record.source) {
      record.sourceObserver?.disconnect();
      attribute(record.source, COLLAPSING, '1');
      property(record.source, 'overflow', 'hidden');
      property(record.source, 'min-height', '0');
    }
    if (config.thinkCollapseMs === 0) {
      if (record.source) property(record.source, 'height', '0px');
      finishCollapse(record);
      return false;
    }
    return animateCollapse(record, time);
  }
  function process(record, time) {
    if (!syncRecord(record)) return false;
    if (record.collapsePending) return false;
    if (record.collapseAt != null) return animateCollapse(record, time);
    if (config.thinkAlwaysExpanded || record.completed) return false;
    const source = record.source;
    if (!source) {
      if (record.finished && record.autoOpened && expanded(record)) {
        if (dwellReady(record, time)) finishCollapse(record);
        else return !timers;
      }
      return false;
    }
    // Read native geometry once before any scroll/animation write. No tail
    // interpolation loop: content changes request one frame, then it is idle.
    const maximum = Math.max(0, source.scrollHeight - source.clientHeight);
    const top = source.scrollTop;
    if (maximum - top <= 4) { record.follow = true; record.userScrollUp = 0; }
    const next = record.follow ? maximum : top;
    const bottom = Math.abs(maximum - next) <= 0.5;
    let ready = false, height = 0;
    if (record.finished) {
      if (!bottom) cancelDwell(record);
      else if (dwellReady(record, time)) { ready = true; if (config.thinkCollapseMs > 0) height = source.getBoundingClientRect?.().height || source.clientHeight; }
    }
    if (record.follow && Math.abs(next - top) > 0.01) {
      source.scrollTop = next;
      record.ownTop = record.followTop = next;
    }
    if (ready) return beginCollapse(record, time, height);
    return Boolean(record.finished && bottom && !timers);
  }
  function tick(time) {
    frame = null;
    if (disposed) return;
    const work = [...pending]; pending.clear();
    for (const record of work) if (records.get(record.root) === record && record.root.isConnected && process(record, time)) schedule(record);
  }
  function addRecord(root) {
    const record = { root, row: root.querySelector('[data-disclosure-row]'), seenRunning: false,
      historical: !RUNNING.has(root.getAttribute('data-state')), completed: false, finished: false,
      userToggled: root.hasAttribute(USER) || root.getAttribute('data-user-toggled') === 'true',
      oldUser: root.getAttribute(USER), source: null, autoOpened: false, openRequested: false,
      ownClick: false, collapsePending: false, collapseAt: null, dwellAt: null, timer: null, token: null, deadline: null };
    record.onClick = event => {
      if (disposed || record.ownClick || inComposer(root) || !record.row?.contains(event.target)) return;
      record.userToggled = true;
      attribute(root, USER, '1');
      restoreNative(record);
    };
    root.addEventListener('click', record.onClick, true);
    records.set(root, record);
    return record;
  }
  function removeRecord(record, restoreExpansion = false) {
    record.root.removeEventListener('click', record.onClick, true);
    restoreNative(record);
    if (restoreExpansion && record.autoOpened && !record.userToggled && !inComposer(record.root) && expanded(record)) click(record);
    attribute(record.root, USER, record.oldUser);
    records.delete(record.root);
  }
  function scan(affected = new Set()) {
    for (const root of doc.querySelectorAll('[data-variant="think"]')) {
      if (inComposer(root)) continue;
      if (!records.has(root)) affected.add(addRecord(root));
    }
    for (const record of records.values()) {
      if (!record.root.isConnected || record.root.getAttribute('data-variant') !== 'think' || inComposer(record.root)) removeRecord(record);
    }
    return affected;
  }
  function refresh(affected) {
    for (const record of affected) if (records.get(record.root) === record) {
      record.row = record.root.querySelector('[data-disclosure-row]');
      if (syncRecord(record, true)) schedule(record);
    }
  }
  const structure = '[data-variant="think"], [data-disclosure-header], [data-disclosure-row], [data-markdown-variant="compact"]';
  function ordinaryStreamBody(element) {
    if (element?.closest?.('[data-tool]')) return true;
    const item = element?.closest?.('[data-chat-flow-kind]');
    if (item?.getAttribute('data-chat-flow-kind') !== 'assistant-step') return false;
    for (let node = element; node && node !== item; node = node.parentElement) {
      if (node.hasAttribute?.('data-step-process-body') || node.hasAttribute?.('data-step-process-content') || node.hasAttribute?.('data-turn-process-inline')) return false;
      if (/(?:^|\s)(?:body|[^\s]*_body[^\s]*)(?:\s|$)/.test(String(node.className ?? ''))) return true;
    }
    return false;
  }
  const observer = new Observer(changes => {
    if (disposed) return;
    const affected = new Set();
    let discover = false;
    for (const change of changes) {
      const element = change.target.nodeType === 1 ? change.target : change.target.parentElement;
      if (inComposer(element)) {
        // Withdraw only pre-existing ownership when a boundary moves over it.
        if (change.type === 'attributes' && change.attributeName === 'data-composer-seat') {
          for (const record of [...records.values()]) {
            if (inComposer(record.root)) removeRecord(record);
            else if (record.source && inComposer(record.source)) affected.add(record);
          }
        }
        continue;
      }
      if (change.type === 'attributes') {
        for (const record of records.values()) if (element === record.root || element?.contains?.(record.root)) affected.add(record);
        if (change.attributeName === 'data-variant' && element?.getAttribute('data-variant') === 'think' && !records.has(element)) discover = true;
        continue;
      }
      if (change.type !== 'childList') continue;
      let local = false;
      for (let node = element; node; node = node.parentElement) {
        if (sourceOwners.has(node)) { local = true; break; }
        const record = records.get(node);
        if (record) { affected.add(record); break; }
      }
      if (local || ordinaryStreamBody(element)) continue;
      for (const node of [...(change.addedNodes ?? []), ...(change.removedNodes ?? [])]) {
        if (node.nodeType !== 1) continue;
        if (records.has(node) || node.matches?.(structure) || node.querySelector?.(structure)) discover = true;
        for (const record of records.values()) if (node === record.root || node.contains?.(record.root)) affected.add(record);
      }
    }
    if (discover) scan(affected);
    refresh(affected);
  });
  observer.observe(doc.documentElement ?? doc, { subtree: true, childList: true, attributes: true,
    attributeFilter: ['data-variant', 'data-state', 'data-status', 'data-chat-state', 'data-expanded', 'aria-expanded', 'hidden', 'aria-hidden', 'data-composer-seat'] });
  const unsubscribe = store?.subscribe?.(() => {
    if (disposed) return;
    const previous = config;
    config = configuration(store.getSnapshot());
    for (const record of records.values()) {
      const changes = record.sourceObserver?.takeRecords?.() ?? [];
      if (changes.length) record.sourceChanges?.(changes);
      if (!config.thinkEnabled || config.thinkAlwaysExpanded) cancelDwell(record);
      else if (previous.thinkCollapseDelayMs !== config.thinkCollapseDelayMs) cancelDwell(record, false);
      if (syncRecord(record, true)) {
        // A shortened, already-expired dwell is applied in this same callback.
        if (record.finished && record.dwellAt != null) { if (process(record, clock())) schedule(record); }
        else schedule(record);
      }
    }
  });
  refresh(scan());
  return { dispose() {
    if (disposed) return;
    disposed = true;
    observer.disconnect();
    if (frame !== null) caf(frame);
    frame = null;
    try { if (typeof unsubscribe === 'function') unsubscribe(); else unsubscribe?.unsubscribe?.(); }
    finally { for (const record of [...records.values()]) removeRecord(record, true); pending.clear(); }
  } };
}
module.exports = { mountThinkPreview };

},
"./modules/tool-disclosure.js": function(require, module, exports) {
// SPDX-License-Identifier: MIT
// Native disclosure control only: the host owns all tool text and expanded DOM.
const TOOL = '[data-tool]';
const ROW = '[data-disclosure-row]';
const USER = 'data-mx-tool-user-toggled';
const ATTRIBUTES = ['data-tool', 'data-variant', 'data-state', 'data-disclosure-row', 'data-expandable', 'aria-expanded', 'data-open', 'hidden', 'aria-hidden', 'data-composer-seat', 'class', 'style'];

function mountToolDisclosure(store, env = {}) {
  const doc = env.document ?? globalThis.document;
  const Observer = env.MutationObserver ?? globalThis.MutationObserver;
  const view = env.window ?? doc?.defaultView ?? globalThis;
  if (!doc || !Observer) return { refresh() {}, dispose() {} };
  const records = new Map(), rows = new WeakMap(), ancestors = new WeakMap(), manual = new WeakSet();
  let disposed = false, enabled = false, observer = null, generation = 0;
  const eligible = root => Boolean(root?.isConnected && root.matches(TOOL)
    && !root.closest('[data-composer-seat], [data-variant="think"]'));
  function visible(node) {
    if (!node || node.closest('[hidden], [aria-hidden="true"]')) return false;
    for (let current = node; current; current = current.parentElement) {
      const style = view.getComputedStyle?.(current) ?? current.style;
      if (style?.display === 'none' || style?.visibility === 'hidden' || style?.visibility === 'collapse'
        || current.style?.getPropertyValue('display') === 'none') return false;
    }
    return true;
  }
  function unlink(record) {
    for (const node of record.parents) {
      const owners = ancestors.get(node); owners?.delete(record);
      if (!owners?.size) ancestors.delete(node);
    }
    record.parents.clear();
  }
  function link(record) {
    unlink(record);
    for (let node = record.root; node; node = node.parentElement) {
      if (!ancestors.has(node)) ancestors.set(node, new Set());
      ancestors.get(node).add(record); record.parents.add(node);
    }
  }
  function unlisten(record) {
    if (record.listening) record.root.removeEventListener('click', record.onClick, true);
    record.listening = false;
  }
  function release(record) {
    unlisten(record); unlink(record);
    if (record.row) rows.delete(record.row);
    if (record.manual) manual.add(record.root);
    if (record.ownedFlag) {
      if (record.oldFlag === null) record.root.removeAttribute(USER);
      else record.root.setAttribute(USER, record.oldFlag);
    }
    records.delete(record.root);
  }
  function remember(root, dirty) {
    if (!eligible(root)) return;
    let record = records.get(root);
    if (!record) {
      record = { root, row: null, rowDirty: true, oldFlag: root.getAttribute(USER), ownedFlag: false,
        manual: manual.has(root) || root.getAttribute(USER) === '1', listening: false,
        ownClick: false, requestedRow: null, requestedState: null, parents: new Set() };
      record.onClick = event => {
        if (disposed || !enabled || record.ownClick || records.get(root) !== record || !eligible(root)) return;
        if (!record.row?.contains(event.target)) return;
        record.manual = true; manual.add(root);
        if (root.getAttribute(USER) !== '1') { record.ownedFlag = true; root.setAttribute(USER, '1'); }
      };
      records.set(root, record);
    }
    link(record); dirty.add(record);
  }
  function expanded(record) {
    if (record.row.getAttribute('aria-expanded') === 'true') return true;
    for (let node = record.row; node && record.root.contains(node); node = node.parentElement) {
      if (node.hasAttribute('data-open')) return true;
      if (node === record.root) break;
    }
    return [...record.root.querySelectorAll('[data-open]')].some(node => node.closest(TOOL) === record.root);
  }
  function scan(record) {
    if (disposed || !enabled || records.get(record.root) !== record) return;
    if (!eligible(record.root)) { release(record); return; }
    if (record.rowDirty) {
      if (record.row) rows.delete(record.row);
      record.row = [...record.root.querySelectorAll(ROW)].find(row => row.closest(TOOL) === record.root) ?? null;
      if (record.row) rows.set(record.row, record);
      record.rowDirty = false; record.requestedRow = null;
    }
    if (!record.row || !visible(record.root) || !visible(record.row)) { unlisten(record); return; }
    if (!record.listening) { record.root.addEventListener('click', record.onClick, true); record.listening = true; }
    if (record.manual || record.root.getAttribute(USER) === '1') return;
    if (expanded(record)) { record.requestedRow = null; return; }
    if (!record.row.hasAttribute('data-expandable') || record.root.getAttribute('data-state') === 'preparing') return;
    const state = record.root.getAttribute('data-state');
    if (record.requestedRow === record.row && record.requestedState === state) return;
    record.requestedRow = record.row; record.requestedState = state; record.ownClick = true;
    try { record.row.click(); }
    catch { /* A native row can disappear or reject a click during a React commit. */ }
    finally { record.ownClick = false; }
  }
  function flush(dirty) { for (const record of dirty) scan(record); }
  // Walk only nodes supplied by childList; tool/Markdown text never causes a
  // document query or a pass over every cached tool.
  function added(node, dirty) {
    if (node.nodeType !== 1 || node.closest('[data-composer-seat], [data-variant="think"]')) return;
    if (node.matches(TOOL)) remember(node, dirty);
    if (node.matches(ROW)) {
      const record = records.get(node.closest(TOOL));
      if (record) { record.rowDirty = true; dirty.add(record); }
    }
    for (const child of node.children) added(child, dirty);
  }
  function removed(node, dirty) {
    if (node.nodeType !== 1) return;
    const record = records.get(node);
    if (record) {
      if (!eligible(node)) release(record);
      else { link(record); dirty.add(record); }
    }
    const owner = rows.get(node);
    if (owner) { owner.rowDirty = true; dirty.add(owner); }
    for (const child of node.children) removed(child, dirty);
  }
  function mutations(changes, epoch) {
    if (disposed || !enabled || epoch !== generation) return;
    const dirty = new Set();
    for (const change of changes) {
      if (change.type === 'childList') {
        for (const node of change.removedNodes) removed(node, dirty);
        for (const node of change.addedNodes) added(node, dirty);
      } else if (change.type === 'attributes') {
        const target = change.target;
        if (change.attributeName === 'data-variant' || change.attributeName === 'data-composer-seat') added(target, dirty);
        if (change.attributeName === 'data-disclosure-row') {
          const owner = rows.get(target) ?? records.get(target.closest(TOOL));
          if (owner) { owner.rowDirty = true; dirty.add(owner); }
        }
        if (change.attributeName === 'data-tool') {
          const record = records.get(target);
          if (record && !eligible(target)) release(record);
          else remember(target, dirty);
        }
        for (const record of ancestors.get(target) ?? []) dirty.add(record);
        const root = target.closest(TOOL), record = records.get(root);
        if (record && (change.attributeName === 'data-open' || target === root || target === record.row || target.contains(record.row))) dirty.add(record);
      }
    }
    flush(dirty);
  }
  function start() {
    const epoch = ++generation;
    observer = new Observer(changes => mutations(changes, epoch));
    observer.observe(doc.documentElement ?? doc, { subtree: true, childList: true, attributes: true, attributeFilter: ATTRIBUTES });
    const dirty = new Set();
    for (const root of doc.querySelectorAll(TOOL)) remember(root, dirty);
    flush(dirty);
  }
  function stop() {
    generation++; observer?.disconnect(); observer = null;
    for (const record of [...records.values()]) release(record);
  }
  const update = () => {
    if (disposed) return;
    const next = store.getSnapshot().toolAlwaysExpanded === true;
    if (next === enabled) return;
    enabled = next; if (enabled) start(); else stop();
  };
  const unsubscribe = store.subscribe(update);
  update();
  return {
    refresh() {
      if (disposed || !enabled) return;
      // Explicit refresh is cached-only, not a hidden document rescan.
      flush(new Set(records.values()));
    },
    dispose() {
      if (disposed) return;
      disposed = true; enabled = false; stop();
      if (typeof unsubscribe === 'function') unsubscribe();
    },
  };
}
module.exports = { mountToolDisclosure };

},
"./modules/turn-recycle.js": function(require, module, exports) {
// SPDX-License-Identifier: MIT
// Independently implemented using public DOM APIs; no third-party source.

/** Keep turn nodes in place; only skip painting cold, distant, inactive turns. */
function mountTurnRecycle(store, env = {}) {
  const win = env.window ?? globalThis.window;
  const doc = env.document ?? win?.document ?? globalThis.document;
  const now = env.now ?? (() => win?.performance?.now?.() ?? Date.now());
  const later = env.setTimeout ?? win?.setTimeout?.bind(win) ?? globalThis.setTimeout;
  const clear = env.clearTimeout ?? win?.clearTimeout?.bind(win) ?? globalThis.clearTimeout;
  const raf = env.requestAnimationFrame ?? win?.requestAnimationFrame?.bind(win)
    ?? ((fn) => later(() => fn(now()), 16));
  const caf = env.cancelAnimationFrame ?? win?.cancelAnimationFrame?.bind(win) ?? clear;
  const Mutation = env.MutationObserver ?? win?.MutationObserver ?? globalThis.MutationObserver;
  const Intersection = env.IntersectionObserver ?? win?.IntersectionObserver ?? globalThis.IntersectionObserver;
  const Resize = env.ResizeObserver ?? win?.ResizeObserver ?? globalThis.ResizeObserver;
  const scrollSelector = '[data-conversation-scroll]';
  const realTurnSelector = '[data-chat-flow-kind][data-chat-turn]';
  const turnSelector = realTurnSelector + ', [data-turn-id], [data-conversation-turn], [data-turn]';
  const strongSelector = realTurnSelector + ', [data-turn-id], [data-conversation-turn]';
  const flowSelector = '[data-chat-flow], [data-slot="conversation.chat.flow"]';
  const activeStates = new Set(['running', 'pending', 'streaming', 'loading', 'working', 'in-progress', 'in_progress']);
  const structuralAttributes = ['data-conversation-scroll', 'data-chat-flow', 'data-chat-flow-kind', 'data-chat-turn',
    'data-turn-id', 'data-conversation-turn', 'data-turn', 'data-state', 'data-streaming', 'data-status', 'aria-busy', 'hidden', 'inert', 'aria-hidden'];
  const properties = ['content-visibility', 'contain-intrinsic-size', '--mx-turn-h'];
  const groups = new Map();
  const records = new Map();
  const listeners = [];
  let disposed = false;
  let enabled = false;
  let keepTurns = 4;
  let coldTime = 5 * 60000;
  let frame = null;
  let timer = null;
  let mutation;
  let resize;

  function bounded(value, fallback, low, high) {
    return typeof value === 'number' && Number.isFinite(value)
      ? Math.max(low, Math.min(high, Math.round(value))) : fallback;
  }
  function listen(target, type, fn, options) {
    target?.addEventListener?.(type, fn, options);
    listeners.push(() => target?.removeEventListener?.(type, fn, options));
  }
  function restore(record) {
    if (!record.saved) return;
    const node = record.node;
    for (const [name, value, priority] of record.saved.styles) {
      if (value) node.style.setProperty(name, value, priority);
      else node.style.removeProperty(name);
    }
    if (record.saved.hadMarker) node.setAttribute('data-mx-turn-skip', record.saved.marker);
    else node.removeAttribute('data-mx-turn-skip');
    record.saved = null;
    record.ownedStyle = record.node.style.cssText;
  }
  function hide(record, height) {
    if (record.saved) return;
    const node = record.node;
    record.saved = {
      styles: properties.map((name) => [name, node.style.getPropertyValue(name), node.style.getPropertyPriority(name)]),
      hadMarker: node.hasAttribute('data-mx-turn-skip'), marker: node.getAttribute('data-mx-turn-skip'),
    };
    // The intrinsic placeholder is essential: content-visibility alone would
    // collapse an auto-height turn. This is a measured size, never a guessed one.
    node.style.setProperty('--mx-turn-h', height + 'px');
    node.style.setProperty('contain-intrinsic-size', 'auto var(--mx-turn-h)');
    node.style.setProperty('content-visibility', 'hidden');
    node.setAttribute('data-mx-turn-skip', '1');
    record.ownedStyle = node.style.cssText;
  }
  function realPart(node) {
    return node.hasAttribute('data-chat-flow-kind') && node.hasAttribute('data-chat-turn');
  }
  function selectTurns(root) {
    const candidates = [...root.querySelectorAll(turnSelector)].filter((node) => node.closest(scrollSelector) === root);
    // Prefer real DSH flow items to legacy list wrappers. A turn can consist of
    // several sibling message/tool/reasoning parts, not one DOM container.
    const possible = candidates.filter((node) => realPart(node)
      || (!node.querySelector(realTurnSelector) && (node.matches(strongSelector)
        || (!node.querySelector(strongSelector) && node.querySelectorAll(turnSelector).length <= 1))));
    const set = new Set(possible);
    return possible.filter((node) => {
      for (let parent = node.parentElement; parent && parent !== root; parent = parent.parentElement) {
        if (set.has(parent)) return false;
      }
      return true;
    });
  }
  function synchronize() {
    const retired = [];
    const roots = new Set(doc.querySelectorAll(scrollSelector));
    for (const [root, group] of groups) {
      if (roots.has(root)) continue;
      group.io?.disconnect();
      root.removeEventListener('scroll', schedule);
      resize?.unobserve?.(root);
      groups.delete(root);
    }
    for (const root of roots) {
      if (groups.has(root)) continue;
      const group = { root, io: null, turns: [], rounds: [], flows: new Map(), kept: new Set(), width: null };
      if (Intersection) group.io = new Intersection((entries) => {
        if (!enabled || disposed) return;
        const time = now();
        for (const entry of entries) {
          const record = records.get(entry.target);
          if (!record || record.group !== group) continue;
          record.intersecting = entry.isIntersecting;
          if (entry.isIntersecting) touch(record, time);
        }
        schedule();
      }, { root, rootMargin: '600px 0px 600px 0px', threshold: 0 });
      root.addEventListener('scroll', schedule, { passive: true });
      resize?.observe(root);
      groups.set(root, group);
    }
    const found = new Set();
    for (const [root, group] of groups) {
      group.turns = selectTurns(root);
      const flows = new Map();
      for (const node of group.turns) {
        const scope = node.closest(flowSelector) ?? root;
        let rounds = flows.get(scope);
        if (!rounds) { rounds = new Map(); flows.set(scope, rounds); }
        // Keep legacy containers independent; only real DSH parts share an
        // opaque chat-turn key, and only within their nearest flow element.
        const key = realPart(node) ? node.getAttribute('data-chat-turn') : node;
        let round = rounds.get(key);
        if (!round) {
          round = { nodes: [], hot: group.flows.get(scope)?.get(key)?.hot ?? -Infinity };
          rounds.set(key, round);
        }
        round.nodes.push(node);
        found.add(node);
        let record = records.get(node);
        if (record && record.group !== group) {
          record.group.io?.unobserve(node);
          record.group = group;
          record.hot = now();
          record.intersecting = false;
          record.remeasure = !!record.saved;
          group.io?.observe(node);
        }
        if (!record) {
          record = { node, group, hot: now(), intersecting: false, saved: null, height: 0, width: 0 };
          records.set(node, record);
          group.io?.observe(node);
          resize?.observe(node);
        }
        record.round = round;
        round.hot = Math.max(round.hot, record.hot);
      }
      group.flows = flows;
      group.rounds = [...flows.values()].flatMap((rounds) => [...rounds.values()]);
      group.kept = new Set([...flows.values()].flatMap((rounds) => [...rounds.values()].slice(-keepTurns)));
    }
    for (const [node, record] of records) {
      if (found.has(node)) continue;
      retired.push(record);
      record.group.io?.unobserve(node);
      resize?.unobserve?.(node);
      records.delete(node);
    }
    return retired;
  }
  function touch(record, time) {
    record.hot = time;
    if (record.round) record.round.hot = Math.max(record.round.hot, time);
  }
  function containingRecord(target) {
    for (let node = target.nodeType === 1 ? target : target.parentElement; node; node = node.parentElement) {
      const record = records.get(node);
      if (record) return record;
    }
    return null;
  }
  function markedSubtree(nodes, viewportOnly = false) {
    const pending = [...nodes];
    while (pending.length) {
      const node = pending.pop();
      if (node?.nodeType !== 1) continue;
      if (viewportOnly ? groups.has(node) || node.hasAttribute('data-conversation-scroll')
        : structuralAttributes.some((name) => node.hasAttribute(name))
          || node.getAttribute('data-slot') === 'conversation.chat.flow') return true;
      for (const child of node.children ?? node.childNodes ?? []) pending.push(child);
    }
    return false;
  }
  function relevantRoot(entry, changed) {
    const target = entry.target.nodeType === 1 ? entry.target : entry.target.parentElement;
    for (let node = target; node; node = node.parentElement) {
      if (groups.has(node) || node.hasAttribute?.('data-conversation-scroll')) return true;
    }
    if (entry.type === 'attributes') {
      for (const root of groups.keys()) if (target?.contains?.(root)) return true;
    }
    return markedSubtree(changed, true);
  }
  function activeNode(node) {
    const value = node.getAttribute('data-streaming');
    if (value != null && !['false', '0', 'off'].includes(value.toLowerCase())) return true;
    return activeStates.has(node.getAttribute('data-state')) || activeStates.has(node.getAttribute('data-status'))
      || node.getAttribute('aria-busy') === 'true';
  }
  function protectedTurn(node, selection) {
    if (doc.activeElement && node.contains(doc.activeElement)) return true;
    if (node.hidden || node.closest('[hidden], [inert], [aria-hidden="true"]')
      || node.querySelector('[hidden="until-found"]')) return true;
    const boundary = node.closest(flowSelector) ?? node.closest(scrollSelector);
    for (let parent = node; parent && parent !== boundary; parent = parent.parentElement) {
      if (activeNode(parent)) return true;
    }
    // Preserve legacy streaming-ancestor protection even when the flag lives on
    // the flow/scroller itself, but do not treat a chat-wide running state as
    // activity of every historical turn.
    for (let parent = boundary; parent; parent = parent.parentElement) {
      const value = parent.getAttribute?.('data-streaming');
      if (value != null && !['false', '0', 'off'].includes(value.toLowerCase())) return true;
    }
    if ([...node.querySelectorAll('[data-streaming], [data-state], [data-status], [aria-busy]')].some(activeNode)) return true;
    if (!selection || selection.isCollapsed) return false;
    if (node.contains(selection.anchorNode) || node.contains(selection.focusNode)) return true;
    for (let index = 0; index < selection.rangeCount; index++) {
      try { if (selection.getRangeAt(index).intersectsNode(node)) return true; }
      catch { return true; } // Unknown selection geometry is safer left rendered.
    }
    return false;
  }
  function evaluate() {
    frame = null;
    if (!enabled || disposed) return;
    if (timer !== null) clear(timer);
    timer = null;
    const retired = synchronize();
    const retiredHidden = retired.some((record) => !!record.saved);
    const time = now();
    const selection = doc.getSelection?.() ?? win?.getSelection?.();
    const plans = [];
    let earliest = Infinity;
    let needsMeasurement = retiredHidden;
    // Read every rectangle first. No turn style is changed during this phase.
    for (const group of groups.values()) {
      const viewport = group.root.getBoundingClientRect();
      const resized = group.width !== null && group.width !== viewport.width;
      group.width = viewport.width;
      for (const round of group.rounds) {
        const parts = round.nodes.map((node) => {
          const record = records.get(node);
          const rect = node.getBoundingClientRect();
          return {
            record, rect, valid: Number.isFinite(rect.height) && rect.height > 0,
            near: rect.bottom >= viewport.top - 800 && rect.top <= viewport.bottom + 800,
            protectedNow: protectedTurn(node, selection),
          };
        });
        // A logical turn is protected as a whole. New/visible/active/focused
        // parts also keep their siblings warm, even when far outside the viewport.
        const hot = parts.some((part) => part.near || part.record.intersecting || part.protectedNow);
        const latest = hot ? time : parts.reduce((latest, part) => Math.max(latest, part.record.hot), round.hot);
        round.hot = latest;
        const refreshing = retiredHidden || parts.some(({ record }) => (resized || record.remeasure) && !!record.saved);
        const eligible = !hot && !refreshing && !group.kept.has(round) && parts.every((part) => part.valid);
        const due = latest + coldTime;
        const skip = eligible && time >= due;
        if (eligible && !skip) earliest = Math.min(earliest, due);
        if (refreshing) needsMeasurement = true;
        for (const { record, rect, valid } of parts) {
          record.hot = latest;
          record.remeasure = false;
          if (!record.saved && valid) { record.height = rect.height; record.width = rect.width; }
          plans.push({ record, skip, height: record.height });
        }
      }
    }
    // All measurements have completed; now commit rendering-only changes.
    for (const record of retired) restore(record);
    for (const { record, skip, height } of plans) {
      if (skip && height > 0) hide(record, height);
      else restore(record);
    }
    if (Number.isFinite(earliest)) timer = later(() => {
      timer = null;
      schedule();
    }, Math.max(1, Math.ceil(earliest - now())));
    if (needsMeasurement) schedule();
  }
  function schedule() {
    if (enabled && !disposed && frame === null) frame = raf(evaluate);
  }
  function stop() {
    mutation?.disconnect();
    resize?.disconnect();
    mutation = undefined;
    resize = undefined;
    if (frame !== null) caf(frame);
    if (timer !== null) clear(timer);
    frame = null;
    timer = null;
    for (const remove of listeners.splice(0)) remove();
    for (const group of groups.values()) {
      group.io?.disconnect();
      group.root.removeEventListener('scroll', schedule);
    }
    for (const record of records.values()) restore(record);
    records.clear();
    groups.clear();
  }
  function start() {
    if (Resize) {
      const activeResize = new Resize((entries) => {
        if (resize !== activeResize || !enabled || disposed) return;
        if (!entries?.length) { schedule(); return; }
        const time = now();
        let wake = false;
        for (const entry of entries) {
          if (groups.has(entry.target)) { wake = true; continue; }
          const record = records.get(entry.target);
          if (!record) continue;
          const box = Array.isArray(entry.borderBoxSize) ? entry.borderBoxSize[0] : entry.borderBoxSize;
          const height = box?.blockSize ?? entry.contentRect?.height;
          const width = box?.inlineSize ?? entry.contentRect?.width;
          const boxKind = box ? 'border' : 'content';
          const priorWidth = record.boxKind === boxKind ? record.observedWidth : record.width;
          const sameWidth = Number.isFinite(width) && width === priorWidth;
          // Content-box widths can differ from the cached border rectangle due
          // to padding. Learn each observer box kind once, not once per frame.
          if (Number.isFinite(width)) { record.boxKind = boxKind; record.observedWidth = width; }
          // Same-width native part resizing needs no global scan, including
          // collapse shrinkage and repeated unchanged observer notifications.
          // The observer supplies its box; never synchronously read layout here.
          if (!record.saved && record.height > 0 && Number.isFinite(height) && height > 0
            && sameWidth) {
            record.height = height;
            touch(record, time);
            continue;
          }
          record.remeasure = !!record.saved;
          wake = true;
        }
        if (wake) schedule();
      });
      resize = activeResize;
    }
    if (Mutation && doc.documentElement) {
      const active = new Mutation((entries) => {
        if (mutation !== active || !enabled || disposed) return;
        const time = now();
        let wake = false;
        for (const entry of entries) {
          const record = containingRecord(entry.target);
          const changed = [...(entry.addedNodes ?? []), ...(entry.removedNodes ?? [])];
          if (record?.saved && entry.type === 'attributes' && entry.attributeName === 'style'
            && entry.target === record.node && record.node.style.cssText === record.ownedStyle) continue;
          // Pure native Markdown updates only refresh warmth. Marker-bearing
          // structure, lifecycle state, and recycled content still need a sweep.
          const ordinary = entry.type === 'characterData'
            || (entry.type === 'childList' && changed.length && !markedSubtree(changed));
          const cosmetic = entry.type === 'attributes' && ['style', 'class'].includes(entry.attributeName);
          if (record && !record.saved && (ordinary || cosmetic)) { touch(record, time); continue; }
          if (!record && !relevantRoot(entry, changed)) continue;
          if (record) {
            touch(record, time);
            record.remeasure = !!record.saved;
          }
          wake = true;
        }
        if (wake) schedule();
      });
      mutation = active;
      mutation.observe(doc.documentElement, {
        childList: true, subtree: true, characterData: true, attributes: true,
        attributeFilter: ['data-conversation-scroll', 'data-turn-id', 'data-conversation-turn', 'data-turn',
          'data-chat-flow', 'data-slot', 'data-chat-flow-kind', 'data-chat-turn', 'data-streaming',
          'data-state', 'data-status', 'aria-busy', 'hidden', 'inert', 'aria-hidden', 'style', 'class'],
      });
    }
    listen(doc, 'focusin', schedule);
    listen(doc, 'focusout', schedule);
    listen(doc, 'selectionchange', schedule);
    listen(win, 'resize', schedule, { passive: true });
    evaluate();
  }
  function update() {
    if (disposed) return;
    const settings = store.getSnapshot() ?? {};
    keepTurns = bounded(settings.turnRecycleKeepTurns, 4, 1, 50);
    coldTime = bounded(settings.turnRecycleMinutes, 5, 0, 120) * 60000;
    const next = settings.turnRecycleEnabled !== false;
    if (!doc) return;
    if (next !== enabled) {
      enabled = next;
      if (enabled) start();
      else stop();
    } else if (enabled) {
      if (frame !== null) caf(frame);
      frame = null;
      evaluate(); // Settings changes restore affected turns synchronously.
    }
  }
  const unsubscribe = store.subscribe(update);
  update();
  return { dispose() {
    if (disposed) return;
    disposed = true;
    enabled = false;
    if (typeof unsubscribe === 'function') unsubscribe();
    stop();
  } };
}

module.exports = { mountTurnRecycle };

},
"./store.js": function(require, module, exports) {
/** Shared, dependency-free settings with conservative legacy migration. */
const STORAGE_KEY = 'dsh-matrix:settings:v1';
const COLLAPSE_STORAGE_KEY = 'dsh-matrix:sidebar-collapse';
const STARTUP_STORAGE_KEY = 'dsh-matrix:startup-sidebar';
const DEFAULTS = Object.freeze({
  sidebarCollapse: 'rail', startupSidebar: 'open',
  cursorEnabled: true, cursorSmoothness: 45, cursorBlink: true, cursorSize: 'medium',
  thinkEnabled: true, thinkAutoExpand: true, thinkAlwaysExpanded: false, thinkMaxLines: 24,
  thinkCollapseDelayMs: 1500, thinkCollapseMs: 180, toolAlwaysExpanded: false,
  smoothScrollEnabled: true, turnRecycleEnabled: true,
  turnRecycleKeepTurns: 4, turnRecycleMinutes: 5,
});
const ENUMS = {
  sidebarCollapse: ['rail', 'hidden'], startupSidebar: ['open', 'collapsed'],
  cursorSize: ['small', 'medium', 'large'],
};
const RANGES = {
  cursorSmoothness: [15, 120], thinkMaxLines: [8, 40],
  thinkCollapseDelayMs: [0, 5000], thinkCollapseMs: [0, 400], turnRecycleKeepTurns: [1, 50], turnRecycleMinutes: [0, 120],
};
function normalizeSettings(raw) {
  const input = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const result = {};
  for (const [key, fallback] of Object.entries(DEFAULTS)) {
    const value = input[key];
    if (ENUMS[key]) result[key] = ENUMS[key].includes(value) ? value : fallback;
    else if (RANGES[key]) {
      const number = typeof value === 'number' ? value : NaN;
      const [low, high] = RANGES[key];
      result[key] = Number.isFinite(number) ? Math.max(low, Math.min(high, Math.round(number))) : fallback;
    } else result[key] = typeof value === 'boolean' ? value : fallback;
  }
  return Object.freeze(result);
}
function createMatrixStore(options = {}) {
  let storage = options.storage;
  let target = options.eventTarget;
  try { if (storage === undefined) storage = globalThis.window?.localStorage; } catch { storage = null; }
  if (target === undefined) target = globalThis.window;
  const listeners = new Set();
  let disposed = false;
  const get = (key) => { try { return storage?.getItem(key) ?? null; } catch { return null; } };
  const put = (key, value) => { try { storage?.setItem(key, value); } catch { /* Session-only when unavailable. */ } };
  const read = () => {
    const legacy = { sidebarCollapse: get(COLLAPSE_STORAGE_KEY), startupSidebar: get(STARTUP_STORAGE_KEY) };
    let saved;
    try { saved = JSON.parse(get(STORAGE_KEY)); } catch { saved = null; }
    const valid = saved && typeof saved === 'object' && !Array.isArray(saved) ? saved : {};
    return normalizeSettings({ ...valid,
      sidebarCollapse: ENUMS.sidebarCollapse.includes(valid.sidebarCollapse) ? valid.sidebarCollapse : legacy.sidebarCollapse,
      startupSidebar: ENUMS.startupSidebar.includes(valid.startupSidebar) ? valid.startupSidebar : legacy.startupSidebar,
    });
  };
  let snapshot = read();
  let railSnapshot = Object.freeze({ mode: snapshot.sidebarCollapse });
  const persist = () => {
    put(STORAGE_KEY, JSON.stringify(snapshot));
    // Keep older Matrix clients usable after a rollback, without deleting their keys.
    put(COLLAPSE_STORAGE_KEY, snapshot.sidebarCollapse);
    put(STARTUP_STORAGE_KEY, snapshot.startupSidebar);
  };
  const publish = (next) => {
    if (disposed || Object.keys(DEFAULTS).every((key) => next[key] === snapshot[key])) return false;
    snapshot = next;
    if (railSnapshot.mode !== next.sidebarCollapse) railSnapshot = Object.freeze({ mode: next.sidebarCollapse });
    for (const listener of [...listeners]) listener();
    return true;
  };
  const subscribe = (listener) => {
    if (disposed) return () => {};
    listeners.add(listener);
    return () => listeners.delete(listener);
  };
  const setSettings = (patch) => {
    if (disposed) return snapshot;
    const update = typeof patch === 'function' ? patch(snapshot) : patch;
    if (publish(normalizeSettings({ ...snapshot, ...update }))) persist();
    return snapshot;
  };
  const onStorage = (event) => {
    if (event.storageArea && event.storageArea !== storage) return;
    if (event.key === null || [STORAGE_KEY, COLLAPSE_STORAGE_KEY, STARTUP_STORAGE_KEY].includes(event.key)) publish(read());
  };
  target?.addEventListener?.('storage', onStorage);
  persist();
  return {
    getSnapshot: () => snapshot, getServerSnapshot: () => snapshot, subscribe, setSettings, set: setSettings,
    railHistory: { getSnapshot: () => railSnapshot, subscribe },
    dispose() {
      if (disposed) return;
      disposed = true;
      target?.removeEventListener?.('storage', onStorage);
      listeners.clear();
    },
  };
}
module.exports = { DEFAULTS, normalizeSettings, createMatrixStore, STORAGE_KEY };

},
"./styles/features.css": function(require, module, exports) {
module.exports = "/* SPDX-License-Identifier: MIT */\n/* Every feature is inert without the Matrix root marker. */\n\nhtml[data-dsh-matrix] .mx-cursor {\n  position: fixed;\n  inset: 0 auto auto 0;\n  width: 2px;\n  height: 1em;\n  z-index: 2147483647;\n  pointer-events: none;\n  user-select: none;\n  border-radius: 1px;\n  background: var(--mx-accent, #c6ffd5);\n  transform: translate3d(0, 0, 0);\n  transform-origin: top left;\n  will-change: transform;\n  opacity: 1;\n  animation: mx-cursor-blink 1s step-end infinite;\n}\n\nhtml[data-dsh-matrix] .mx-cursor[data-moving=\"true\"],\nhtml[data-dsh-matrix] .mx-cursor[data-composing=\"true\"],\nhtml[data-dsh-matrix] .mx-cursor[data-blink=\"false\"],\nhtml[data-dsh-matrix] .mx-cursor.mx-cursor--moving,\nhtml[data-dsh-matrix] .mx-cursor.mx-cursor--composing {\n  animation: none;\n  opacity: 1;\n}\n\n@keyframes mx-cursor-blink {\n  0%, 49.999% { opacity: 1; }\n  50%, 100% { opacity: 0; }\n}\n\n/* Removing the active marker restores the host's original caret cascade. */\nhtml[data-dsh-matrix][data-mx-cursor-active=\"true\"][data-mx-cursor-active=\"true\"] body textarea[data-phase],\nhtml[data-dsh-matrix][data-mx-cursor-active=\"true\"][data-mx-cursor-active=\"true\"] body [data-composer-input],\nhtml[data-dsh-matrix][data-mx-cursor-active=\"true\"][data-mx-cursor-active=\"true\"] body [data-question-key] textarea,\nhtml[data-dsh-matrix][data-mx-cursor-active=\"true\"][data-mx-cursor-active=\"true\"] body [data-question-scroll] textarea {\n  caret-color: transparent !important;\n}\n\n/* Native ReasoningRow body and the pre-open sibling fallback share DSH's\n   typography. No source node is hidden or replaced by the theme. */\nhtml[data-dsh-matrix] [data-mx-think-native=\"1\"],\nhtml[data-dsh-matrix] [data-variant=\"think\"][data-mx-think-native-root=\"1\"] [data-disclosure-header] + *,\nhtml[data-dsh-matrix] [data-variant=\"think\"][data-mx-think-native-root=\"1\"] [data-disclosure-row] + * {\n  max-height: var(--mx-think-max-height, calc(var(--mx-think-max-lines, 24) * (20px + var(--dsh-content-font-delta-secondary, 0px)) + 8px));\n  overflow-x: hidden;\n  overflow-y: auto;\n  overscroll-behavior: contain;\n  scrollbar-width: none;\n  -ms-overflow-style: none;\n  line-height: calc(20px + var(--dsh-content-font-delta-secondary, 0px));\n  -webkit-mask-image: linear-gradient(to bottom, transparent, #000 min(20px, 35%), #000 max(calc(100% - 20px), 65%), transparent);\n  mask-image: linear-gradient(to bottom, transparent, #000 min(20px, 35%), #000 max(calc(100% - 20px), 65%), transparent);\n}\n\nhtml[data-dsh-matrix] [data-mx-think-native=\"1\"] {\n  max-height: var(--mx-think-max-height, calc(var(--mx-think-max-lines, 24) * (20px + var(--dsh-content-font-delta-secondary, 0px)) + 8px)) !important;\n  overflow-x: hidden;\n  overflow-y: auto;\n  overflow-anchor: none;\n  scroll-behavior: auto;\n}\n\nhtml[data-dsh-matrix] [data-mx-think-native=\"1\"]::-webkit-scrollbar {\n  display: none;\n  width: 0;\n  height: 0;\n}\n\nhtml[data-dsh-matrix] [data-mx-think-unbounded=\"1\"] [data-mx-think-native=\"1\"],\nhtml[data-dsh-matrix] [data-mx-think-unbounded=\"1\"] [data-disclosure-header] + *,\nhtml[data-dsh-matrix] [data-mx-think-unbounded=\"1\"] [data-disclosure-row] + * {\n  max-height: none !important;\n  -webkit-mask-image: none !important;\n  mask-image: none !important;\n}\n\n/* A shrinking original body does not need a repeatedly rasterized fade. */\nhtml[data-dsh-matrix] [data-mx-think-collapsing=\"1\"] {\n  -webkit-mask-image: none !important;\n  mask-image: none !important;\n  contain: layout paint;\n}\n\nhtml[data-dsh-matrix] [data-mx-turn-skip=\"1\"] {\n  content-visibility: hidden;\n  box-sizing: border-box;\n  height: var(--mx-turn-h, 1px);\n  contain-intrinsic-size: auto var(--mx-turn-h, 1px);\n  min-height: var(--mx-turn-h, 1px);\n}\n\nhtml[data-dsh-matrix] [data-mx-config-panel] {\n  width: 100%;\n  max-width: 960px;\n  margin: 0 auto;\n  padding: 8px 0 24px;\n  color: var(--dsw-alias-label-primary, #ededed);\n}\n\nhtml[data-dsh-matrix] .mx-config-header {\n  display: flex;\n  align-items: flex-start;\n  justify-content: space-between;\n  flex-wrap: wrap;\n  gap: 16px;\n  margin-bottom: 24px;\n}\n\nhtml[data-dsh-matrix] .mx-config-heading {\n  flex: 1 1 240px;\n  min-width: 0;\n}\n\nhtml[data-dsh-matrix] .mx-config-header h2 {\n  margin: 0 0 8px;\n  font-weight: 650;\n}\n\nhtml[data-dsh-matrix] .mx-config-header p,\nhtml[data-dsh-matrix] .mx-config-copy p {\n  margin: 4px 0 0;\n  color: var(--dsw-alias-label-secondary, #a6a6a6);\n  line-height: 1.6;\n  overflow-wrap: anywhere;\n}\n\nhtml[data-dsh-matrix] .mx-config-group {\n  min-width: 0;\n  margin: 0 0 24px;\n  padding: 4px 16px;\n  border: 1px solid var(--dsw-alias-border-l2, rgba(217, 255, 226, 0.16));\n  border-radius: 10px;\n}\n\nhtml[data-dsh-matrix] .mx-config-group legend {\n  padding: 0 8px;\n  font-weight: 600;\n  color: var(--mx-accent, #c6ffd5);\n}\n\nhtml[data-dsh-matrix] .mx-config-row {\n  display: flex;\n  align-items: center;\n  justify-content: space-between;\n  gap: 20px;\n  padding: 14px 0;\n}\n\nhtml[data-dsh-matrix] .mx-config-row + .mx-config-row {\n  border-top: 1px solid var(--dsw-alias-border-l1, rgba(217, 255, 226, 0.1));\n}\n\nhtml[data-dsh-matrix] .mx-config-copy {\n  flex: 1 1 auto;\n  min-width: 0;\n}\n\nhtml[data-dsh-matrix] .mx-config-label {\n  font-weight: 500;\n}\n\nhtml[data-dsh-matrix] .mx-config-control {\n  display: flex;\n  flex: 0 1 320px;\n  justify-content: flex-end;\n  min-width: 160px;\n}\n\nhtml[data-dsh-matrix] .mx-config-segments {\n  display: inline-flex;\n  align-items: stretch;\n  max-width: 100%;\n  gap: 3px;\n  padding: 3px;\n  border: 1px solid var(--dsw-alias-border-l2, rgba(217, 255, 226, 0.16));\n  border-radius: 999px;\n  background: var(--dsw-alias-bg-layer-2, #0b0b0b);\n}\n\nhtml[data-dsh-matrix] .mx-config-segment {\n  flex: 1 1 auto;\n  min-width: 0;\n  min-height: 30px;\n  padding: 5px 12px;\n  border: 1px solid transparent;\n  border-radius: 999px;\n  background: transparent;\n  color: var(--dsw-alias-label-secondary, #a6a6a6);\n  font: inherit;\n  line-height: 1.4;\n  text-align: center;\n  white-space: normal;\n  cursor: pointer;\n}\n\nhtml[data-dsh-matrix] .mx-config-segment[aria-checked=\"true\"] {\n  border-color: rgba(198, 255, 213, 0.2);\n  background: rgba(198, 255, 213, 0.08);\n  color: var(--mx-accent, #c6ffd5);\n}\n\nhtml[data-dsh-matrix] .mx-config-segment:hover:not(:disabled),\nhtml[data-dsh-matrix] .mx-config-button--secondary:hover:not(:disabled) {\n  border-color: rgba(198, 255, 213, 0.4);\n  color: var(--mx-accent, #c6ffd5);\n}\n\nhtml[data-dsh-matrix] .mx-config-button--secondary {\n  flex: 0 0 auto;\n  min-height: 32px;\n  padding: 5px 12px;\n  border: 1px solid var(--dsw-alias-border-l2, rgba(217, 255, 226, 0.16));\n  border-radius: 6px;\n  background: transparent;\n  color: var(--dsw-alias-label-secondary, #a6a6a6);\n  font: inherit;\n  white-space: nowrap;\n  cursor: pointer;\n}\n\nhtml[data-dsh-matrix] .mx-config-row--disabled {\n  opacity: 0.45;\n}\n\nhtml[data-dsh-matrix] .mx-config :is(button, input):disabled {\n  cursor: not-allowed;\n}\n\nhtml[data-dsh-matrix] .mx-config-range {\n  display: flex;\n  align-items: center;\n  gap: 10px;\n  width: 100%;\n}\n\nhtml[data-dsh-matrix] .mx-config-range input {\n  width: 100%;\n  min-width: 40px;\n  margin: 0;\n  accent-color: var(--mx-accent, #c6ffd5);\n}\n\nhtml[data-dsh-matrix] .mx-config-value {\n  flex: 0 0 auto;\n  min-width: 11ch;\n  text-align: right;\n  font-variant-numeric: tabular-nums;\n  white-space: nowrap;\n}\n\nhtml[data-dsh-matrix] .mx-config-switch {\n  position: relative;\n  flex: 0 0 auto;\n  width: 38px;\n  height: 22px;\n  padding: 2px;\n  border: 1px solid var(--dsw-alias-border-l3, rgba(217, 255, 226, 0.24));\n  border-radius: 999px;\n  background: var(--dsw-alias-bg-layer-3, #0f0f0f);\n  cursor: pointer;\n}\n\nhtml[data-dsh-matrix] .mx-config-switch[aria-checked=\"true\"] {\n  background: var(--mx-accent, #c6ffd5);\n  border-color: var(--mx-accent, #c6ffd5);\n}\n\nhtml[data-dsh-matrix] .mx-config-switch-thumb {\n  display: block;\n  width: 16px;\n  height: 16px;\n  border-radius: 50%;\n  background: var(--dsw-alias-label-secondary, #a6a6a6);\n  transform: translateX(0);\n}\n\nhtml[data-dsh-matrix] .mx-config-switch[aria-checked=\"true\"] .mx-config-switch-thumb {\n  background: var(--dsw-alias-bg-base, #040405);\n  transform: translateX(16px);\n}\n\nhtml[data-dsh-matrix] .mx-config :is(button, input):focus-visible {\n  outline: 2px solid var(--mx-accent, #c6ffd5);\n  outline-offset: 3px;\n}\n\n@media (max-width: 640px) {\n  html[data-dsh-matrix] .mx-config-row {\n    align-items: flex-start;\n    flex-wrap: wrap;\n    gap: 12px;\n  }\n\n  html[data-dsh-matrix] .mx-config-copy {\n    flex-basis: 100%;\n  }\n\n  html[data-dsh-matrix] .mx-config-control {\n    flex-basis: 100%;\n    justify-content: flex-start;\n  }\n}\n\n/* Caret blinking is an input cue, independently controlled by cursorBlink.\n   Reduced-motion preferences must not silently override that explicit choice. */\n";
},
"./styles/matrix.css": function(require, module, exports) {
module.exports = "/* ============================================================================\n * Matrix — flat near-black glass for DeepSeek Harness.\n *\n * Every rule is gated on `html[data-dsh-matrix]`, the marker the client half\n * sets while the plugin is applied. Removing the marker restores the stock UI.\n *\n * Ground #040405 · text neutral · accent #C6FFD5 (icons + active controls) ·\n * foreground #D9FFE2 (hairlines and layout strokes).\n *\n * The layout follows the Claude-style chrome: the sidebar is flush with the\n * window edges, the Windows caption row belongs to the canvas, the session\n * header is a flat band, and the composer is the only raised card. The only\n * borrowed Aqua material is the frosted pane (blur + translucent fill + grain).\n * ========================================================================== */\n\nhtml[data-dsh-matrix] {\n  --mx-ground: #040405;\n  --mx-ink: #ededed;\n  --mx-accent: #c6ffd5;\n  --mx-muted: #6e6e6e;\n  --mx-line: rgba(217, 255, 226, 0.18);\n  --mx-line-soft: rgba(217, 255, 226, 0.12);\n  --mx-line-strong: rgba(217, 255, 226, 0.3);\n  --mx-pane: rgba(34, 34, 34, 0.55);\n  --mx-pane-lift: #141414;\n  --mx-radius: 10px;\n  --mx-blur: 20px;\n\n  /* A neutral grain gives the frosted panes a surface on a flat black canvas.\n     It is monochrome and carries no gradient. */\n  --mx-noise: url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='180' height='180'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.8' numOctaves='2' stitchTiles='stitch'/%3E%3CfeColorMatrix type='saturate' values='0'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)' opacity='0.10'/%3E%3C/svg%3E\");\n\n  /* Compact radius scale: panes 10, menus 8, controls 4–6. */\n  --dsw-radius-xs: 2px;\n  --dsw-radius-sm: 4px;\n  --dsw-radius-md: 6px;\n  --dsw-radius-lg: 8px;\n  --dsw-radius-xl: 10px;\n  --dsw-radius-panel: 12px;\n  --dsw-corner-shape: round;\n\n  /* Focus and syntax accents. */\n  --dsw-focus-ring-color: #c6ffd5;\n  --shiki-foreground: #ededed;\n  --shiki-background: #070707;\n  --shiki-token-constant: #c6ffd5;\n  --shiki-token-string: #b9b9b9;\n  --shiki-token-comment: #666666;\n  --shiki-token-keyword: #c6ffd5;\n  --shiki-token-parameter: #cfcfcf;\n  --shiki-token-function: #ededed;\n  --shiki-token-string-expression: #a9d8b7;\n  --shiki-token-punctuation: #8a8a8a;\n  --shiki-token-link: #c6ffd5;\n\n  background: var(--mx-ground);\n  color-scheme: dark;\n}\n\nhtml[data-dsh-matrix],\nhtml[data-dsh-matrix] body {\n  background: var(--mx-ground);\n  background-image: none;\n}\n\n/* ---------- Canvas -------------------------------------------------------\n * The frame, conversation root and center column carry the ground. The flat\n * fill is deliberate: no ambient wash, grid or gradient. ------------------- */\nhtml[data-dsh-matrix] [class$='_frame'],\nhtml[data-dsh-matrix] [class*='_centerCol'] {\n  background: var(--mx-ground);\n}\n\nhtml[data-dsh-matrix] [class*='_centerCol'] {\n  border-radius: 0;\n}\n\nhtml[data-dsh-matrix] [data-phase][class*='_root'],\nhtml[data-dsh-matrix] [data-conversation-content] {\n  background: transparent;\n}\n\n/* ---------- Windows caption row -----------------------------------------\n * The 40px row has no fill of its own: the frame and both columns paint the\n * ground straight through it, and the sidebar hairline continues to the top\n * edge. The window buttons sit on that ground. ----------------------------- */\nhtml[data-windows-titlebar][data-dsh-matrix] [class$='_frame'] {\n  --dsh-windows-content-radius: 0px;\n  background: var(--mx-ground) !important;\n}\n\nhtml[data-windows-titlebar][data-dsh-matrix] [class$='_frame']::before {\n  background: transparent !important;\n}\n\nhtml[data-windows-titlebar][data-dsh-matrix] [class$='_sidebarCol'] {\n  box-shadow: 0 calc(-1 * var(--dsh-windows-titlebar-height)) 0 0 var(--mx-pane-lift);\n}\n\nhtml[data-windows-titlebar][data-dsh-matrix] [class$='_frame'] > [data-side='sidebar']::before {\n  content: '';\n  position: absolute;\n  left: 3px;\n  bottom: 100%;\n  height: var(--dsh-windows-titlebar-height);\n  border-left: 1px solid var(--mx-line);\n  pointer-events: none;\n}\n\n/* ---------- Sidebar ------------------------------------------------------\n * Flush with the window on all sides, a single hairline on the right, and the\n * frosted pane over the flat ground. --------------------------------------- */\nhtml[data-dsh-matrix] [class$='_sidebarCol'] {\n  position: relative;\n  z-index: 2;\n  margin: 0;\n  border-right: 1px solid var(--mx-line);\n  border-radius: 0;\n  background: transparent;\n  box-shadow: none;\n  overflow: hidden;\n}\n\n/* Frost lives on a pseudo element: a backdrop-filter on the column itself\n * would become the containing block of the fixed sidebar toggle and move it\n * into the logo row (and clip it to nothing when the rail collapses). */\nhtml[data-dsh-matrix] [class$='_sidebarCol']::before {\n  content: '';\n  position: absolute;\n  inset: 0;\n  z-index: 0;\n  background-color: var(--mx-pane);\n  background-image: var(--mx-noise);\n  background-size: 180px 180px;\n  backdrop-filter: blur(var(--mx-blur)) saturate(100%);\n  pointer-events: none;\n}\n\nhtml[data-dsh-matrix] [class$='_sidebarCol'] > [data-slot='sidebar'] > [class*='_root'] {\n  position: relative;\n  z-index: 1;\n  width: 100% !important;\n  background: transparent;\n}\n\n/* Remove the session list's bottom scroll fade so the dock hairline stays single. */\nhtml[data-dsh-matrix] [class$='_sidebarCol'] [class*='_fade'],\nhtml[data-dsh-matrix] [class$='_sidebarCol'] [class*='_scrollFade'] {\n  display: none !important;\n  background: none !important;\n}\n\nhtml[data-dsh-matrix] [class$='_sidebarCol'] [class*='_fade']::before,\nhtml[data-dsh-matrix] [class$='_sidebarCol'] [class*='_fade']::after,\nhtml[data-dsh-matrix] [class$='_sidebarCol'] [class*='_scrollFade']::before,\nhtml[data-dsh-matrix] [class$='_sidebarCol'] [class*='_scrollFade']::after {\n  content: none !important;\n  background: none !important;\n}\n\n/* Icons carry the accent; labels stay neutral. */\nhtml[data-dsh-matrix] [class$='_sidebarCol'] button svg {\n  color: var(--mx-accent);\n}\n\nhtml[data-dsh-matrix] button[class*='_newSession'] {\n  color: var(--mx-ink);\n  border: 1px solid var(--mx-line-soft);\n  border-radius: 6px;\n  background: transparent;\n  box-shadow: none;\n}\n\nhtml[data-dsh-matrix] button[class*='_newSession']:hover:not(:disabled) {\n  border-color: var(--mx-line);\n  background: rgba(217, 255, 226, 0.05);\n}\n\nhtml[data-dsh-matrix] [class$='_sidebarCol'] [class*='_logoRow'] {\n  height: 0 !important;\n  min-height: 0 !important;\n  margin: 0 !important;\n  padding: 0 !important;\n  border-bottom-color: var(--mx-line-soft);\n  overflow: visible !important;\n}\n\nhtml[data-dsh-matrix] [class$='_sidebarCol'] [class*='_logoRow'] button[class*='_brand'] {\n  display: none !important;\n}\n\n/* Brand + three-dot trigger in the account footer. The dock lives on the\n * sidebar column rather than the account row, so signing in and re-rendering\n * the account launcher cannot cover it. Keep the menu anchor visible so CSS\n * anchor positioning renders the portaled menu, while hiding only the original\n * launcher button and keeping update indicators clickable above the dock. */\nhtml[data-dsh-matrix] [class$='_frame']:not([data-sidebar-collapsed]) > [class$='_sidebarCol'] [class*='_triggerRow'] {\n  position: relative !important;\n  min-height: 44px !important;\n}\n\nhtml[data-dsh-matrix] [class$='_frame']:not([data-sidebar-collapsed]) > [class$='_sidebarCol'] [class*='_triggerRow']:has(button[class*='_indicator']) {\n  min-height: 0 !important;\n  padding: 4px 6px 42px !important;\n}\n\nhtml[data-dsh-matrix] [class$='_frame']:not([data-sidebar-collapsed]) > [class$='_sidebarCol'] [class*='_triggerRow'] [data-slot='settings.launcher'] > * {\n  position: absolute !important;\n  left: 0 !important;\n  right: 0 !important;\n  bottom: -10px !important;\n  height: 44px !important;\n  margin: 0 !important;\n  pointer-events: none !important;\n}\n\nhtml[data-dsh-matrix] [class$='_frame']:not([data-sidebar-collapsed]) > [class$='_sidebarCol'] [class*='_triggerRow'] [class*='_anchor'] {\n  visibility: visible !important;\n  display: block !important;\n  height: 44px !important;\n  pointer-events: none !important;\n}\n\nhtml[data-dsh-matrix] [class$='_frame']:not([data-sidebar-collapsed]) > [class$='_sidebarCol'] [class*='_triggerRow'] > button:not([class*='_indicator']),\nhtml[data-dsh-matrix] [class$='_frame']:not([data-sidebar-collapsed]) > [class$='_sidebarCol'] [class*='_triggerRow'] [data-slot='settings.launcher'] button,\nhtml[data-dsh-matrix] [class$='_frame']:not([data-sidebar-collapsed]) > [class$='_sidebarCol'] [class*='_triggerRow'] button[aria-haspopup='menu'],\nhtml[data-dsh-matrix] [class$='_frame']:not([data-sidebar-collapsed]) > [class$='_sidebarCol'] [class*='_triggerRow'] button[aria-haspopup='dialog'] {\n  opacity: 0 !important;\n  pointer-events: none !important;\n}\n\nhtml[data-dsh-matrix] [class$='_frame']:not([data-sidebar-collapsed]) > [class$='_sidebarCol'] [class*='_triggerRow'] button[class*='_indicator'] {\n  position: relative !important;\n  z-index: 35 !important;\n  visibility: visible !important;\n  opacity: 1 !important;\n  pointer-events: auto !important;\n}\n\nhtml[data-dsh-matrix] [data-dsh-brand-dock] {\n  position: absolute;\n  left: 0;\n  right: 0;\n  bottom: 0;\n  z-index: 30;\n  display: flex;\n  align-items: center;\n  justify-content: space-between;\n  height: 44px;\n  min-width: 0;\n  padding: 0 14px;\n  border-top: 1px solid var(--mx-line-soft);\n  background-color: #1d1d1e;\n  background-image: var(--mx-noise);\n  background-size: 180px;\n  cursor: pointer;\n}\n\nhtml[data-dsh-matrix] [data-dsh-brand-dock]:hover {\n  background-color: #252526;\n}\n\nhtml[data-dsh-matrix] [data-dsh-brand-visual] {\n  display: flex;\n  align-items: center;\n  min-width: 0;\n  overflow: hidden;\n  pointer-events: none;\n}\n\nhtml[data-dsh-matrix] [data-dsh-brand-visual] svg {\n  color: var(--mx-accent);\n}\n\nhtml[data-dsh-matrix] [data-dsh-brand-visual] [class*='_brandIdentity'] {\n  display: flex;\n  align-items: center;\n  gap: 8px;\n  min-width: 0;\n}\n\nhtml[data-dsh-matrix] [data-dsh-account-dots] {\n  width: 28px;\n  height: 28px;\n  padding: 0;\n  display: grid;\n  place-items: center;\n  flex: none;\n  color: var(--mx-accent);\n  background: transparent;\n  border: 0;\n  border-radius: 0;\n  outline: none;\n  cursor: pointer;\n}\n\nhtml[data-dsh-matrix] [data-dsh-account-dots]:focus,\nhtml[data-dsh-matrix] [data-dsh-account-dots]:focus-visible {\n  outline: none;\n}\n\nhtml[data-dsh-matrix] [data-dsh-account-dots]::before {\n  content: '';\n  width: 4px;\n  height: 4px;\n  border-radius: 50%;\n  background: var(--mx-accent);\n  box-shadow:\n    8px 0 0 var(--mx-accent),\n    -8px 0 0 var(--mx-accent);\n}\n\nhtml[data-dsh-matrix] [data-sidebar-collapsed] [data-dsh-brand-dock] {\n  display: none !important;\n}\n\n/* ---------- Session header ----------------------------------------------\n * A flat band on the canvas: no card, no blur, one hairline underneath. ---- */\nhtml[data-dsh-matrix] [data-phase][class*='_root'] [data-slot='conversation.header'] > header {\n  margin: 0;\n  border-radius: 0;\n  background: transparent;\n  box-shadow: none;\n  backdrop-filter: none;\n}\n\nhtml[data-dsh-matrix] [data-phase][class*='_root'] [data-slot='conversation.header'] > header:not([class*='headerBlank']) {\n  border-bottom: 1px solid var(--mx-line-soft);\n}\n\nhtml[data-dsh-matrix] [data-phase][class*='_root'] [data-slot='conversation.header'] > header button svg {\n  color: var(--mx-accent);\n}\n\n/* New-session hero: keep the workspace row and the composer, drop the\n * decorative brand headline (fish, title and preview badge). */\nhtml[data-dsh-matrix] [class*='_composerHero'] > [class*='_root']:has([class*='_headline']) {\n  display: none !important;\n}\n\n/* ---------- Composer -----------------------------------------------------\n * The one raised pane: flat translucent fill, frosted grain, a foreground\n * hairline and a compact 10px radius. The sticky seat's gradient is removed. */\nhtml[data-dsh-matrix] [class*='_composerSeat'] {\n  background: none !important;\n}\n\nhtml[data-dsh-matrix] [data-composer-card] {\n  position: relative;\n  isolation: isolate;\n  z-index: 1;\n  background: transparent;\n  border: 1px dashed rgba(217, 255, 226, 0.28);\n  border-radius: var(--mx-radius);\n  box-shadow: none;\n  /* The command, slash and reference menus are anchored inside the card's\n     overlay seat and open above it; the card stays unclipped. */\n  overflow: visible;\n}\n\n/* Frost and grain live on a pseudo element. A backdrop-filter on the card\n * itself would re-composite whenever the send button is hovered, making the\n * composer and the chat below it visibly jitter. */\nhtml[data-dsh-matrix] [data-composer-card]::before {\n  content: '';\n  position: absolute;\n  inset: 0;\n  z-index: -1;\n  border-radius: inherit;\n  background-color: rgba(16, 16, 16, 0.60);\n  background-image: var(--mx-noise);\n  background-size: 180px 180px;\n  backdrop-filter: blur(22px) saturate(100%);\n  pointer-events: none;\n}\n\nhtml[data-dsh-matrix] [data-composer-card]:focus-within {\n  border-color: rgba(198, 255, 213, 0.55);\n  box-shadow: none;\n}\n\nhtml[data-dsh-matrix] [data-composer-card][class*='cardWorkspaceTrigger']::after {\n  display: none;\n}\n\nhtml[data-dsh-matrix] [data-composer-card][class*='cardWorkspaceTrigger']:hover {\n  border-color: rgba(198, 255, 213, 0.45);\n}\n\nhtml[data-dsh-matrix] [data-composer-card] [class*='_placeholder'] {\n  color: var(--mx-muted);\n}\n\nhtml[data-dsh-matrix] [data-composer-card] [class*='_input'] {\n  caret-color: var(--mx-accent);\n}\n\nhtml[data-dsh-matrix] [data-composer-card] button svg {\n  color: var(--mx-accent);\n}\n\nhtml[data-dsh-matrix] [data-composer-card] [class*='_add'] {\n  color: var(--mx-accent);\n  background: transparent;\n  box-shadow: none;\n}\n\nhtml[data-dsh-matrix] [data-composer-card] [class*='_add']:hover:not(:disabled) {\n  background: rgba(217, 255, 226, 0.06);\n}\n\nhtml[data-dsh-matrix] [data-composer-card] [class*='_primary'] {\n  color: #080808;\n  background: var(--mx-accent);\n  box-shadow: none;\n  transform: none;\n  transition: none;\n}\n\nhtml[data-dsh-matrix] [data-composer-card] [class*='_primary']:hover:not(:disabled) {\n  background: #d9ffe2;\n}\n\nhtml[data-dsh-matrix] [data-composer-card] [class*='_primary'] svg {\n  color: #080808;\n}\n\n/* ---------- Overlays -----------------------------------------------------\n * Flat menu and dialog fills with the same foreground hairline. ------------ */\nhtml[data-dsh-matrix] [role='menu'],\nhtml[data-dsh-matrix] [role='dialog'],\nhtml[data-dsh-matrix] [data-menu-material] {\n  border: 1px solid var(--mx-line-soft);\n  border-radius: var(--dsw-radius-lg);\n  box-shadow: 0 10px 30px rgba(0, 0, 0, 0.55);\n}\n\nhtml[data-dsh-matrix] ::selection {\n  color: #080808;\n  background: rgba(198, 255, 213, 0.28);\n}\n\nhtml[data-dsh-matrix] :focus-visible {\n  outline-color: var(--mx-accent);\n}\n\n/* ---------- Collapsed icon rail (Windows desktop) -------------------------\n * Stock Windows collapses the sidebar to nothing (frame column 0px). With\n * data-dsh-sidebar-collapse='rail' the sidebar column keeps a 56px strip: it\n * overlaps the empty first column and the centre column steps aside. 'hidden'\n * adds no rule at all, so it is the stock behaviour. ----------------------- */\nhtml[data-windows-titlebar][data-dsh-matrix][data-dsh-sidebar-collapse='rail'] [class$='_frame'][data-sidebar-collapsed]:not([data-sidebar-drawer]) > [class$='_sidebarCol'] {\n  box-sizing: border-box;\n  width: 56px;\n  justify-self: start;\n}\n\nhtml[data-windows-titlebar][data-dsh-matrix][data-dsh-sidebar-collapse='rail'] [class$='_frame'][data-sidebar-collapsed]:not([data-sidebar-drawer]) > [class*='_centerCol'] {\n  margin-left: 56px;\n}\n\nhtml[data-windows-titlebar][data-dsh-matrix][data-dsh-sidebar-collapse='rail'] [data-sidebar-collapsed]:not([data-sidebar-drawer]) [class$='_sidebarCol'] > [data-slot='sidebar'] > [class*='_root'] {\n  position: relative;\n  padding: 8px 10px 6px !important;\n}\n\n/* Matrix owns the rail history entry. The stock session-search control is\n * intentionally inert in a collapsed rail, whether Better Workspace is present\n * or not. */\nhtml[data-windows-titlebar][data-dsh-matrix][data-dsh-sidebar-collapse='rail'] [data-sidebar-collapsed]:not([data-sidebar-drawer]) [class*='_regionArea'] :is(\n  button[aria-keyshortcuts*='session.search'],\n  button[aria-label*='搜索'],\n  button[aria-label*='search' i]\n) {\n  display: none !important;\n}\n\n/* The collapsed-rail workspace-add control is redundant with the history flyout,\n * regardless of which workspace browser provides it. */\nhtml[data-windows-titlebar][data-dsh-matrix][data-dsh-sidebar-collapse='rail'] [data-sidebar-collapsed]:not([data-sidebar-drawer]) [class*='_regionArea'] :is(\n  button[aria-keyshortcuts*='workspace.add'],\n  button[aria-label*='添加工作区'],\n  button[aria-label*='add workspace' i]\n) {\n  display: none !important;\n}\n\n/* New session leaves the caption row and joins the rail. */\nhtml[data-windows-titlebar][data-dsh-matrix][data-dsh-sidebar-collapse='rail'] [data-sidebar-collapsed]:not([data-sidebar-drawer]) [class$='_sidebarCol'] button[class*='_newSession'] {\n  position: static !important;\n  flex: none;\n  align-self: flex-start;\n  width: 36px !important;\n  height: 36px !important;\n  margin: 0 0 12px !important;\n  border: 1px solid var(--mx-line-soft) !important;\n  border-radius: 6px !important;\n}\n\nhtml[data-windows-titlebar][data-dsh-matrix][data-dsh-sidebar-collapse='rail'] [data-sidebar-collapsed]:not([data-sidebar-drawer]) [class$='_sidebarCol'] [class*='_panelList'],\nhtml[data-windows-titlebar][data-dsh-matrix][data-dsh-sidebar-collapse='rail'] [data-sidebar-collapsed]:not([data-sidebar-drawer]) [class$='_sidebarCol'] [class*='_regionArea'] {\n  display: flex !important;\n}\n\n/* In the rail the real launcher is the gear and keeps its native menu anchor. */\nhtml[data-windows-titlebar][data-dsh-matrix][data-dsh-sidebar-collapse='rail'] [data-sidebar-collapsed]:not([data-sidebar-drawer]) [class$='_sidebarCol'] [class*='_footArea'] {\n  display: flex !important;\n}\n\nhtml[data-windows-titlebar][data-dsh-matrix][data-dsh-sidebar-collapse='rail'] [data-sidebar-collapsed]:not([data-sidebar-drawer]) [class$='_sidebarCol'] [class*='_triggerRow'][class*='_railRow'] {\n  justify-content: center;\n  margin-block: 4px 0;\n}\n\nhtml[data-dsh-matrix] [data-dsh-rail-history] {\n  display: none;\n}\n\nhtml[data-windows-titlebar][data-dsh-matrix][data-dsh-sidebar-collapse='rail'] [data-sidebar-collapsed]:not([data-sidebar-drawer]) [data-dsh-rail-history] {\n  display: block;\n  flex: none;\n}\n\nhtml[data-windows-titlebar][data-dsh-matrix][data-dsh-sidebar-collapse='rail'] [data-sidebar-collapsed]:not([data-sidebar-drawer]) [data-dsh-rail-history-button] {\n  margin: 0;\n}\n\nhtml[data-windows-titlebar][data-dsh-matrix][data-dsh-sidebar-collapse='rail'] [data-sidebar-collapsed]:not([data-sidebar-drawer]) [class$='_sidebarCol'] :is([data-dsh-rail-history-button], [class*='_triggerRow'] button[class*='_trigger'][aria-haspopup]:not([hidden] *, [class*='_notifications'] *)) {\n  display: grid;\n  place-items: center;\n  box-sizing: border-box;\n  width: 36px;\n  height: 36px;\n  margin: 0;\n  padding: 0;\n  border: 0;\n  border-radius: 6px;\n  color: var(--mx-accent);\n  background: transparent;\n  cursor: pointer;\n  -webkit-app-region: no-drag;\n}\n\nhtml[data-windows-titlebar][data-dsh-matrix][data-dsh-sidebar-collapse='rail'] [data-sidebar-collapsed]:not([data-sidebar-drawer]) [class$='_sidebarCol'] :is([data-dsh-rail-history-button], [class*='_triggerRow'] button[class*='_trigger'][aria-haspopup]:not([hidden] *, [class*='_notifications'] *)):hover {\n  background: var(--dsw-alias-interactive-bg-hover-accent);\n}\n\nhtml[data-windows-titlebar][data-dsh-matrix][data-dsh-sidebar-collapse='rail'] [data-sidebar-collapsed]:not([data-sidebar-drawer]) [class$='_sidebarCol'] [class*='_triggerRow'] button[class*='_trigger'][aria-haspopup]:not([hidden] *, [class*='_notifications'] *) > * {\n  display: none;\n}\n\nhtml[data-windows-titlebar][data-dsh-matrix][data-dsh-sidebar-collapse='rail'] [data-sidebar-collapsed]:not([data-sidebar-drawer]) [class$='_sidebarCol'] [class*='_triggerRow'] button[class*='_trigger'][aria-haspopup]:not([hidden] *, [class*='_notifications'] *)::before {\n  content: '';\n  width: 18px;\n  height: 18px;\n  background: currentColor;\n  -webkit-mask: url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z'/%3E%3Ccircle cx='12' cy='12' r='3'/%3E%3C/svg%3E\") center / contain no-repeat;\n  mask: url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z'/%3E%3Ccircle cx='12' cy='12' r='3'/%3E%3C/svg%3E\") center / contain no-repeat;\n}\n\nhtml[data-dsh-matrix] > body > [data-dsh-rail-history-panel] {\n  display: none;\n}\n\n/* Stay in the normal stacking order so Better Workspace's menus and dialogs\n * can render above this body portal. The rail itself is 56px wide. */\nhtml[data-windows-titlebar][data-dsh-matrix][data-dsh-sidebar-collapse='rail']:has([class$='_frame'][data-sidebar-collapsed]:not([data-sidebar-drawer])) > body > [data-dsh-rail-history-panel] {\n  --mx-history-gap: 8px;\n  position: fixed;\n  z-index: 40;\n  display: block;\n  inset: auto;\n  top: var(--mx-history-top, 8px);\n  left: var(--mx-history-left, 64px);\n  box-sizing: border-box;\n  width: var(--mx-history-width, min(380px, calc(100vw - 72px)));\n  height: var(--mx-history-height, min(720px, calc(100dvh - 16px)));\n  max-height: none;\n  margin: 0;\n  padding: 12px;\n  overflow: auto;\n  overscroll-behavior: contain;\n  color: var(--mx-ink);\n  background: #141414;\n  -webkit-app-region: no-drag;\n}\n\nhtml[data-dsh-matrix] [data-dsh-rail-history-panel]:has(> [data-dsh-rail-better-workspace]) {\n  padding: 0;\n  overflow: hidden;\n}\n\nhtml[data-dsh-matrix] [data-dsh-rail-better-workspace] {\n  width: 100%;\n  height: 100%;\n  min-height: 0;\n}\n\nhtml[data-dsh-matrix] [data-dsh-rail-better-workspace] .bw-root {\n  min-height: 0;\n}\n\nhtml[data-dsh-matrix] [data-dsh-rail-history-heading] {\n  margin: 2px 2px 10px;\n  font-weight: 600;\n}\n\nhtml[data-dsh-matrix] [data-dsh-rail-search] {\n  position: sticky;\n  z-index: 1;\n  top: -12px;\n  display: flex;\n  gap: 6px;\n  margin-bottom: 4px;\n  padding: 4px 2px 8px;\n  background: #141414;\n}\n\nhtml[data-dsh-matrix] [data-dsh-rail-search] :is(input, button) {\n  box-sizing: border-box;\n  padding: 7px 8px;\n  border: 1px solid var(--mx-line-soft);\n  border-radius: 6px;\n  color: inherit;\n  background: var(--mx-ground);\n  font: inherit;\n}\n\nhtml[data-dsh-matrix] [data-dsh-rail-search] input {\n  flex: 1;\n  min-width: 0;\n}\n\nhtml[data-dsh-matrix] [data-dsh-rail-search] button {\n  cursor: pointer;\n}\n\nhtml[data-dsh-matrix] [data-dsh-rail-search] :focus-visible {\n  outline: 1px solid var(--mx-accent);\n  outline-offset: -1px;\n}\n\nhtml[data-dsh-matrix] [data-dsh-rail-history-panel] details + details,\nhtml[data-dsh-matrix] [data-dsh-rail-match-group] + [data-dsh-rail-match-group] {\n  margin-top: 4px;\n  border-top: 1px solid var(--mx-line-soft);\n}\n\nhtml[data-dsh-matrix] [data-dsh-rail-match-group] h3 {\n  margin: 0;\n  padding: 7px 8px;\n  overflow-wrap: anywhere;\n  font: inherit;\n  font-weight: 600;\n}\n\nhtml[data-dsh-matrix] [data-dsh-rail-history-panel] summary,\nhtml[data-dsh-matrix] [data-dsh-rail-history-item] {\n  overflow: hidden;\n  padding: 7px 8px;\n  border-radius: 6px;\n  text-overflow: ellipsis;\n  white-space: nowrap;\n  cursor: pointer;\n}\n\nhtml[data-dsh-matrix] [data-dsh-rail-history-item] {\n  display: block;\n  width: calc(100% - 12px);\n  margin-left: 12px;\n  border: 0;\n  color: inherit;\n  background: transparent;\n  font: inherit;\n  text-align: start;\n}\n\nhtml[data-dsh-matrix] [data-dsh-rail-history-panel] summary:hover,\nhtml[data-dsh-matrix] [data-dsh-rail-history-item]:hover:not(:disabled),\nhtml[data-dsh-matrix] [data-dsh-rail-history-item][aria-current='true'] {\n  background: var(--dsw-alias-interactive-bg-hover-accent);\n}\n\nhtml[data-dsh-matrix] [data-dsh-rail-open-workspace] {\n  color: var(--mx-accent);\n}\n\n/* ---------- Settings row: sidebar collapse behaviour ---------------------- */\nhtml[data-dsh-matrix] [data-dsh-collapse-row] {\n  display: flex;\n  flex-direction: column;\n  gap: 8px;\n  padding: 16px 0;\n  border-bottom: 0.5px solid var(--dsw-alias-border-l2);\n}\n\nhtml[data-dsh-matrix] [data-dsh-collapse-description] {\n  color: var(--dsw-alias-label-tertiary);\n}\n\nhtml[data-dsh-matrix] [data-dsh-collapse-options] {\n  display: flex;\n  gap: 8px;\n}\n\nhtml[data-dsh-matrix] [data-dsh-collapse-option] {\n  flex: 1;\n  box-sizing: border-box;\n  padding: 14px 16px;\n  border: 0.5px solid var(--dsw-alias-border-l4);\n  border-radius: var(--dsw-radius-xl);\n  background: transparent;\n  color: var(--dsw-alias-label-primary);\n  font: inherit;\n  cursor: pointer;\n}\n\nhtml[data-dsh-matrix] [data-dsh-collapse-option]:hover {\n  background: var(--dsw-alias-interactive-bg-hover);\n}\n\nhtml[data-dsh-matrix] [data-dsh-collapse-option][aria-pressed='true'] {\n  border-color: var(--mx-accent);\n  background: var(--dsw-alias-bg-module-platform);\n}\n";
},
"./tokens.js": function(require, module, exports) {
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


module.exports = { TOKENS, MATRIX_TOKENS: TOKENS, both };

}
    };
    return (function createRuntime(hostRequire, modules) {
  const cache = Object.create(null);
  const owns = (object, key) => Object.prototype.hasOwnProperty.call(object, key);
  function load(request, parent = './index.js') {
    if (!request.startsWith('.')) return hostRequire(request);
    const parts = parent.split('/').slice(0, -1);
    for (const part of request.split('/')) {
      if (!part || part === '.') continue;
      if (part === '..') {
        if (parts.length <= 1) throw new Error('Module escapes source root: ' + request);
        parts.pop();
      } else parts.push(part);
    }
    const resolved = parts.join('/');
    const id = [resolved, resolved + '.js', resolved + '/index.js'].find((candidate) => owns(modules, candidate));
    if (!id) throw new Error('Unknown local module: ' + request + ' from ' + parent);
    if (owns(cache, id)) return cache[id].exports;
    const module = { exports: {} };
    cache[id] = module;
    try { modules[id]((name) => load(name, id), module, module.exports); }
    catch (error) { delete cache[id]; throw error; }
    return module.exports;
  }
  const exports = load('./index.js');
  Object.defineProperty(exports, Symbol.toStringTag, { value: 'Module' });
  return exports;
})(hostRequire, modules);
  }
});
