# 课程大纲与学习进度（LEARNING_PLAN）

本文件是课程顺序、依赖与学习进度的唯一总表。课程内容在 `NN-*.md` 中，构建任务在 `BUILD_PLAN.md` 中。

## 1. 组织原则

课程按"从最小可运行系统到完整产品"的构建顺序组织，不照搬 `my-pi/` 的目录结构。

- 先建立必要的基础能力，再叠加依赖它的上层功能
- 一个原项目模块可以跨多门课程；一门课程可以覆盖多个模块
- 每门课程包含 A 阶段（概念）、讨论记录、B 阶段（实现规划）
- 不提前生成全部课程的详细实现方案；后续课程在学到时再展开 B
- 课程完成与否以用户确认为准

## 2. 课程总表

状态取值：`待学习 / A 学习中 / A 已完成 / B 待确认 / B 已确认 / 实现中 / 待用户验收 / 验收通过`。
`文档` 列表示课程 Markdown 是否已生成，与学习状态分开记录。

| 编号 | 课程 | 学习目标与核心问题 | 系统能力 | 原项目覆盖 | 前置 | 课程文件 | 文档 | 状态 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 00 | 项目全景与构建地图 | 一个编码 Agent 由哪些能力组成？为什么按这个顺序构建？ | 全局认知 | 五包导航、入口、调用链、依赖方向 | 无 | `00-project-overview.md` | 已生成 | 验收通过 |
| 01 | 工程基座 | 如何建立可编译、可测试、可发布的 monorepo？ | 工程骨架 | 根配置、构建脚本、测试设施、包边界 | 00 | `01-engineering-base.md` | 已生成 | 验收通过 |
| 02 | LLM 数据契约 | 一次请求需要哪些数据？如何用一套类型覆盖多个 provider？ | 统一数据模型 | `llm/src/types.ts`、公共导出面 | 01 | `02-core-types.md` | 已生成 | 验收通过 |
| 03 | 流式响应协议 | 如何表达增量文本、工具参数、错误与中止？ | 事件流 | `event-stream.ts`、`json-parse.ts`、`lazy.ts` | 02 | `03-streaming-protocol.md` | 已生成 | 验收通过 |
| 04 | Provider 注册表与模型目录 | 如何登记 provider、查找模型并分发请求？ | 注册与分发 | `ai/src/models.ts`、`providers/*`、`models-store.ts` | 03 | `04-provider-registry.md` | 已生成 | 验收通过 |
| 05 | 第一个 API 适配器（OpenAI 兼容） | 如何把一次真实请求映射成统一事件流？ | 模型接入 | `api/openai-completions.ts`、`simple-options.ts` | 04 | `05-openai-adapter.md` | 已生成 | 验收通过 |
| 06 | 多 API 家族与请求基础设施 | 如何兼容 Anthropic/Responses/Google/Mistral 并处理重试与归一化？ | 适配器矩阵 | `api/*`、`utils/retry.ts`、`transform-messages.ts` | 05 | `06-api-families.md` | 已生成 | 待学习 |
| 07 | API Key 认证与凭据 | 如何解析、存储、注入 API key？ | 认证 | `ai/src/auth/{types,helpers,resolve}.ts`、`coding-agent/src/core/auth-storage.ts` | 04 | `07-auth-and-credentials.md` | 已生成 | 验收通过 |
| 08 | 图像输入与生成（可选） | 多模态输入与图像模型如何接入统一类型？ | 图像能力 | `ai/src/images*.ts`、`api/openrouter-images.ts` | 04 | `08-images.md` | 已生成 | 待学习 |
| 09 | Agent 循环与事件协议 | 如何把"调模型 → 执行工具 → 再调模型"组织成循环？ | 循环控制 | `agent/src/agent-loop.ts`、`types.ts` | 05 | `09-agent-loop.md` | 已生成 | 验收通过 |
| 10 | Agent 状态机与消息队列 | 状态、steering/followUp 队列、中止与继续如何管理？ | 有状态 Agent | `agent/src/agent.ts`、`proxy.ts` | 09 | `10-agent-state.md` | 已生成 | 验收通过 |
| 11 | 工具执行语义 | 串行/并行、参数校验、前后钩子、结果回填如何工作？ | 工具执行 | `agent-loop.ts` 工具段、`ai/src/utils/validation.ts` | 09 | `11-tool-execution.md` | 已生成 | 验收通过 |
| 12 | 内置工具 | 如何安全地读写文件、搜索代码、执行命令？ | 动手能力 | `coding-agent/src/core/tools/*`、`bash-executor.ts` | 11 | `12-builtin-tools.md` | 已生成 | 验收通过 |
| 13 | 会话持久化与分支 | JSONL 会话、消息树、分支切换、上下文重建如何实现？ | 会话存储 | `session-manager.ts`、`messages.ts`、`session-export.ts` | 10 | `13-session-persistence.md` | 已生成 | 验收通过 |
| 14 | 提示、上下文与技能 | 系统提示、AGENTS.md、技能、提示模板如何发现、解析与装载？ | 上下文构造 | `system-prompt.ts`、`resource-loader.ts`、`skills.ts`、`prompt-templates.ts`、`source-info.ts`、`package-manager.ts`（资源解析部分） | 13 | `14-prompts-context-skills.md` | 已生成 | 验收通过 |
| 15 | 上下文压缩与分支摘要 | 超出上下文窗口时如何压缩并保持可继续？ | 长会话 | `core/compaction/*`、`ai/src/utils/estimate.ts` | 14 | `15-compaction.md` | 已生成 | 验收通过 |
| 16 | CLI、配置与项目信任 | 参数、设置分层、项目信任、首次启动如何组织？settings 如何填充资源快照？ | 启动与配置 | `cli/*`、`main.ts`、`config.ts`、`settings-manager.ts`、`project-trust.ts` | 14 | `16-cli-config-trust.md` | 已生成 | 验收通过 |
| 17 | AgentSession 编排 | 如何把 Agent、会话、工具、扩展、压缩串成会话核心抽象？ | 会话编排 | `agent-session.ts`、`agent-session-runtime.ts`、`agent-session-services.ts`、`sdk.ts` | 15, 16 | `17-agent-session.md` | 已生成 | 验收通过 |
| 18 | 模型运行时与解析 | 模型选择、动态目录、自定义 provider 如何工作？ | 模型运行时 | `core/model-*.ts`、`provider-composer.ts` | 16 | `18-model-runtime.md` | 已生成 | 验收通过 |
| 19 | 运行模式 | print、JSON 事件流、RPC 三种非交互模式如何实现？ | 集成接口 | `modes/print-mode.ts`、`json-event.ts`、`modes/rpc/*` | 17 | `19-run-modes.md` | 已生成 | 验收通过 |
| 20 | 扩展系统与包管理 | 扩展如何加载、执行、挂 UI 钩子？pi 包如何安装并把包内资源交给 resolver？ | 扩展生态 | `core/extensions/*`、`package-manager.ts`、`pi-manifest.ts` | 17 | `20-extensions-packages.md` | 已生成 | 验收通过 |
| 21 | 终端与渲染内核 | 终端能力、布局、帧差分、输入解析如何实现？ | TUI 基础 | `tui/src/tui.ts`、`layout.ts`、`terminal.ts`、`keys.ts` | 01 | `21-tui-core.md` | 已生成 | 验收通过 |
| 22 | 组件与编辑器 | 文本、输入、列表、编辑器、markdown 如何组合？ | TUI 组件 | `tui/src/components/*`、`editor-component.ts` | 21 | `22-tui-components.md` | 已生成 | 验收通过 |
| 23 | 交互模式 | 聊天视口、工具渲染、主题、选择器、快捷键如何组织？ | 交互体验 | `modes/interactive/*`、`core/keybindings.ts` | 20, 22 | `23-interactive-mode.md` | 已生成 | 验收通过 |
| 24 | 构建、发布与评测 | 打包、原生模块、CI、模型代码生成、evals 如何运作？ | 工程设施 | `scripts/*`、`packages/evals/*`、workflows、native | 全部 | `24-build-release-evals.md` | 已生成 | 验收通过 |

