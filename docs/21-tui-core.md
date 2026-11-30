# 21 终端与渲染内核

> 课程状态：验收通过
> 覆盖模块：`tui/src/utils.ts`、`keys.ts`、`terminal-colors.ts`、`stdin-buffer.ts`、`terminal.ts`、`keybindings.ts`、`tui.ts`、`tui-main-screen.ts`、`index.ts`；`layout.ts`、`tui-alt-screen.ts`、`terminal-image.ts` 后置
> 课程文件：21-tui-core.md
> 本课产出：理解终端 TUI 如何从组件树生成字符帧、如何做差量刷新、如何解析按键与终端输入。

## 1. 构建目标

CLI 的文本输出只需要 `console.log`。交互式 TUI 面对的是另一种介质：

- 终端是一块固定列宽的字符网格，光标可以移动，颜色与样式由 ANSI 转义序列控制；
- 输入不是一行文本，而是按键字节流，方向键、Ctrl 组合、粘贴、鼠标都混在其中；
- 屏幕不能每次重画，否则会闪烁，必须只写变化的部分；
- 终端尺寸会变化，组件要能按新宽度重新布局。

这些问题的共同点是：它们都属于“如何把抽象 UI 稳定地映射到一块会变的字符网格”。本课只做这一层内核，不做聊天界面、不做主题、不做具体业务组件。

本课主线：

```text
Component 树
  → render(width) 生成逻辑行
  → 合成、裁剪、叠加 overlay
  → 与上一帧做行级 diff
  → 通过 Terminal 写 ANSI 控制序列
```

输入方向相反：

```text
stdin 字节流
  → StdinBuffer 按转义序列边界切分
  → keys.ts 解析成按键 id
  → KeybindingsManager 匹配动作
  → 当前焦点组件 handleInput
```

## 2. A：概念与功能讲解

### 2.1 为什么需要字符宽度计算

终端里的“宽度”不是字符串长度。一个汉字通常占两列，组合字符可能占零列，ANSI 颜色码不占列但会打断字符串。布局、截断、换行、光标定位都依赖同一个函数：

```ts
visibleWidth("你好") === 4;
visibleWidth("\x1b[31mred\x1b[0m") === 3;
```

`utils.ts` 因此包含一套按 grapheme（用户感知字符）与东亚宽度计算列数的工具，以及在这些工具之上的：

- `sliceByColumn` / `sliceWithWidth`：按列切片，保留 ANSI 状态；
- `truncateToWidth`：按列截断并补省略号；
- `wrapTextWithAnsi`：按列换行，保留颜色；
- `normalizeTerminalOutput`：统一换行与制表符；
- `extractSegments` / `compositeTuiLine`：把多段带 ANSI 的文本按列拼成一行。

没有这套基础，组件各自用 `string.length` 计算，宽字符、emoji、颜色都会错位。

### 2.2 按键解析

终端按键有两套编码：

- 传统 ANSI 转义序列，例如方向键是 `\x1b[A`，Ctrl+C 是 `\x03`；
- Kitty 键盘协议，能区分按下、重复、释放，并携带更多修饰键信息。

`keys.ts` 的职责是把不同终端的字节流归一成稳定的 `KeyId`：

```ts
type KeyId = "enter" | "escape" | "ctrl+c" | "alt+left" | ...;
```

核心函数：

- `parseKey(data)`：把一段原始输入转成可读的键名；
- `matchesKey(data, "ctrl+p")`：判断输入是否匹配某个键；
- `isKeyRelease` / `isKeyRepeat`：识别 Kitty 事件类型；
- `decodeKittyPrintable` / `decodePrintableKey`：从转义序列里还原可打印字符，供粘贴与输入框使用。

终端协议差异很多：Windows Terminal、iTerm2、Kitty、tmux 对同一按键可能发不同序列。`keys.ts` 用一组解析分支覆盖这些差异，业务代码只面对 `KeyId`。

### 2.3 StdinBuffer

`process.stdin` 的 `data` 事件不保证一次就是一个按键。一次读取可能包含：

