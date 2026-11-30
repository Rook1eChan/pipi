# Changelog

## [Unreleased]

### Breaking Changes

### Added

- 初始化 `@pipi/tui` 包骨架。
- 新增终端文本工具：列宽、ANSI 感知的切片、截断、换行与行合成。
- 新增按键解析：传统序列、Kitty 协议、修饰键与 `matchesKey`/`parseKey`。
- 新增 `StdinBuffer`：转义序列超时、粘贴与鼠标事件切分。
- 新增 `ProcessTerminal`：raw mode、输入、resize、光标与终端能力。
- 新增 `KeybindingsManager`：默认键位、用户覆盖与冲突诊断。
- 新增 `TuiBase`、`Container` 与主屏差量渲染 `TuiMainScreen`；覆盖层、焦点与鼠标路由可用。
- 新增终端颜色响应解析与终端图像能力占位。
- 新增基础组件：`Text`、`Box`、`Spacer`、`Stack`、`VStack`、`HStack`、`TruncatedText`。
- 新增 `Loader`、`CancellableLoader`、`MouseRegion`。
- 新增 `Input`、`Editor`、`EditorComponent`，以及 `KillRing`、`UndoStack`、`WordNavigation`。
- 新增 `Markdown`、`LaTeX` 降级渲染、`Image` 组件与 `SelectList`、`SettingsList`、`ScrollView`。
- 新增 `Fuzzy` 匹配与 `CombinedAutocompleteProvider`。
- 新增 `LayoutNode` 基础类型。
- 新增备用屏 `TuiAltScreen`、布局引擎、搜索与闪烁组件。

### Changed

### Fixed

### Removed
