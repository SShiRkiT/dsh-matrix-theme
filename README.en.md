# Matrix · DSH Matrix Theme

A Codex-Matrix dark theme for the **DeepSeek Harness** web GUI. The chrome follows the
Claude-style layout: a flush sidebar, a flat session band, and the Windows caption merged
with the canvas. The sidebar and composer carry the frosted glass.

![Matrix theme preview](docs/preview.png)

> The window buttons and title content in the preview are illustrative; DSH supplies the
> live caption controls and session text.

### Account row

![Brand and account menu](docs/brand-dock.png)

## Design

- **Canvas:** flat `#040405`, one solid fill across the page.
- **Accent `#C6FFD5`:** icons, active states, focus rings and the send control.
- **Foreground `#D9FFE2`:** borders, dividers and layout strokes.
- **Text:** neutral grays; the accent stays on icons and controls.
- **Sidebar:** flush with all four window edges, a single foreground hairline on the right,
  and frost from a translucent neutral fill, backdrop blur and fine grain.
- **Composer:** 10px corners, a 1px foreground hairline, frosted grain and backdrop blur;
  the hairline turns to the accent while the field has focus.
- **Title bar:** the Windows 40px caption row uses the canvas fill, with minimize, maximize
  and close sitting directly on the page; the sidebar hairline runs to the top edge, and the
  session header is a flat divided band.
- **Radii:** square sidebar and title band; 10px composer; 8px menus; 4–6px controls.
- **Sidebar collapse:** choose in the plugin settings page (Settings → Plugins → Matrix theme → Sidebar and navigation). `Icon rail`
  (default) keeps a 56px rail; `Fully hidden` keeps the native Windows behavior.
  The choice is kept in local storage and applies only on Windows desktop.
- **Startup sidebar:** choose `Keep open` or `Collapse on startup` in the same settings page.
  The latter calls DSH's sidebar toggle once when the Matrix plugin starts; it only affects
  startup and does not prevent reopening the sidebar during the current run.
- **Rail controls:** the collapsed rail no longer shows the ineffective session-search or
  add-workspace controls. The **Workspaces and session history** button sits after the
  navigation icons and before the bottom workspace/settings controls. Its flyout follows
  the button and repositions on window resize or scroll; Better Workspace search and
  add-workspace controls inside the flyout are unchanged.
- **Typography:** follows the text font and size in DSH Settings → General → Appearance.

## Interaction & Performance

All controls live on the dedicated plugin configuration page (Settings → Plugins → Matrix theme).
Changes apply immediately, support one-click reset to defaults, and migrate legacy settings cleanly:

- **Smooth caret:** lightweight DOM caret using the Matrix accent, with adjustable follow
  time (15–120 ms), idle blinking (solid while moving or during IME composition), and three
  widths (small / medium / large).
- **Expand and collapse:**
  - **Reasoning preview:** auto-expand live reasoning, keep reasoning expanded, configurable
    maximum preview lines (8–40 lines with faded scrolling that pauses when you scroll up),
    post-completion collapse delay (0–5000 ms, default 1500 ms), and collapse animation
    (0–400 ms, set to 0 for instant collapse). Respects manual toggles and leaves historical
    reasoning untouched.
  - **Keep tools expanded:** independent switch that keeps expandable tool rows open while
    respecting manual folds and `preparing` states.
- **Scrolling and long conversations:**
  - **Smooth conversation follow:** eases downward bottom-follow scrolling, pauses immediately
    when you scroll up to read, and stays out of the way of native shrink/anchor compensation.
  - **Optimize older turns:** skips painting distant inactive turns via `content-visibility: hidden`
    with measured height placeholders without removing content; configurable latest turns kept
    (1–50) and reading warmth protection (0–120 minutes).

## Install

### From GitHub (recommended)

```bash
dsh plugin --profile desktop add SShiRkiT/dsh-matrix-theme#main
```

Use `--profile web` for the web profile.

