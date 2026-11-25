# Native Polish for Paseo

[English](README.md)

为 Paseo 现有界面增加动效，沿用原有视图和控件。左右侧栏通过按钮或快捷键展开、收起时均有动画。

## 功能

- 左侧栏和 Explorer 展开／收起，并带动相邻 pane 调整大小。打开设置屏幕时，设置侧栏只播放一次入场动画。展开布局绘制前即启动过渡，避免侧栏先以完整宽度闪现。快速切换左侧栏时，从当前宽度反向过渡；Paseo 隐藏保留容器时，收起动画仍保持可见。展开侧栏时，可见条目从上到下、从展开的一侧依次淡入滑入：左侧栏从左到右，Explorer 的标签和 Files／Changes 树从右到左。
- 新建 workspace 条目淡入，归档时淡出，相邻条目平滑补位。按住 Cmd／Ctrl 时，条目右侧的 diff 数或时间向上滚出、换成对应的快捷键数字，松开后滚回。归在侧边栏动效开关下。
- Workspace pin／unpin、状态分组迁移时平滑移动；在行内重命名框之外发生名称变化时，侧边栏中的新名称逐字显示。行内重命名保存后立即显示新名称。Project 新增／删除时分组进出场，相邻条目补位，通过侧边栏过滤项显示或隐藏的项目也同样播放动画。
- Pane 分割、关闭、最大化及恢复。
- Tab 打开、关闭、排序和选中状态过渡。
- 文件树、文件夹箭头、工具调用在直接或包裹式标题中的展开／收起、新出现的工具摘要及其 320 毫秒的文字上移动效、thinking 展开／收起，以及对话左侧历史大纲指示条从左侧滑入、在对话变窄无法容纳时向左侧滑出。
- 菜单、弹层、按钮按压和 hover 反馈；tooltip 沿用 Paseo 原有的动效与悬停生命周期。
- 流式 Markdown 文本逐段淡入并平滑增长；新对话图片平滑入场，加载中显示骨架，Paseo 已提供转圈提示时沿用原提示。批准／拒绝提示及 AskQuestion 卡片平滑入场；提交的回答会等待问题移除后的布局动效稳定，再使用与普通消息相同的入场动效；重新打开对话后，历史记录仍在恢复时提交的回答也会播放入场动效。工具标签和摘要随内容更新展示；Agent 状态变化和新消息也有过渡。
- 输入框中排队的消息、附件和追踪胶囊（diff 数、导入的 agent、父 agent）在加入和位移时缓动淡入。排队消息发送后，即使与上一轮的完成提示同时出现，也会从排队胶囊的位置升起进入对话。新消息的入场动画只播放一次，自动跟随也始终保持在对话的可滚动范围内。归在新消息动效开关下。
- Agent 对话、workspace、Files、Changes 列表、Markdown 文件预览和所有文本文件 Source 模式的弹性滚动：到顶／到底后轻微拉动，再以阻尼弹簧回到原位。

各类动效可独立关闭；支持 Gentle（220 ms）和 Quick（150 ms）。遵循系统 Reduce Motion 设置。

弹性滚动有独立的 **Elastic scrolling** 开关。支持的 macOS／iOS 浏览器直接沿用平台回弹；Electron 等环境使用近似效果：拉动实时跟手，阻力随视口大小和距离增加，结束后快速归位，快速甩动触边只回弹一次，惯性尾段的小幅波动不会反复拉开列表；已经到顶或到底时，重新施力或分次滚动仍可再次拉动，并从当前位移衔接。横向滚动、缩放和嵌套代码滚动区保留原有行为。Quick 只加快近似效果的归位；原生移动客户端沿用现有滚动。

文件区域包括 Markdown 渲染预览，以及 Markdown、HTML、代码和纯文本等所有文本文件的 Source 模式，支持可编辑与只读视图。Source 回弹让正文、行号和选区一起移动，点击、按键及开始输入法输入时立即复位。HTML 渲染预览在独立 sandbox iframe 内，暂未覆盖；图片沿用原有缩放与拖动手势。

桌面端仍是近似效果：Paseo 的 Electron 窗口尚未开启 `scrollBounce`，客户端插件无法修改这个主进程选项。完全一致的 macOS 回弹需要 Paseo 本身支持。

