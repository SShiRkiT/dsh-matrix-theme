# Matrix · DSH Matrix Theme

为 **DeepSeek Harness** 做的 Matrix 暗色主题。布局采用现代 chrome：
侧栏贴边、会话标题区平直、Windows 标题栏与画布连成一体；侧栏和输入框保留一层磨砂玻璃。

![Matrix 主题预览](docs/preview.png)

> 预览里的窗口按钮与标题内容为示意；实际运行时由 DSH 的窗口控件和会话填充。

### 账号区

![品牌与账户菜单](docs/brand-dock.png)

## 设计

- **画布**：纯黑 `#040405`，整块平面填充，颜色统一。
- **强调色 `#C6FFD5`**：图标、激活态、焦点环与发送键。
- **前景色 `#D9FFE2`**：边框、分隔线与布局描边。
- **文字**：中性灰阶；强调色留给图标和控件。
- **侧栏**：贴住窗口四边，右侧一条前景色细线；磨砂来自半透明中性填充、背景模糊和细微颗粒。
- **输入框**：10px 圆角、1px 前景色描边、磨砂颗粒与背景模糊；输入时描边转为强调色。
- **标题栏**：Windows 的 40px caption 行沿用画布颜色，最小化、最大化和关闭按钮直接落在页面上；侧栏描边延伸到窗口顶部；会话标题区是一条平直分隔带。
- **圆角**：侧栏与标题区为直角，输入框 10px，菜单 8px，控件 4–6px。
- **侧栏收起方式**：在插件设置页（设置 → 插件 → Matrix 主题 → 侧栏与导航）切换。`图标轨道`（默认）保留 56px 图标栏；`完全隐藏` 保持 Windows 原生的隐藏行为。设置保存在本地，仅作用于 Windows 桌面端。
- **启动时侧边栏**：在同一配置页选择 `保持打开` 或 `启动时收起`。选择收起后，Matrix 插件每次启动时调用一次 DSH 侧栏切换接口；此设置只在插件启动时读取，不会阻止你在当前运行中重新展开侧栏。
- **缩略栏操作**：缩略栏不再显示无效的会话搜索和添加工作区按钮；「工作区与历史会话」入口位于导航图标之后、底部工作区与设置控件之前。浮层跟随该入口打开并随窗口滚动/缩放重新定位；浮层里的 Better Workspace 搜索和添加工作区按钮不受影响。

## 交互与性能增强

所有增强项集中在插件独立配置页（设置 → 插件 → Matrix 主题），修改立即生效，支持一键恢复默认并兼容旧版配置迁移：

- **平滑光标**：使用轻量 DOM 光标替代原生插入光标，颜色固定跟随 Matrix 强调色，支持跟随时间（15–120 ms）、空闲闪烁（移动与输入法合成期间常亮）和三档粗细（细 / 中 / 粗）。
- **展开与收起**：
  - **思考链预览**：支持自动展开实时思考、思考始终展开、预览最大行数（8–40 行，带渐隐滚动与用户上滚自动暂停）、完成后收起前停顿（0–5000 ms，默认 1500 ms）与收起动画（0–400 ms，设为 0 可瞬间收起）；尊重手动展开/折叠，不干扰历史思考。
  - **工具始终展开**：独立开关，自动保持可展开工具详情打开，尊重手动折叠与 `preparing` 状态。
- **滚动与长会话**：
  - **顺滑跟随对话底部**：平滑接管向下贴底跟随；主动向上阅读时立即暂停，不抢夺滚动位置，并对收起缩减与原生滚动补偿保持零干扰。
  - **优化旧轮次**：对远离视口的冷轮次启用 `content-visibility: hidden` 与实测高度占位，跳过重绘而不移除内容；可配置保留最新轮次数（1–50 轮）和阅读热度保护时间（0–120 分钟）。

## 安装

### 从 GitHub（推荐）

```bash
dsh plugin --profile desktop add SShiRkiT/dsh-matrix-theme#main
```

Web 端 profile 换成 `web`：

```bash
dsh plugin --profile web add SShiRkiT/dsh-matrix-theme#main
```

### 从本地目录

```bash
dsh plugin --profile desktop add "D:\path\to\dsh-matrix-theme"
```

### 手动安装