## 3. 学习进度

| 项 | 状态 |
| --- | --- |
| 当前课程 | 无（已生成课程全部验收；课程 06 暂缓） |
| 已完成课程 | 00（约定类）、01（工程基座）、02（LLM 数据契约）、03（流式响应协议）、04（Provider 注册表）、05（API adapter）、07（API Key 认证与凭据）、09（Agent 循环与事件协议）、10（Agent 状态机）、11（工具执行语义）、12（内置工具）、13（会话持久化与分支）、14（提示、上下文与技能）、15（上下文压缩与分支摘要）、16（CLI、配置与项目信任）、17（AgentSession 编排）、18（模型运行时与解析）、19（运行模式）、20（扩展系统与包管理）、21（终端与渲染内核）、22（组件与编辑器）、23（交互模式）、24（构建、发布与评测） |
| 已完成 A 的课程 | 00、01、02、03、04、05、07、09、10、11、12、13、14、15、16、17、18、19、20、21、22、23、24 |
| 已确认 B 的课程 | 00、01、02、03、04、05、07、09、10、11、12、13、14、15、16、17、18、19、20、21、22、23、24 |
| 已生成文档 | 00–24 |
| 已实现课程 | 01、02、03、04、05、07、09、10、11、12、13、14、15、16、17、18、19、20、21、22、23、24 |
| 已跳过课程 | 08（用户决定跳过，不实现图像生成） |
| 当前阶段 | 课程 00–24 的复现范围已验收；课程 06 暂缓，课程 08 跳过，llama 本地模型舍弃 |

## 4. 待确认前提索引

这些事项会影响对应课程的设计，在学到该课程时讨论并记录到课程 Markdown，不在此处展开。

| 事项 | 对应课程 |
| --- | --- |
| 许可证 | 01 |
| 首批真实 API 支持范围 | 05、06 |
| 图像输入/生成/剪贴板范围 | 08（课程跳过；图像生成不实现，见 D-013） |
| 会话格式是否与原项目双向兼容 | 13 |
| TUI 全屏、鼠标、图片、原生模块范围 | 21 |
| 扩展 UI 钩子与包管理范围 | 20 |
| evals 范围（已确认：只做 smoke/文档，不含 SWE-bench，见 D-104） | 24 |

## 5. 课程生成规则

- 当前生成到 14；15 起的课程在学到前不提前写详细 B。
- 每批生成后检查：编号连续、文件名一致、前置依赖已完成或已生成、覆盖范围无遗漏。
- 新增课程或调整顺序时，同步更新本表、`SOURCE_COVERAGE.md` 的课程列与 `BUILD_PLAN.md` 的依赖。
- 项目决策统一记录在 `BUILD_PLAN.md` 决策表；本文件不重复记录决策。