- 半个转义序列；
- 多个按键；
- 一段粘贴文本；
- 鼠标事件。

`StdinBuffer` 负责把字节流切成完整事件。它要处理转义序列的超时：单独收到 `\x1b` 时，无法立刻判断是 Escape 键还是某个序列的开头，必须等待极短时间再决定。

### 2.4 Terminal

`Terminal` 是平台适配层：

- 进入/退出 raw mode；
- 监听 `data` 与 `resize`；
- 写 stdout；
- 查询终端能力（颜色、背景色、Kitty 协议）；
- 隐藏/显示光标；
- 可选进入 alternate screen。

`terminal-colors.ts` 解析终端对背景色与配色方案的查询响应，让主题能根据亮色/暗色背景选择颜色。

### 2.5 组件与容器

TUI 的最小单元是 `Component`：

```ts
interface Component {
	render(width: number): string[];
	handleInput?(data: string): void;
	invalidate?(): void;
	dispose?(): void;
}
```

`Container` 持有子组件，按顺序拼接它们的输出。更复杂的组件（输入框、编辑器、列表、markdown）都在课程 22。

组件只负责“给我宽度，我返回若干行字符串”，不关心终端、光标和差分。这个约束让组件可以单测，也让渲染器可以自由选择主屏或备用屏。

### 2.6 TuiBase 与差量渲染

`TuiBase` 是渲染循环的核心：

1. 组件树变化时调用 `requestRender()`；
2. 合并同一帧内的多次请求，避免重复渲染；
3. 调用根组件的 `render(width)` 得到新帧；
4. 与上一帧逐行比较，只写变化的行；
5. 处理光标位置、overlay、焦点与鼠标区域；
6. 通过 `Terminal` 写到终端。

差量渲染的关键不是“算出新帧”，而是“只移动必要的行、只重写变化的行”。它需要知道上一帧的每一行内容、光标最终位置、以及当前是否在 alternate screen。

`TuiMainScreen` 是把新帧追加到主屏滚动的实现；`TuiAltScreen` 则占据整屏、支持滚动视图与覆盖层。本课先实现主屏路径，备用屏与布局节点留到交互模式课程，因为它们的消费者是聊天界面与全屏选择器。

### 2.7 覆盖层、焦点与输入路由

覆盖层（overlay）是浮在基础内容之上的组件，例如选择器、确认框。渲染器需要：

- 按锚点与尺寸计算覆盖区域；
- 把覆盖层的行合成到基础帧上；
- 维护覆盖层的显示/隐藏句柄；
- 在输入时优先把按键交给最上层可聚焦组件。

焦点是一个组件引用。`handleInput` 沿焦点链传递；容器可以把输入转发给子组件。这个机制让输入框、列表、编辑器共享同一套按键分发。

### 2.8 与整体系统的关系

- 课程 20 的扩展 UI 需要 `TUI`、`Component`、`EditorComponent` 等类型；本课把占位类型替换成真实实现。
- 课程 22 的组件全部建立在 `Component`、`Container` 与宽度工具上。
- 课程 23 的交互模式用 `TuiMainScreen` 渲染聊天记录、工具输出与输入框，并把扩展 UI 接到覆盖层。

### 2.9 小结

TUI 内核解决三个稳定问题：列宽计算、按键归一、差量渲染。组件只产出字符串行，终端适配层只负责读写，渲染器负责把两者接起来。把这三层分开，后续组件与交互模式才能独立演进。

## 3. 讨论与确认记录

| 日期 | 类型 | 内容 | 对 B 的影响 |
| --- | --- | --- | --- |
| 2026-11-30 | 用户决定 | 课程 20–22 自主推进，参照原项目并适配现有代码 | B 视为已确认 |
| 2026-11-30 | 范围调整 | 课程 21 先做主屏渲染内核；备用屏、布局节点与终端图像在交互模式课程按需补齐 | `tui-alt-screen`、`layout`、`terminal-image` 后置，见 `SOURCE_COVERAGE.md` |

