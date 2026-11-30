# 22 组件与编辑器

> 课程状态：验收通过
> 覆盖模块：`tui/src/components/*`、`editor-component.ts`、`fuzzy.ts`、`kill-ring.ts`、`undo-stack.ts`、`word-navigation.ts`、`autocomplete.ts`、`layout-node.ts`
> 课程文件：22-tui-components.md
> 本课产出：理解组件如何组合成界面，输入框与编辑器如何处理按键、光标、撤销与自动补全，列表与滚动视图如何布局。

## 1. 构建目标

课程 21 给出了“组件只返回字符串行”的渲染内核。本课要在这个内核上建立可复用的界面部件：

- 文本、间距、盒子、水平/垂直堆叠；
- 单行输入框与多行编辑器；
- 可选列表、设置列表、滚动视图；
- markdown、图片、LaTeX 渲染；
- 模糊搜索、撤销栈、kill ring、自动补全。

这些组件的共同约束是：

1. 只依赖 `Component` 接口与宽度工具，不直接写终端；
2. 输入处理只接收归一后的 `KeyId` 或原始按键字符串；
3. 布局以“给定宽度，返回行”为唯一协议；
4. 视觉样式通过主题函数注入，组件不硬编码颜色。

## 2. A：概念与功能讲解

### 2.1 组合模型

最小组件是 `Text`：把一段字符串按宽度换行，返回行。`Box` 在内容外画边框与内边距。`Stack` 把多个子组件按顺序排列：

```text
VStack: 子组件逐行拼接，可选间距与对齐
HStack: 子组件按列并排，按比例分配宽度
```

`ScrollView` 是一个“窗口”：它持有完整内容，但只渲染可见区域，并维护滚动偏移、滚动条与跟随尾部。

组合的难点不在拼接，而在宽度传播：父组件必须把可用宽度减去边框、内边距、兄弟列宽，再传给子组件；否则子组件会按错误宽度换行。

### 2.2 输入框

`Input` 是单行文本编辑：

- 光标位置、选区、水平滚动；
- 插入、删除、退格；
- 左右移动、Home/End、按词移动；
- 粘贴与多行粘贴折叠；
- 提交回调与取消回调。

它不处理应用级快捷键。应用把按键先交给 `KeybindingsManager`，未消费的再交给输入框。

### 2.3 编辑器

`Editor` 是多行文本编辑，复杂度主要来自：

- 逻辑行与视觉行：一行长文本会折成多行，光标移动要跨视觉行；
- 软换行与水平滚动；
- 选区、复制、剪切、粘贴；
- 撤销/重做栈；
- kill ring（Emacs 风格的剪切环）；
- 按词移动与按词删除；
- 自动补全触发与候选选择；
- 外部编辑器（`$EDITOR`）集成；
- 提交、换行、Tab、缩进。

编辑器把“文本状态”与“渲染状态”分开：状态层负责插入/删除/移动，渲染层负责把状态映射成带光标与颜色的行。这样撤销、测试与命令都能直接操作状态。

### 2.4 markdown

`Markdown` 组件把 markdown 文本转成终端行：

- 标题、段落、列表、引用、代码块、表格；
- 行内加粗、斜体、删除线、链接、行内代码；
- 语法高亮（代码块按语言着色）；
- 流式渲染：未闭合的代码块与列表也能稳定显示；
- LaTeX 公式转文本或占位。

它依赖 `marked` 做解析，输出仍是字符串行。主题负责颜色，组件不关心具体色值。

### 2.5 列表与设置

`SelectList` 渲染可选项、当前高亮、过滤与分页。它只负责显示与移动选中项，选中后的动作由调用方处理。

`SettingsList` 在 `SelectList` 之上增加“设置项类型”：布尔开关、枚举、文本、子菜单。它把用户操作转换成设置变更回调。

### 2.6 模糊搜索

`fuzzy.ts` 实现子序列匹配与打分：

```text
query "abc" 匹配 "a-b-c"、"alpha beta code"
```

分数考虑连续匹配、词首匹配、大小写与位置。自动补全、命令面板、文件选择器共用这套打分。

### 2.7 自动补全

`autocomplete.ts` 定义提供者接口：

```ts
interface AutocompleteProvider {
	getSuggestions(text, cursor): AutocompleteItem[];
}
```

`CombinedAutocompleteProvider` 把多个提供者（slash command、文件路径、技能）合并、去重、排序。编辑器只负责在合适时机调用提供者并把候选项渲染成浮层。

### 2.8 与整体系统的关系