### From a local checkout

```bash
dsh plugin --profile desktop add "D:\path\to\dsh-matrix-theme"
```

### Manual

Copy the package into the profile's `node_modules/dsh-matrix-theme`, then append to
`$DSH_HOME/profiles/<profile>/cordis.patch.yml`:

```yaml
- insert:
    - id: ui-skin-matrix
      name: 'dsh-matrix-theme'
```

Restart DeepSeek Harness after installing; the client-plugin roster is composed at boot.

## Uninstall

Disable or remove the plugin in Settings → Plugins, or delete the package from the profile's
`node_modules` and drop the `ui-skin-matrix` row from `cordis.patch.yml`. The stock styling
returns immediately. The dark preference written by the theme remains and can be changed in
Settings → General → Appearance.

## Compatibility

Compatible with **DeepSeek Harness >= 0.2.1-rc.2** (verified on **0.2.2-rc.5**). The theme builds on the
client plugin surface (`ctx.theme.overrideTokens`, `ctx.slots`, `ctx.locale`, `ctx.layout`, `ctx.effect`)
and the current DSH DOM hooks:

- `header` + `[data-slot="conversation.header"]` for the session band
- `[data-composer-card]` for the composer
- `[class$="_sidebarCol"]` for the sidebar
- `[data-phase]`, `[data-conversation-content]`, and `[data-conversation-scroll]` for the conversation root and scroller
- `[data-windows-titlebar]` for the Windows caption row

The layout, glass and title bar are implemented against the current DSH DOM. If a future DSH
release changes one of these hooks, update the selectors in `src/styles/matrix.css` and
`src/styles/features.css`; `scripts/check.mjs` keeps every rule scoped under `html[data-dsh-matrix]`
and keeps the stylesheet flat.

When [`dsh-better-workspace`](https://github.com/KannaKuron/dsh-better-workspace) owns the
workspace slot, the Windows rail flyout renders its own workspace browser and shares its
view state: nested folders, expanded groups, sorting, custom styling and search. The
adapter targets the private browser interface of `dsh-better-workspace` **0.48.1** and
the host shared-menu registry's `resolve()` contract. Session/workspace menus resolve the
same official, third-party and Better Workspace entries and use the same Menu primitive.
Browser-local actions are routed to the floating instance, without replacing the sidebar
slot, writing its singleton menu bridge or consuming global shortcut requests twice.
Virtual groups keep Better Workspace's local menu. Dragging suspends leave-to-close until
drop/end/cancel; menus, submenus and move-group dialogs (including body portals) also keep
the flyout open. If the plugin is absent, superseded or incompatible, the flyout falls back
to Matrix's searchable DSH list.

## Development

```bash
npm run build   # pack src/ into the ModuleLoader factory at lib/client.js
npm run check   # verify bundle freshness, scope/typography/security guards and regression tests
```

Layout:

```text
src/index.js             # browser entry: tokens, dark pin, style injection and module wiring
src/store.js             # zero-dependency settings store with legacy localStorage migration
src/tokens.js            # Matrix palette and surface tokens
src/locales.js           # English and Chinese dictionaries
src/styles/matrix.css    # visual theme rules, scoped to html[data-dsh-matrix]
src/styles/features.css  # interaction enhancements and settings page styles
src/modules/             # brand dock, rail history, config panel, smooth caret, think preview, tool disclosure, smooth scroll, turn recycle
lib/client.js            # built artifact loaded by DSH
lib/index.js             # empty host half so the package mounts in cordis
scripts/build.mjs        # zero-dependency bundler
scripts/check.mjs        # full verification and regression runner
```

`lib/client.js` is a classic script that registers a `__ModuleLoader__.load` factory, the
shape DSH's client module system expects. Rebuild and commit `lib/client.js` after changing
anything under `src/`.

## Credits

Thanks to DeepSeek Harness for the composable client plugin system.

## License

[MIT](LICENSE) © 2026 SShiRkiT