## 4. B：具体实现规划

### 4.1 原项目实现

| 文件 | 职责 |
| --- | --- |
| `utils.ts` | 列宽、ANSI 处理、按列切片/截断/换行、行合成 |
| `keys.ts` | 传统序列与 Kitty 协议解析、`KeyId`、`matchesKey`、可打印字符解码 |
| `terminal-colors.ts` | OSC 11 背景色与配色方案响应解析 |
| `stdin-buffer.ts` | stdin 字节流切分、转义序列超时、粘贴与鼠标事件 |
| `terminal.ts` | raw mode、输入监听、resize、写 stdout、光标与终端能力 |
| `keybindings.ts` | 默认键位、用户覆盖、冲突检测 |
| `tui.ts` | `Component`、`Container`、`TuiBase`、overlay、焦点、渲染调度 |
| `tui-main-screen.ts` | 主屏差量渲染与滚动输出 |
| `index.ts` | 公共导出面 |

原项目的备用屏与图像模块依赖较多：`tui-alt-screen.ts` 依赖布局、滚动视图、搜索覆盖层；`terminal-image.ts` 依赖 Kitty/iTerm2 图像协议与原生能力。本课不引入这些依赖。

### 4.2 新项目实现建议

1. **先移植无依赖工具。** `utils.ts`、`keys.ts`、`terminal-colors.ts`、`stdin-buffer.ts` 与业务无关，按原项目实现。原因：它们是所有组件的基础，行为必须稳定。
2. **宽度计算引入 `get-east-asian-width`。** 原项目用它判断东亚宽字符；手写表容易与终端不一致。原因：这是纯数据依赖，风险低。
3. **原生模块留空。** `native-platform.ts`、`native-modifiers.ts` 在课程 24 处理；`terminal.ts` 用空实现替代剪贴板与原生修饰键探测。原因：当前环境不需要原生二进制，先保证纯 Node 可用。
4. **终端图像做空实现。** `terminal-image.ts` 只提供 `isImageLine`、能力查询与空渲染函数，保证 `tui.ts` 编译；课程 22/24 再实现。原因：图像属于可选能力，不能阻塞文本渲染。
5. **主屏优先。** 实现 `TuiBase`、`Container`、overlay 与 `TuiMainScreen`；`TuiAltScreen` 与 `layout.ts` 后置到交互模式课程。原因：聊天界面先跑通主屏，备用屏用于全屏搜索等后续功能。
6. **键位管理器可注入配置。** `KeybindingsManager` 接受用户覆盖并做冲突诊断，默认键位保持原项目名称。原因：课程 23 的交互模式直接复用。
7. **测试用内存终端。** 测试不依赖真实 TTY，用记录写入的 fake terminal 验证差量输出、光标与按键分发。原因：CI 没有终端。

### 4.3 任务拆分

| 任务 | 范围 | 依赖 | 验收 |
| --- | --- | --- | --- |
| T-21-1 | `utils.ts`、`keys.ts` | T-20-7 | 宽字符宽度、切片、截断、按键匹配测试通过 |
| T-21-2 | `terminal-colors.ts`、`stdin-buffer.ts` | T-21-1 | 颜色响应解析、转义序列切分、粘贴测试通过 |
| T-21-3 | `terminal.ts`、原生占位、`terminal-image` 空实现 | T-21-2 | raw mode 启停、写入、resize、能力查询测试通过 |
| T-21-4 | `keybindings.ts` | T-21-1 | 默认键位、覆盖、冲突检测测试通过 |
| T-21-5 | `tui.ts`、`tui-main-screen.ts` | T-21-3、T-21-4 | 帧渲染、差量输出、overlay、焦点、输入分发测试通过 |
| T-21-6 | `index.ts`、测试、changelog、验收 | T-21-1..5 | `npm run check` 与 tui/harness 测试通过 |

### 4.4 决策与待确认

本课不新增偏离原项目的决策。备用屏、布局节点与终端图像后置的原因已记录在讨论表与 `SOURCE_COVERAGE.md`。