流式回复使用 Paseo 的 Markdown 组件，新增文字通过淡出的背景遮罩逐段显示；助手回复和 thinking 新增文字的淡入时长随节奏设置变化：Gentle 为 400 毫秒，Quick 为 200 毫秒。行内路径以反斜杠结尾时，收到闭合反引号就会显示路径。普通方括号及区间始终可读，未完整的链接地址和文件引用会等待后续内容。New messages 控制助手回复的文字动效，Tool calls and thinking 控制工具详情的文字动效。关闭 Enable motion 或 New messages 后，Paseo 会使用默认方式呈现流式助手回复。新文字到达时，工具详情从当前高度平滑调整，并在过渡期间裁剪 thinking 文字。收起工具组时，即使对话发生滚动，正在退出的详情也会与工具组保持对齐。长用户消息在 Paseo 提供展开控件之前保持完整可读。完成后恢复 Paseo 默认的时间线条目，不重复播放入场动画。流式更新按界面区域合并处理；发送消息时，跟随输出滚动不会越过对话底部。向上滚动会停止跟随输出的动效，快速滚动期间暂停 workspace 快照复制，停止输入后再更新布局基线。编辑、选字和输入法输入绕过全局动效捕获，编辑器和终端内部更新不触发应用布局扫描。窗口失焦或隐藏时暂停动效和扫描，回来后更新当前布局，不补播后台变化。文件树每次提交只抓取一次有数量上限的快照。

## 安装

需要 **Paseo 0.13.0** 或更高版本，并在目标 daemon 启用插件。适配器基于 0.11.2 开发，并支持 0.16.0-beta.2 的保留式左侧栏容器。

```sh
paseo plugin add git:JasprW/paseo-native-polish
```

在 **设置 → 插件 → Native Polish** 中打开，或在 Command Center 中选择 **Native Polish: motion settings**。

```sh
paseo plugin update paseo-native-polish
paseo plugin disable paseo-native-polish
paseo plugin enable paseo-native-polish
```

## 平台与数据

动效适用于桌面和浏览器客户端；iOS／Android 保留原有原生过渡。适配器依赖 Paseo 的内部 DOM，并在 DOM 不符时安全降级。

插件没有 daemon 后端，也不发送外部请求。退出动效会短暂复制本地可见 DOM；副本不可交互、对辅助技术隐藏，并在过渡后移除。拖动和滚动会中断动效，流式文本及历史消息不会反复播放入场动画。

设置保存在当前客户端的 local storage。停用或卸载插件会清理监听器、样式和动画副本。

## 开发

```sh
git clone https://github.com/JasprW/paseo-native-polish.git
cd paseo-native-polish
npm ci --ignore-scripts
npm run typecheck
paseo plugin install "$PWD"
paseo plugin reload paseo-native-polish
```

使用 Node.js 22.6.0 或更高版本。目录结构、实现说明和贡献方式见 [English README](README.md)、[架构说明](docs/architecture.md) 和 [CONTRIBUTING](CONTRIBUTING.md)。CI 运行类型检查，视觉交互需在 Paseo 中手动检查。

## 许可证

[Apache-2.0](LICENSE)。这是独立的 Paseo 插件。

## 边缘侧栏预览

侧栏收起时，鼠标停在左右窗口边缘 7 px 范围内约 180 ms，会临时浮出真实侧栏，条目像正常展开时一样依次滑入。预览叠加在画布上，不占布局宽度。移开后等待 260 ms 收回；Escape 可立即关闭。标题栏、触控布局、拖动中和已经展开的侧栏不会触发。菜单打开或在侧栏输入框中编辑时保留预览。

功能在客户端运行，本机和远端 workspace 都适用。收起的侧栏在对应窗口边缘预留与触发范围同宽的透明触发区，覆盖 HTML 预览的 iframe 边缘；触发区内的鼠标输入由触发区接收，预览内容和 sandbox 保持原样。移回 HTML 内容时按正常延迟收回侧栏。

Native Polish 设置中的 **Peek at hidden sidebars from screen edges** 可单独关闭。**Edge peek sensitivity** 设置边缘触发范围：4 px（Low）、7 px（Normal）或 14 px（High）。正常按钮与快捷键仍可展开常规侧栏。预览会暂时改变 Paseo 的侧栏可见状态，再在离开、窗口失焦、窗口缩放、禁用和卸载时恢复收起。支持系统减少动态效果。