- 课程 21 的 `Component`、`Container`、宽度工具是全部组件的基础。
- 课程 23 的交互模式用 `Editor` 接收输入，用 `Markdown` 渲染助手消息，用 `SelectList`/`SettingsList` 做选择器，用 `ScrollView` 管理聊天记录。
- 课程 20 的扩展 UI 在课程 23 通过覆盖层复用这些组件。

### 2.9 小结

组件层只做“状态 → 字符串行”的映射。输入框、编辑器、列表、markdown 各自管理自己的状态与按键，但共享宽度、主题与组合协议。把这层做稳，交互模式才能只关心业务编排。

## 3. 讨论与确认记录

| 日期 | 类型 | 内容 | 对 B 的影响 |
| --- | --- | --- | --- |
| 2026-11-30 | 用户决定 | 课程 20–22 自主推进，参照原项目并适配现有代码 | B 视为已确认 |
| 2026-11-30 | 范围调整 | 组件按交互模式实际需要分层移植；备用屏布局与终端图像保留占位 | `layout.ts`、`tui-alt-screen.ts`、`terminal-image.ts` 的高级能力后置 |

## 4. B：具体实现规划

### 4.1 原项目实现

| 文件组 | 职责 |
| --- | --- |
| `components/text.ts`、`box.ts`、`spacer.ts`、`stack.ts`、`v-stack.ts`、`h-stack.ts`、`truncated-text.ts` | 基础布局与文本 |
| `components/loader.ts`、`cancellable-loader.ts`、`mouse-region.ts` | 加载指示器与鼠标区域 |
| `components/input.ts`、`editor.ts`、`editor-component.ts` | 单行输入与多行编辑器 |
| `kill-ring.ts`、`undo-stack.ts`、`word-navigation.ts` | 编辑器状态工具 |
| `autocomplete.ts`、`fuzzy.ts` | 自动补全与模糊匹配 |
| `components/markdown.ts`、`latex.ts`、`components/image.ts` | 富文本与图片 |
| `components/select-list.ts`、`settings-list.ts`、`scroll-view.ts` | 列表、设置与滚动 |
| `layout-node.ts` | 组件布局元数据 |

### 4.2 新项目实现建议

1. **基础组件按原项目移植。** Text/Box/Stack 是纯函数式组件，行为稳定，直接复现。
2. **编辑器拆分为状态与渲染。** 保留原项目的多行模型、视觉行、撤销栈与 kill ring；按键匹配改用课程 21 的 `matchesKey`。
3. **自动补全保留提供者组合。** `CombinedAutocompleteProvider` 的合并、去重与排序逻辑直接复现；文件补全先只做路径前缀匹配，后续再接技能与命令。
4. **markdown 引入 `marked`。** 原项目依赖 `marked` 解析；主题着色与代码高亮保留接口，缺少高亮器时退化为纯文本。
5. **LaTeX 先做文本降级。** 原项目有完整排版；本课保留解析入口与降级输出，复杂公式渲染后置。
6. **滚动视图复现可见区计算。** `ScrollView` 的偏移、跟随尾部与滚动条按原项目实现；备用屏的布局节点先只保留基础类型。
7. **主题类型放宽。** 课程 21 的 `Theme` 只有 `fg`/`bg`/`bold`；组件需要的额外色位先用可选字段，课程 23 再统一。
8. **不提前实现交互模式。** 本课只交付组件与其单测，聊天视口、工具渲染与快捷键绑定留给课程 23。

### 4.3 任务拆分

| 任务 | 范围 | 依赖 | 验收 |
| --- | --- | --- | --- |
| T-22-1 | Text、Box、Spacer、Stack、VStack、HStack、TruncatedText | T-21-6 | 宽度传播、边框、对齐、截断测试通过 |
| T-22-2 | Loader、CancellableLoader、MouseRegion | T-22-1 | 动画帧、取消、鼠标区域测试通过 |
| T-22-3 | KillRing、UndoStack、WordNavigation、Fuzzy、Autocomplete | T-21-6 | 撤销、按词移动、模糊打分、候选合并测试通过 |
| T-22-4 | Input、Editor、EditorComponent | T-22-3 | 插入删除、光标、选区、撤销、提交测试通过 |
| T-22-5 | Markdown、LaTeX、Image | T-22-1 | 标题/列表/代码块、流式未闭合、降级测试通过 |
| T-22-6 | SelectList、SettingsList、ScrollView、LayoutNode | T-22-1 | 选中、过滤、滚动、设置变更测试通过 |
| T-22-7 | 导出、测试、changelog、验收 | T-22-1..6 | `npm run check` 与 tui 测试通过 |

### 4.4 决策与待确认

本课不新增偏离原项目的决策；高级备用屏与图像能力后置的原因已在讨论表与 `SOURCE_COVERAGE.md` 记录。
