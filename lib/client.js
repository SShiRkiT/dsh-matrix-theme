window.__ModuleLoader__.load({
  id: "dsh-matrix-theme",
  factory: (require) => {
    var module = { exports: {} };
    var exports = module.exports;
    Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });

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
const CSS = "/* ============================================================================\n * Matrix — flat near-black glass for DeepSeek Harness.\n *\n * Every rule is gated on `html[data-dsh-matrix]`, the marker the client half\n * sets while the plugin is applied. Removing the marker restores the stock UI.\n *\n * Ground #040405 · text neutral · accent #C6FFD5 (icons + active controls) ·\n * foreground #D9FFE2 (hairlines and layout strokes).\n *\n * The layout follows the Claude-style chrome: the sidebar is flush with the\n * window edges, the Windows caption row belongs to the canvas, the session\n * header is a flat band, and the composer is the only raised card. The only\n * borrowed Aqua material is the frosted pane (blur + translucent fill + grain).\n * ========================================================================== */\n\nhtml[data-dsh-matrix] {\n  --mx-ground: #040405;\n  --mx-ink: #ededed;\n  --mx-accent: #c6ffd5;\n  --mx-muted: #6e6e6e;\n  --mx-line: rgba(217, 255, 226, 0.18);\n  --mx-line-soft: rgba(217, 255, 226, 0.12);\n  --mx-line-strong: rgba(217, 255, 226, 0.3);\n  --mx-pane: rgba(34, 34, 34, 0.55);\n  --mx-pane-lift: #141414;\n  --mx-radius: 10px;\n  --mx-blur: 20px;\n\n  /* A neutral grain gives the frosted panes a surface on a flat black canvas.\n     It is monochrome and carries no gradient. */\n  --mx-noise: url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='180' height='180'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.8' numOctaves='2' stitchTiles='stitch'/%3E%3CfeColorMatrix type='saturate' values='0'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)' opacity='0.10'/%3E%3C/svg%3E\");\n\n  /* Compact radius scale: panes 10, menus 8, controls 4–6. */\n  --dsw-radius-xs: 2px;\n  --dsw-radius-sm: 4px;\n  --dsw-radius-md: 6px;\n  --dsw-radius-lg: 8px;\n  --dsw-radius-xl: 10px;\n  --dsw-radius-panel: 12px;\n  --dsw-corner-shape: round;\n\n  /* Focus and syntax accents. */\n  --dsw-focus-ring-color: #c6ffd5;\n  --shiki-foreground: #ededed;\n  --shiki-background: #070707;\n  --shiki-token-constant: #c6ffd5;\n  --shiki-token-string: #b9b9b9;\n  --shiki-token-comment: #666666;\n  --shiki-token-keyword: #c6ffd5;\n  --shiki-token-parameter: #cfcfcf;\n  --shiki-token-function: #ededed;\n  --shiki-token-string-expression: #a9d8b7;\n  --shiki-token-punctuation: #8a8a8a;\n  --shiki-token-link: #c6ffd5;\n\n  background: var(--mx-ground);\n  color-scheme: dark;\n}\n\nhtml[data-dsh-matrix],\nhtml[data-dsh-matrix] body {\n  background: var(--mx-ground);\n  background-image: none;\n}\n\n/* ---------- Canvas -------------------------------------------------------\n * The frame, conversation root and center column carry the ground. The flat\n * fill is deliberate: no ambient wash, grid or gradient. ------------------- */\nhtml[data-dsh-matrix] [class$='_frame'],\nhtml[data-dsh-matrix] [class*='_centerCol'] {\n  background: var(--mx-ground);\n}\n\nhtml[data-dsh-matrix] [class*='_centerCol'] {\n  border-radius: 0;\n}\n\nhtml[data-dsh-matrix] [data-phase][class*='_root'],\nhtml[data-dsh-matrix] [data-conversation-content] {\n  background: transparent;\n}\n\n/* ---------- Windows caption row -----------------------------------------\n * The 40px row has no fill of its own: the frame and both columns paint the\n * ground straight through it, and the sidebar hairline continues to the top\n * edge. The window buttons sit on that ground. ----------------------------- */\nhtml[data-windows-titlebar][data-dsh-matrix] [class$='_frame'] {\n  --dsh-windows-content-radius: 0px;\n  background: var(--mx-ground) !important;\n}\n\nhtml[data-windows-titlebar][data-dsh-matrix] [class$='_frame']::before {\n  background: transparent !important;\n}\n\nhtml[data-windows-titlebar][data-dsh-matrix] [class$='_sidebarCol'] {\n  box-shadow: 0 calc(-1 * var(--dsh-windows-titlebar-height)) 0 0 var(--mx-pane-lift);\n}\n\nhtml[data-windows-titlebar][data-dsh-matrix] [class$='_frame'] > [data-side='sidebar']::before {\n  content: '';\n  position: absolute;\n  left: 3px;\n  bottom: 100%;\n  height: var(--dsh-windows-titlebar-height);\n  border-left: 1px solid var(--mx-line);\n  pointer-events: none;\n}\n\n/* ---------- Sidebar ------------------------------------------------------\n * Flush with the window on all sides, a single hairline on the right, and the\n * frosted pane over the flat ground. --------------------------------------- */\nhtml[data-dsh-matrix] [class$='_sidebarCol'] {\n  position: relative;\n  z-index: 2;\n  margin: 0;\n  border-right: 1px solid var(--mx-line);\n  border-radius: 0;\n  background: transparent;\n  box-shadow: none;\n  overflow: hidden;\n}\n\n/* Frost lives on a pseudo element: a backdrop-filter on the column itself\n * would become the containing block of the fixed sidebar toggle and move it\n * into the logo row (and clip it to nothing when the rail collapses). */\nhtml[data-dsh-matrix] [class$='_sidebarCol']::before {\n  content: '';\n  position: absolute;\n  inset: 0;\n  z-index: 0;\n  background-color: var(--mx-pane);\n  background-image: var(--mx-noise);\n  background-size: 180px 180px;\n  backdrop-filter: blur(var(--mx-blur)) saturate(100%);\n  pointer-events: none;\n}\n\nhtml[data-dsh-matrix] [class$='_sidebarCol'] > [data-slot='sidebar'] > [class*='_root'] {\n  position: relative;\n  z-index: 1;\n  width: 100% !important;\n  background: transparent;\n}\n\n/* Remove the session list's bottom scroll fade so the dock hairline stays single. */\nhtml[data-dsh-matrix] [class$='_sidebarCol'] [class*='_fade'],\nhtml[data-dsh-matrix] [class$='_sidebarCol'] [class*='_scrollFade'] {\n  display: none !important;\n  background: none !important;\n}\n\nhtml[data-dsh-matrix] [class$='_sidebarCol'] [class*='_fade']::before,\nhtml[data-dsh-matrix] [class$='_sidebarCol'] [class*='_fade']::after,\nhtml[data-dsh-matrix] [class$='_sidebarCol'] [class*='_scrollFade']::before,\nhtml[data-dsh-matrix] [class$='_sidebarCol'] [class*='_scrollFade']::after {\n  content: none !important;\n  background: none !important;\n}\n\n/* Icons carry the accent; labels stay neutral. */\nhtml[data-dsh-matrix] [class$='_sidebarCol'] button svg {\n  color: var(--mx-accent);\n}\n\nhtml[data-dsh-matrix] button[class*='_newSession'] {\n  color: var(--mx-ink);\n  border: 1px solid var(--mx-line-soft);\n  border-radius: 6px;\n  background: transparent;\n  box-shadow: none;\n}\n\nhtml[data-dsh-matrix] button[class*='_newSession']:hover:not(:disabled) {\n  border-color: var(--mx-line);\n  background: rgba(217, 255, 226, 0.05);\n}\n\nhtml[data-dsh-matrix] [class$='_sidebarCol'] [class*='_logoRow'] {\n  height: 0 !important;\n  min-height: 0 !important;\n  margin: 0 !important;\n  padding: 0 !important;\n  border-bottom-color: var(--mx-line-soft);\n  overflow: visible !important;\n}\n\nhtml[data-dsh-matrix] [class$='_sidebarCol'] [class*='_logoRow'] button[class*='_brand'] {\n  display: none !important;\n}\n\n/* Brand + three-dot trigger in the account footer. The dock lives on the\n * sidebar column rather than the account row, so signing in and re-rendering\n * the account launcher cannot cover it. Keep the menu anchor visible so CSS\n * anchor positioning renders the portaled menu, while hiding only the original\n * launcher button and keeping update indicators clickable above the dock. */\nhtml[data-dsh-matrix] [class$='_frame']:not([data-sidebar-collapsed]) > [class$='_sidebarCol'] [class*='_triggerRow'] {\n  position: relative !important;\n  min-height: 44px !important;\n}\n\nhtml[data-dsh-matrix] [class$='_frame']:not([data-sidebar-collapsed]) > [class$='_sidebarCol'] [class*='_triggerRow']:has(button[class*='_indicator']) {\n  min-height: 0 !important;\n  padding: 4px 6px 42px !important;\n}\n\nhtml[data-dsh-matrix] [class$='_frame']:not([data-sidebar-collapsed]) > [class$='_sidebarCol'] [class*='_triggerRow'] [data-slot='settings.launcher'] > * {\n  position: absolute !important;\n  left: 0 !important;\n  right: 0 !important;\n  bottom: -10px !important;\n  height: 44px !important;\n  margin: 0 !important;\n  pointer-events: none !important;\n}\n\nhtml[data-dsh-matrix] [class$='_frame']:not([data-sidebar-collapsed]) > [class$='_sidebarCol'] [class*='_triggerRow'] [class*='_anchor'] {\n  visibility: visible !important;\n  display: block !important;\n  height: 44px !important;\n  pointer-events: none !important;\n}\n\nhtml[data-dsh-matrix] [class$='_frame']:not([data-sidebar-collapsed]) > [class$='_sidebarCol'] [class*='_triggerRow'] > button:not([class*='_indicator']),\nhtml[data-dsh-matrix] [class$='_frame']:not([data-sidebar-collapsed]) > [class$='_sidebarCol'] [class*='_triggerRow'] [data-slot='settings.launcher'] button,\nhtml[data-dsh-matrix] [class$='_frame']:not([data-sidebar-collapsed]) > [class$='_sidebarCol'] [class*='_triggerRow'] button[aria-haspopup='menu'],\nhtml[data-dsh-matrix] [class$='_frame']:not([data-sidebar-collapsed]) > [class$='_sidebarCol'] [class*='_triggerRow'] button[aria-haspopup='dialog'] {\n  opacity: 0 !important;\n  pointer-events: none !important;\n}\n\nhtml[data-dsh-matrix] [class$='_frame']:not([data-sidebar-collapsed]) > [class$='_sidebarCol'] [class*='_triggerRow'] button[class*='_indicator'] {\n  position: relative !important;\n  z-index: 35 !important;\n  visibility: visible !important;\n  opacity: 1 !important;\n  pointer-events: auto !important;\n}\n\nhtml[data-dsh-matrix] [data-dsh-brand-dock] {\n  position: absolute;\n  left: 0;\n  right: 0;\n  bottom: 0;\n  z-index: 30;\n  display: flex;\n  align-items: center;\n  justify-content: space-between;\n  height: 44px;\n  min-width: 0;\n  padding: 0 14px;\n  border-top: 1px solid var(--mx-line-soft);\n  background-color: #1d1d1e;\n  background-image: var(--mx-noise);\n  background-size: 180px;\n  cursor: pointer;\n}\n\nhtml[data-dsh-matrix] [data-dsh-brand-dock]:hover {\n  background-color: #252526;\n}\n\nhtml[data-dsh-matrix] [data-dsh-brand-visual] {\n  display: flex;\n  align-items: center;\n  min-width: 0;\n  overflow: hidden;\n  pointer-events: none;\n}\n\nhtml[data-dsh-matrix] [data-dsh-brand-visual] svg {\n  color: var(--mx-accent);\n}\n\nhtml[data-dsh-matrix] [data-dsh-brand-visual] [class*='_brandIdentity'] {\n  display: flex;\n  align-items: center;\n  gap: 8px;\n  min-width: 0;\n}\n\nhtml[data-dsh-matrix] [data-dsh-account-dots] {\n  width: 28px;\n  height: 28px;\n  padding: 0;\n  display: grid;\n  place-items: center;\n  flex: none;\n  color: var(--mx-accent);\n  background: transparent;\n  border: 0;\n  border-radius: 0;\n  outline: none;\n  cursor: pointer;\n}\n\nhtml[data-dsh-matrix] [data-dsh-account-dots]:focus,\nhtml[data-dsh-matrix] [data-dsh-account-dots]:focus-visible {\n  outline: none;\n}\n\nhtml[data-dsh-matrix] [data-dsh-account-dots]::before {\n  content: '';\n  width: 4px;\n  height: 4px;\n  border-radius: 50%;\n  background: var(--mx-accent);\n  box-shadow:\n    8px 0 0 var(--mx-accent),\n    -8px 0 0 var(--mx-accent);\n}\n\nhtml[data-dsh-matrix] [data-sidebar-collapsed] [data-dsh-brand-dock] {\n  display: none !important;\n}\n\n/* ---------- Session header ----------------------------------------------\n * A flat band on the canvas: no card, no blur, one hairline underneath. ---- */\nhtml[data-dsh-matrix] [data-phase][class*='_root'] [data-slot='conversation.header'] > header {\n  margin: 0;\n  border-radius: 0;\n  background: transparent;\n  box-shadow: none;\n  backdrop-filter: none;\n}\n\nhtml[data-dsh-matrix] [data-phase][class*='_root'] [data-slot='conversation.header'] > header:not([class*='headerBlank']) {\n  border-bottom: 1px solid var(--mx-line-soft);\n}\n\nhtml[data-dsh-matrix] [data-phase][class*='_root'] [data-slot='conversation.header'] > header button svg {\n  color: var(--mx-accent);\n}\n\n/* New-session hero: keep the workspace row and the composer, drop the\n * decorative brand headline (fish, title and preview badge). */\nhtml[data-dsh-matrix] [class*='_composerHero'] > [class*='_root']:has([class*='_headline']) {\n  display: none !important;\n}\n\n/* ---------- Composer -----------------------------------------------------\n * The one raised pane: flat translucent fill, frosted grain, a foreground\n * hairline and a compact 10px radius. The sticky seat's gradient is removed. */\nhtml[data-dsh-matrix] [class*='_composerSeat'] {\n  background: none !important;\n}\n\nhtml[data-dsh-matrix] [data-composer-card] {\n  position: relative;\n  isolation: isolate;\n  z-index: 1;\n  background: transparent;\n  border: 1px dashed rgba(217, 255, 226, 0.28);\n  border-radius: var(--mx-radius);\n  box-shadow: none;\n  /* The command, slash and reference menus are anchored inside the card's\n     overlay seat and open above it; the card stays unclipped. */\n  overflow: visible;\n}\n\n/* Frost and grain live on a pseudo element. A backdrop-filter on the card\n * itself would re-composite whenever the send button is hovered, making the\n * composer and the chat below it visibly jitter. */\nhtml[data-dsh-matrix] [data-composer-card]::before {\n  content: '';\n  position: absolute;\n  inset: 0;\n  z-index: -1;\n  border-radius: inherit;\n  background-color: rgba(16, 16, 16, 0.60);\n  background-image: var(--mx-noise);\n  background-size: 180px 180px;\n  backdrop-filter: blur(22px) saturate(100%);\n  pointer-events: none;\n}\n\nhtml[data-dsh-matrix] [data-composer-card]:focus-within {\n  border-color: rgba(198, 255, 213, 0.55);\n  box-shadow: none;\n}\n\nhtml[data-dsh-matrix] [data-composer-card][class*='cardWorkspaceTrigger']::after {\n  display: none;\n}\n\nhtml[data-dsh-matrix] [data-composer-card][class*='cardWorkspaceTrigger']:hover {\n  border-color: rgba(198, 255, 213, 0.45);\n}\n\nhtml[data-dsh-matrix] [data-composer-card] [class*='_placeholder'] {\n  color: var(--mx-muted);\n}\n\nhtml[data-dsh-matrix] [data-composer-card] [class*='_input'] {\n  caret-color: var(--mx-accent);\n}\n\nhtml[data-dsh-matrix] [data-composer-card] button svg {\n  color: var(--mx-accent);\n}\n\nhtml[data-dsh-matrix] [data-composer-card] [class*='_add'] {\n  color: var(--mx-accent);\n  background: transparent;\n  box-shadow: none;\n}\n\nhtml[data-dsh-matrix] [data-composer-card] [class*='_add']:hover:not(:disabled) {\n  background: rgba(217, 255, 226, 0.06);\n}\n\nhtml[data-dsh-matrix] [data-composer-card] [class*='_primary'] {\n  color: #080808;\n  background: var(--mx-accent);\n  box-shadow: none;\n  transform: none;\n  transition: none;\n}\n\nhtml[data-dsh-matrix] [data-composer-card] [class*='_primary']:hover:not(:disabled) {\n  background: #d9ffe2;\n}\n\nhtml[data-dsh-matrix] [data-composer-card] [class*='_primary'] svg {\n  color: #080808;\n}\n\n/* ---------- Overlays -----------------------------------------------------\n * Flat menu and dialog fills with the same foreground hairline. ------------ */\nhtml[data-dsh-matrix] [role='menu'],\nhtml[data-dsh-matrix] [role='dialog'],\nhtml[data-dsh-matrix] [data-menu-material] {\n  border: 1px solid var(--mx-line-soft);\n  border-radius: var(--dsw-radius-lg);\n  box-shadow: 0 10px 30px rgba(0, 0, 0, 0.55);\n}\n\nhtml[data-dsh-matrix] ::selection {\n  color: #080808;\n  background: rgba(198, 255, 213, 0.28);\n}\n\nhtml[data-dsh-matrix] :focus-visible {\n  outline-color: var(--mx-accent);\n}\n\n/* ---------- Collapsed icon rail (Windows desktop) -------------------------\n * Stock Windows collapses the sidebar to nothing (frame column 0px). With\n * data-dsh-sidebar-collapse='rail' the sidebar column keeps a 56px strip: it\n * overlaps the empty first column and the centre column steps aside. 'hidden'\n * adds no rule at all, so it is the stock behaviour. ----------------------- */\nhtml[data-windows-titlebar][data-dsh-matrix][data-dsh-sidebar-collapse='rail'] [class$='_frame'][data-sidebar-collapsed]:not([data-sidebar-drawer]) > [class$='_sidebarCol'] {\n  box-sizing: border-box;\n  width: 56px;\n  justify-self: start;\n}\n\nhtml[data-windows-titlebar][data-dsh-matrix][data-dsh-sidebar-collapse='rail'] [class$='_frame'][data-sidebar-collapsed]:not([data-sidebar-drawer]) > [class*='_centerCol'] {\n  margin-left: 56px;\n}\n\nhtml[data-windows-titlebar][data-dsh-matrix][data-dsh-sidebar-collapse='rail'] [data-sidebar-collapsed]:not([data-sidebar-drawer]) [class$='_sidebarCol'] > [data-slot='sidebar'] > [class*='_root'] {\n  position: relative;\n  padding: 8px 10px 6px !important;\n}\n\n/* Matrix owns the rail history entry. The stock session-search control is\n * intentionally inert in a collapsed rail, whether Better Workspace is present\n * or not. */\nhtml[data-windows-titlebar][data-dsh-matrix][data-dsh-sidebar-collapse='rail'] [data-sidebar-collapsed]:not([data-sidebar-drawer]) [class*='_regionArea'] :is(\n  button[aria-keyshortcuts*='session.search'],\n  button[aria-label*='搜索'],\n  button[aria-label*='search' i]\n) {\n  display: none !important;\n}\n\n/* The collapsed-rail workspace-add control is redundant with the history flyout,\n * regardless of which workspace browser provides it. */\nhtml[data-windows-titlebar][data-dsh-matrix][data-dsh-sidebar-collapse='rail'] [data-sidebar-collapsed]:not([data-sidebar-drawer]) [class*='_regionArea'] :is(\n  button[aria-keyshortcuts*='workspace.add'],\n  button[aria-label*='添加工作区'],\n  button[aria-label*='add workspace' i]\n) {\n  display: none !important;\n}\n\n/* New session leaves the caption row and joins the rail. */\nhtml[data-windows-titlebar][data-dsh-matrix][data-dsh-sidebar-collapse='rail'] [data-sidebar-collapsed]:not([data-sidebar-drawer]) [class$='_sidebarCol'] button[class*='_newSession'] {\n  position: static !important;\n  flex: none;\n  align-self: flex-start;\n  width: 36px !important;\n  height: 36px !important;\n  margin: 0 0 12px !important;\n  border: 1px solid var(--mx-line-soft) !important;\n  border-radius: 6px !important;\n}\n\nhtml[data-windows-titlebar][data-dsh-matrix][data-dsh-sidebar-collapse='rail'] [data-sidebar-collapsed]:not([data-sidebar-drawer]) [class$='_sidebarCol'] [class*='_panelList'],\nhtml[data-windows-titlebar][data-dsh-matrix][data-dsh-sidebar-collapse='rail'] [data-sidebar-collapsed]:not([data-sidebar-drawer]) [class$='_sidebarCol'] [class*='_regionArea'] {\n  display: flex !important;\n}\n\n/* In the rail the real launcher is the gear and keeps its native menu anchor. */\nhtml[data-windows-titlebar][data-dsh-matrix][data-dsh-sidebar-collapse='rail'] [data-sidebar-collapsed]:not([data-sidebar-drawer]) [class$='_sidebarCol'] [class*='_footArea'] {\n  display: flex !important;\n}\n\nhtml[data-windows-titlebar][data-dsh-matrix][data-dsh-sidebar-collapse='rail'] [data-sidebar-collapsed]:not([data-sidebar-drawer]) [class$='_sidebarCol'] [class*='_triggerRow'][class*='_railRow'] {\n  justify-content: center;\n  margin-block: 4px 0;\n}\n\nhtml[data-dsh-matrix] [data-dsh-rail-history] {\n  display: none;\n}\n\nhtml[data-windows-titlebar][data-dsh-matrix][data-dsh-sidebar-collapse='rail'] [data-sidebar-collapsed]:not([data-sidebar-drawer]) [data-dsh-rail-history] {\n  display: block;\n  flex: none;\n}\n\nhtml[data-windows-titlebar][data-dsh-matrix][data-dsh-sidebar-collapse='rail'] [data-sidebar-collapsed]:not([data-sidebar-drawer]) [data-dsh-rail-history-button] {\n  margin: 0;\n}\n\nhtml[data-windows-titlebar][data-dsh-matrix][data-dsh-sidebar-collapse='rail'] [data-sidebar-collapsed]:not([data-sidebar-drawer]) [class$='_sidebarCol'] :is([data-dsh-rail-history-button], [class*='_triggerRow'] button[class*='_trigger'][aria-haspopup]:not([hidden] *, [class*='_notifications'] *)) {\n  display: grid;\n  place-items: center;\n  box-sizing: border-box;\n  width: 36px;\n  height: 36px;\n  margin: 0;\n  padding: 0;\n  border: 0;\n  border-radius: 6px;\n  color: var(--mx-accent);\n  background: transparent;\n  cursor: pointer;\n  -webkit-app-region: no-drag;\n}\n\nhtml[data-windows-titlebar][data-dsh-matrix][data-dsh-sidebar-collapse='rail'] [data-sidebar-collapsed]:not([data-sidebar-drawer]) [class$='_sidebarCol'] :is([data-dsh-rail-history-button], [class*='_triggerRow'] button[class*='_trigger'][aria-haspopup]:not([hidden] *, [class*='_notifications'] *)):hover {\n  background: var(--dsw-alias-interactive-bg-hover-accent);\n}\n\nhtml[data-windows-titlebar][data-dsh-matrix][data-dsh-sidebar-collapse='rail'] [data-sidebar-collapsed]:not([data-sidebar-drawer]) [class$='_sidebarCol'] [class*='_triggerRow'] button[class*='_trigger'][aria-haspopup]:not([hidden] *, [class*='_notifications'] *) > * {\n  display: none;\n}\n\nhtml[data-windows-titlebar][data-dsh-matrix][data-dsh-sidebar-collapse='rail'] [data-sidebar-collapsed]:not([data-sidebar-drawer]) [class$='_sidebarCol'] [class*='_triggerRow'] button[class*='_trigger'][aria-haspopup]:not([hidden] *, [class*='_notifications'] *)::before {\n  content: '';\n  width: 18px;\n  height: 18px;\n  background: currentColor;\n  -webkit-mask: url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z'/%3E%3Ccircle cx='12' cy='12' r='3'/%3E%3C/svg%3E\") center / contain no-repeat;\n  mask: url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z'/%3E%3Ccircle cx='12' cy='12' r='3'/%3E%3C/svg%3E\") center / contain no-repeat;\n}\n\nhtml[data-dsh-matrix] > body > [data-dsh-rail-history-panel] {\n  display: none;\n}\n\n/* Stay in the normal stacking order so Better Workspace's menus and dialogs\n * can render above this body portal. The rail itself is 56px wide. */\nhtml[data-windows-titlebar][data-dsh-matrix][data-dsh-sidebar-collapse='rail']:has([class$='_frame'][data-sidebar-collapsed]:not([data-sidebar-drawer])) > body > [data-dsh-rail-history-panel] {\n  --mx-history-gap: 8px;\n  position: fixed;\n  z-index: 40;\n  display: block;\n  inset: auto;\n  top: var(--mx-history-top, 8px);\n  left: var(--mx-history-left, 64px);\n  box-sizing: border-box;\n  width: var(--mx-history-width, min(380px, calc(100vw - 72px)));\n  height: var(--mx-history-height, min(720px, calc(100dvh - 16px)));\n  max-height: none;\n  margin: 0;\n  padding: 12px;\n  overflow: auto;\n  overscroll-behavior: contain;\n  color: var(--mx-ink);\n  background: #141414;\n  -webkit-app-region: no-drag;\n}\n\nhtml[data-dsh-matrix] [data-dsh-rail-history-panel]:has(> [data-dsh-rail-better-workspace]) {\n  padding: 0;\n  overflow: hidden;\n}\n\nhtml[data-dsh-matrix] [data-dsh-rail-better-workspace] {\n  width: 100%;\n  height: 100%;\n  min-height: 0;\n}\n\nhtml[data-dsh-matrix] [data-dsh-rail-better-workspace] .bw-root {\n  min-height: 0;\n}\n\nhtml[data-dsh-matrix] [data-dsh-rail-history-heading] {\n  margin: 2px 2px 10px;\n  font-weight: 600;\n}\n\nhtml[data-dsh-matrix] [data-dsh-rail-search] {\n  position: sticky;\n  z-index: 1;\n  top: -12px;\n  display: flex;\n  gap: 6px;\n  margin-bottom: 4px;\n  padding: 4px 2px 8px;\n  background: #141414;\n}\n\nhtml[data-dsh-matrix] [data-dsh-rail-search] :is(input, button) {\n  box-sizing: border-box;\n  padding: 7px 8px;\n  border: 1px solid var(--mx-line-soft);\n  border-radius: 6px;\n  color: inherit;\n  background: var(--mx-ground);\n  font: inherit;\n}\n\nhtml[data-dsh-matrix] [data-dsh-rail-search] input {\n  flex: 1;\n  min-width: 0;\n}\n\nhtml[data-dsh-matrix] [data-dsh-rail-search] button {\n  cursor: pointer;\n}\n\nhtml[data-dsh-matrix] [data-dsh-rail-search] :focus-visible {\n  outline: 1px solid var(--mx-accent);\n  outline-offset: -1px;\n}\n\nhtml[data-dsh-matrix] [data-dsh-rail-history-panel] details + details,\nhtml[data-dsh-matrix] [data-dsh-rail-match-group] + [data-dsh-rail-match-group] {\n  margin-top: 4px;\n  border-top: 1px solid var(--mx-line-soft);\n}\n\nhtml[data-dsh-matrix] [data-dsh-rail-match-group] h3 {\n  margin: 0;\n  padding: 7px 8px;\n  overflow-wrap: anywhere;\n  font: inherit;\n  font-weight: 600;\n}\n\nhtml[data-dsh-matrix] [data-dsh-rail-history-panel] summary,\nhtml[data-dsh-matrix] [data-dsh-rail-history-item] {\n  overflow: hidden;\n  padding: 7px 8px;\n  border-radius: 6px;\n  text-overflow: ellipsis;\n  white-space: nowrap;\n  cursor: pointer;\n}\n\nhtml[data-dsh-matrix] [data-dsh-rail-history-item] {\n  display: block;\n  width: calc(100% - 12px);\n  margin-left: 12px;\n  border: 0;\n  color: inherit;\n  background: transparent;\n  font: inherit;\n  text-align: start;\n}\n\nhtml[data-dsh-matrix] [data-dsh-rail-history-panel] summary:hover,\nhtml[data-dsh-matrix] [data-dsh-rail-history-item]:hover:not(:disabled),\nhtml[data-dsh-matrix] [data-dsh-rail-history-item][aria-current='true'] {\n  background: var(--dsw-alias-interactive-bg-hover-accent);\n}\n\nhtml[data-dsh-matrix] [data-dsh-rail-open-workspace] {\n  color: var(--mx-accent);\n}\n\n/* ---------- Settings row: sidebar collapse behaviour ---------------------- */\nhtml[data-dsh-matrix] [data-dsh-collapse-row] {\n  display: flex;\n  flex-direction: column;\n  gap: 8px;\n  padding: 16px 0;\n  border-bottom: 0.5px solid var(--dsw-alias-border-l2);\n}\n\nhtml[data-dsh-matrix] [data-dsh-collapse-description] {\n  color: var(--dsw-alias-label-tertiary);\n}\n\nhtml[data-dsh-matrix] [data-dsh-collapse-options] {\n  display: flex;\n  gap: 8px;\n}\n\nhtml[data-dsh-matrix] [data-dsh-collapse-option] {\n  flex: 1;\n  box-sizing: border-box;\n  padding: 14px 16px;\n  border: 0.5px solid var(--dsw-alias-border-l4);\n  border-radius: var(--dsw-radius-xl);\n  background: transparent;\n  color: var(--dsw-alias-label-primary);\n  font: inherit;\n  cursor: pointer;\n}\n\nhtml[data-dsh-matrix] [data-dsh-collapse-option]:hover {\n  background: var(--dsw-alias-interactive-bg-hover);\n}\n\nhtml[data-dsh-matrix] [data-dsh-collapse-option][aria-pressed='true'] {\n  border-color: var(--mx-accent);\n  background: var(--dsw-alias-bg-module-platform);\n}\n";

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


    exports.inject = inject;
    exports.apply = apply;
    exports.MATRIX_TOKENS = TOKENS;
    return module.exports;
  }
});