把整个包复制到 profile 的 `node_modules/dsh-matrix-theme`，然后在
`$DSH_HOME/profiles/<profile>/cordis.patch.yml` 追加：

```yaml
- insert:
    - id: ui-skin-matrix
      name: 'dsh-matrix-theme'
```

安装后**重启** DeepSeek Harness；客户端插件的组合发生在启动时。

## 卸载

在「设置 → 插件」里停用或移除，或从 profile 的 `node_modules` 删除包并去掉
`cordis.patch.yml` 里的 `ui-skin-matrix` 行。原生样式立即恢复；主题写入的深色偏好会保留，
可在「设置 → 通用 → 外观」里改回浅色或跟随系统。

## 兼容性

兼容 **DeepSeek Harness >= 0.2.1-rc.2**（已在 **0.2.2-rc.5** 上实测验证）。主题通过客户端插件接口
（`ctx.theme.overrideTokens`、`ctx.slots`、`ctx.locale`、`ctx.layout`、`ctx.effect`）和当前 DSH 的稳定 DOM 钩子工作：

- `header` + `[data-slot="conversation.header"]`（会话标题区）
- `[data-composer-card]`（输入框）
- `[class$="_sidebarCol"]`（侧栏）
- `[data-phase]`、`[data-conversation-content]`、`[data-conversation-scroll]`（会话根、内容区与滚动容器）
- `[data-windows-titlebar]`（Windows caption 行）

布局、玻璃与标题栏按当前 DSH 的 DOM 实现。未来的 DSH 版本如果调整这些钩子，同步
`src/styles/matrix.css` 与 `src/styles/features.css` 中的选择器即可；`scripts/check.mjs` 会检查所有规则都限定在
`html[data-dsh-matrix]` 下，并检查样式表保持平面填充。

当 [`dsh-better-workspace`](https://github.com/KannaKuron/dsh-better-workspace) 接管工作区插槽时，
Windows 缩略栏浮层直接渲染它的工作区浏览器，共用目录树、分组展开状态、自定义样式、排序与搜索。
适配以 `dsh-better-workspace` **0.48.1** 的私有浏览器接口与 DSH 共享菜单的 `resolve()` 契约为基准。
会话/工作区右键菜单从同一注册表读取官方项、第三方扩展与 Better Workspace 项，使用相同的 Menu 原语，
浮层专属动作只路由到浮层实例的回调；不替换原侧栏插槽、不写入原侧栏的单例菜单桥，也不重复消费全局快捷键。
虚拟分组保留 Better Workspace 的本地菜单。拖拽期间暂停离开关窗，结束/取消后恢复；菜单、子菜单与
移动分组对话框（包括 body portal）交互期间保持面板打开。未安装、被其他插件替代或接口不兼容时，
浮层退回 Matrix 的 DSH 可搜索列表。

## 开发

```bash
npm run build   # 零依赖打包 src/ 到 lib/client.js 的 ModuleLoader 工厂
npm run check   # 校验构建一致性、作用域/字体/渐变/安全守卫与全套回归测试
```

目录：

```text
src/index.js             # 客户端入口：token 覆盖、深色固定、样式注入与模块挂载
src/store.js             # 零依赖配置存储与旧版 localStorage 迁移
src/tokens.js            # Matrix 主题颜色与层级 token
src/locales.js           # 中英文多语言文案
src/styles/matrix.css    # 主题视觉规则（限定在 html[data-dsh-matrix]）
src/styles/features.css  # 交互增强与配置页样式
src/modules/             # 品牌区、缩略栏历史、配置页、平滑光标、思考预览、工具展开、顺滑跟底、旧轮次回收
lib/client.js            # 构建产物（DSH 客户端直接加载）
lib/index.js             # 宿主半侧空实现，让包出现在 cordis 树里
scripts/build.mjs        # 零依赖构建器
scripts/check.mjs        # 全量校验与测试入口
```

`lib/client.js` 是 DSH 客户端模块系统要求的 classic script + `__ModuleLoader__.load` 工厂。
修改 `src/` 后重新构建并提交新的 `lib/client.js`。

## 致谢

感谢 DeepSeek Harness 提供的可组合客户端插件系统。

## License

[MIT](LICENSE) © 2026 SShiRkiT
