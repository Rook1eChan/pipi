# 17 AgentSession 编排

> 课程状态：验收通过
> 覆盖模块：`core/agent-session.ts`、`agent-session-runtime.ts`、`agent-session-services.ts`、`usage-totals.ts`、`sdk.ts`
> 课程文件：17-agent-session.md
> 本课产出：把 Agent 循环、会话存储、配置、资源、模型、工具与扩展组装成由所有运行模式共享的会话核心抽象。

---

## 0. 阅读前

| 术语 | 含义 |
| --- | --- |
| Agent | 课程 09/10 的循环与状态机，只负责“调模型 → 执行工具 → 再调模型”。 |
| AgentSession | 会话核心抽象，包住 Agent，负责持久化、模型切换、压缩、扩展、统计与导出。 |
| Runtime | 管理“当前会话”的对象，负责新建、恢复、分叉、导入以及切换时重建服务。 |
| Services | 绑定某个 `projectDir` 的基础设施：settings、model runtime、resource loader。 |
| composition root | 装配入口：把各个服务组装成可运行对象的地方。 |
| prompt | 一条用户输入，进入 Agent 的循环。 |
| steering | 运行中插队的消息，在下一次模型调用前注入。 |
| followUp | 当前回复结束后再处理的消息，会开启新一轮。 |
| custom message | 扩展注入的上下文消息，可展示或不展示。 |
| session entry | 会话文件中的一条记录，课程 13 已实现。 |
| rebind | 切换会话后，把 UI、扩展与事件重新挂到新会话。 |

---

## 1. 构建目标

课程 09–16 已经有了循环、状态机、会话存储、工具、压缩、配置与资源。它们各自能工作，但还不能直接组成一个完整系统：

- `Agent` 不知道怎么落盘，也不知道什么时候压缩
- `SessionManager` 只负责记录，不知道怎么触发模型或工具
- `ResourceLoader` 只提供提示与资源，不知道会话切换
- `SettingsManager` 只提供配置，不知道模型回退
- 扩展需要工具、命令、事件与 UI 钩子

本课的目标是把这些部件装成一个长期运行的会话：

1. 一条输入能走完 Agent 循环，并把消息写入会话
2. 模型、思考档位、工具可以在运行中切换
3. 上下文接近窗口时自动压缩，失败可重试
4. 切换、恢复、分叉会话时重建绑定 `projectDir` 的服务
5. 扩展能注册工具、命令、钩子，并收到会话事件
6. 上层只面对一个 `AgentSession`，不需要自己拼这些部件

---

## 2. A：概念与功能讲解

### 2.1 分层：循环、会话、运行时、服务

```text
Agent                    循环与状态机
  ↑
AgentSession             会话核心抽象：持久化、模型、工具、压缩、扩展
  ↑
AgentSessionRuntime      当前会话的替换与生命周期
  ↑
AgentSessionServices     绑定 projectDir 的 settings / model / resource
  ↑
createAgentSession       装配入口（原项目 sdk.ts）
```

各层职责：

| 层 | 负责 | 不负责 |
|---|---|---|
| Agent | 模型请求、工具执行、事件、队列 | 文件持久化、压缩、模型选择 |
| AgentSession | 会话行为、模型/工具切换、压缩、扩展、统计 | 创建自身依赖 |
| Runtime | 新建/恢复/分叉/导入，切换时重建 | 单次对话的细节 |
| Services | settings、model runtime、resource loader | 会话本身 |
| Factory | 解析默认值、恢复状态、构造 Agent 与 Session | 长期运行 |

拆成多层的原因是“生命周期不同”：

- 服务跟 `projectDir` 走，换目录就要重建
- 会话跟文件走，换会话不需要重建所有服务
- Agent 跟一次运行走，中断后可以继续

### 2.2 装配入口：默认值与恢复

`createAgentSession` 是高层入口。它做四类事：

1. **解析目录**：`projectDir`、`agentDir`
2. **准备依赖**：复用或创建 `ModelRuntime`、`SettingsManager`、`SessionManager`、`ResourceLoader`
3. **恢复状态**：会话里保存的模型、思考档位；没有就按 settings 默认值与可用模型选择
4. **构造对象**：创建 `Agent`，注入 `streamFn`、`convertToLlm`、扩展钩子，再创建 `AgentSession`

模型选择顺序：

```text
调用方显式传入的 model
→ 会话里保存的 model（且当前有可用认证）
→ settings 默认 provider/model
→ 第一个可用模型
```

思考档位同理：会话保存值 → 模型级覆盖 → 全局默认 → 夹到模型能力范围。

工具选择：

```text
tools 白名单
→ settings.defaultTools
→ 默认内置工具 read/bash/edit/write
再减去 excludeTools
```

文件命名说明：原项目把这个入口放在 `core/sdk.ts`，同时承担工厂与公共再导出，容易让人误以为只服务外部 SDK。本项目按 D-091 使用 `factory.ts`，公共导出由 `index.ts` 负责。

### 2.3 服务层：绑定 projectDir 的三件套

`AgentSessionServices` 包含：

- `settingsManager`
- `modelRuntime`
- `resourceLoader`
- `diagnostics`

它们都与 `projectDir` 绑定：

- settings 读项目配置与信任状态
- model runtime 读认证与模型目录
- resource loader 加载项目规则、技能、模板与扩展

服务层还负责把扩展注册的 provider 写进 model runtime，并把失败转成诊断，而不是让启动整体失败。

拆出服务层的目的：切换会话时可以先决定新的 `projectDir`，再重建整套服务，最后创建新会话。

### 2.4 Runtime：会话替换

`AgentSessionRuntime` 持有“当前会话 + 当前服务”，并提供：

- `switchSession(path)`：打开已有会话
- `newSession()`：新建会话
- `fork(entryId)`：从某条记录分叉
- `importFromJsonl(path)`：导入外部 JSONL
- `dispose()`：清理当前会话

替换流程统一为：

```text
1. 发 session_before_switch / session_before_fork，扩展可取消
2. 记录旧会话文件
3. 关闭旧会话（扩展 shutdown、取消订阅）
4. 根据新会话的 projectDir 重建 services
5. 创建新 AgentSession
6. rebind：把 UI、扩展、监听器重新挂到新会话
```

如果新会话来自另一个项目，`projectDir` 会变化，因此 settings、模型运行时、资源都要重建。这就是 runtime 存在的核心原因。

### 2.5 AgentSession 的状态与访问器

`AgentSession` 对外暴露少量只读状态：

- `model`、`thinkingLevel`
- `isStreaming`、`isIdle`、`isCompacting`、`isRetrying`
- `messages`
- `sessionId`、`sessionFile`、`sessionName`
- `scopedModels`、`promptTemplates`
- `pendingMessageCount`
- `getContextUsage()`
- `getSessionStats()`

写操作通过方法进行，避免外部直接改内部状态。

### 2.6 输入、队列与中止

一次用户输入：

```text
submitUserInput(text)
  → 处理技能命令、@file、图片
  → 组装消息
  → 交给 agent.prompt
  → 订阅事件、落盘、扩展钩子
```

运行中的两种队列：

- `steer(text)`：插队，下一次模型调用前注入
- `followUp(text)`：本轮结束后再处理，会开启新一轮

还有两类不进入普通队列的消息：

- `pendingNextTurnMessages`：随下一次用户输入一起作为上下文
- `pendingCustomMessages`：运行中注入，等当前轮工具结果之后再刷入

本课只实现 `steer` 与 `followUp`；`pendingNextTurnMessages` 与 `pendingCustomMessages` 依赖扩展系统，后置课程 20。

`abort()` 中止当前运行；`waitForIdle()` 等到空闲。队列变化会发 `queue_update` 事件。

### 2.7 事件：内部处理与外部展示分开

AgentSession 订阅 Agent 的全部事件，先做内部处理：

```text
message_end
  ├─ 写入 SessionManager
  ├─ 通知扩展
  └─ 记录最后一条 assistant，供运行结束后的压缩/重试判断
```

然后转发给外部监听器。压缩与重试在运行结束后或下一轮请求前检查，不在 `message_end` 里直接改上下文。事件分两类：

- Agent 事件：`message_start`、`message_update`、`tool_execution_*`、`turn_*`
- Session 事件：`agent_settled`、`queue_update`、`compaction_*`、`auto_retry_*`、`summarization_retry_*`、`entry_appended`、`session_info_changed`、`session_tree`、`thinking_level_changed`

监听器按注册顺序串行 `await`，异常向上冒泡。这样 UI、日志与扩展看到的是同一套顺序。

### 2.8 持久化与树导航

会话写入发生在 AgentSession 内部：

- 用户消息、助手消息、工具结果追加为 entry
- 模型与思考档位变化单独记录
- 会话名写入 `session_info`

树导航：

- `navigateTree(entryId)` 切换 leaf
- 离开一条分支时可以生成 branch summary
- 导航后重建 `agent.state.messages`
- 发 `session_tree` 事件给扩展与 UI

这部分直接复用课程 13/15 的存储与摘要能力。

### 2.9 压缩与重试

自动压缩有三个触发点：

- 下一轮模型请求前检查阈值
- 一次运行结束后检查阈值
- 模型报告溢出或长度截断且可恢复

手动压缩：

- `/compact`、RPC、扩展调用 `compact()`
- 先中止当前运行，再准备、生成摘要、写入压缩条目

重试：

- 模型错误按 retry 设置自动重试
- 摘要失败按同一策略重试
- 重试过程发 `auto_retry_*` / `summarization_retry_*` 事件

压缩与重试都在 AgentSession 里编排，因为它们需要同时看模型、上下文、会话与扩展状态。

### 2.10 工具与扩展

AgentSession 维护两组工具信息：

- `ToolDefinition`：schema、执行函数、提示片段、渲染器
- `AgentTool`：Agent 循环直接调用的形态

激活工具由名字控制：

```text
initialActiveToolNames
allowedToolNames
excludedToolNames
```

扩展通过 `bindExtensions` 注入：

- UI 上下文
- 运行模式
- 命令上下文
- 中止与关闭处理器
- 错误监听

扩展还能注册工具、命令、快捷键、provider 与事件钩子。AgentSession 负责把工具注册进 Agent，把钩子挂到 Agent 的回调上。

### 2.11 系统提示与资源重载

系统提示由 `buildSystemPrompt` 拼装，AgentSession 负责提供输入：

- 已加载的技能
- 项目规则
- 工具 snippets 与 guidelines
- loader 的系统提示与追加提示

`reload()` 重新加载 settings 与资源，并重建工具与系统提示，保证技能、模板与项目规则的变化生效。

### 2.12 统计、上下文占用与导出

- `getContextUsage()`：优先用压缩后的新 usage；没有就返回未知
- `getSessionStats()`：消息数、token、费用、上下文占用
- `exportToHtml()`、`exportToJsonl()`：把当前分支导出

HTML 导出依赖主题与渲染器，后置课程 23；本课实现 `exportToJsonl()`。

这些是会话级能力，不属于 Agent 循环。

### 2.13 与整体系统的关系

```text
课程 09/10  Agent 循环与状态机
      ↓
课程 13/15  会话存储、压缩、分支摘要
      ↓
课程 14/16  资源加载、配置与信任
      ↓
本课        AgentSession / Runtime / Services / Factory
      ↓
课程 18     模型运行时
课程 19     运行模式
课程 20     扩展系统
课程 23     TUI 交互
```

AgentSession 是会话层的中枢：往上给模式层与 UI 提供统一接口，往下把 Agent、存储、资源与扩展串起来。

### 2.14 设计取舍

| 取舍 | 原因 |
|---|---|
| Agent 与会话分离 | 循环可独立测试；会话负责会话级行为 |
| Runtime 独立于 Session | 会话替换需要重建服务与重新绑定 |
| Services 跟 projectDir 走 | 切换项目时配置、资源、模型目录都变 |
| 事件先内部处理再转发 | 落盘、压缩、扩展必须在 UI 看到之前完成 |
| 模型与思考档位写入会话 | 恢复时保持上次状态 |
| 工具用定义优先 | 提示、渲染、执行共用一份描述 |
| 工厂入口不叫 sdk | 它是装配层，不是专用 SDK 包装 |

### 2.15 小结

| 结论 | 说明 |
|---|---|
| 四层职责 | Agent 循环、Session 编排、Runtime 替换、Services 绑定目录 |
| 装配入口负责默认值与恢复 | 模型、思考、工具、会话状态 |
| Runtime 处理换会话 | 先判定、再关闭旧会话、重建服务、重新绑定 |
| 事件有内部与外部两阶段 | 保证落盘与扩展先于 UI |
| 压缩与重试在 Session 层 | 需要同时访问模型、上下文、会话与扩展 |
| 扩展通过绑定接入 | 工具、命令、钩子、UI 都挂在 Session 上 |

---

## 3. 讨论与确认记录

| 日期 | 类型 | 内容 | 对 B 的影响 |
| --- | --- | --- | --- |
| 2026-11-29 | 命名 | `sdk.ts` 改为 `factory.ts`（D-091） | B 的文件划分按新命名 |
| 2026-11-29 | 进度 | 课程 16 验收通过，开始课程 17 A | 待 A 完成后讨论 B |
| 2026-11-30 | 学习 | 用户读完 A | 进入 B 讨论 |
| 2026-11-30 | 确认 | ModelRuntime 与扩展用接口隔离；压缩与重试本课做；切换只提供 rebind 回调 | B 通过，写入 D-092 至 D-094 |
| 2026-11-30 | 审查 | 补齐自动/手动压缩、溢出恢复、重试事件、切换语义、统计与上下文占用；装配文件按 D-091 命名为 `factory.ts` | B 4.2、4.4、4.5 同步更新 |
| 2026-11-30 | 命名 | 工厂文件由 `agent-session-factory.ts` 改为 `factory.ts` | D-091 修订，B 目录同步 |
| 2026-11-30 | 验收 | 用户验收通过课程 17 | 进入课程 18 A |

---

## 4. B：具体实现规划

> B 已确认（2026-11-30）；实现完成（2026-11-30），待用户验收。任务 T-17-1 至 T-17-5；决策见 `BUILD_PLAN.md` D-091 至 D-094。

### 4.1 原项目实现

| 文件 | 职责 |
| --- | --- |
| `core/sdk.ts` | 会话装配入口；解析默认值、恢复模型与思考档位、选择工具、构造 Agent 与 AgentSession |
| `core/agent-session-services.ts` | 绑定 cwd 的 settings / model / resource 三件套与诊断 |
| `core/agent-session.ts` | 会话核心抽象：输入、队列、事件、持久化、模型与工具切换、压缩、重试、扩展、树导航、统计与导出 |
| `core/agent-session-runtime.ts` | 当前会话的替换：resume / new / fork / import，切换时重建服务并 rebind |
| `core/usage-totals.ts` | 累计会话 token 与费用，供统计与页脚使用 |

关键行为：

1. 构造 `AgentSession` 时订阅 Agent 事件，安装工具钩子与下一轮刷新，构建系统提示与工具集合。
2. Agent 事件先做内部处理：写入 SessionManager、通知扩展、检查压缩与重试；之后转发给外部监听器。
3. 用户输入支持普通 prompt、steering、followUp、随下一轮注入的 custom 消息。
4. 模型与思考档位可运行中切换，并写入会话条目；恢复时优先使用会话记录。
5. 压缩分阈值、溢出、手动三种；摘要失败可重试，过程有事件。
6. 会话树导航会切换 leaf、重建消息、生成分支摘要。
7. Runtime 切换会话时先发扩展事件，关闭旧会话，按新 cwd 重建服务，创建新会话，最后 rebind UI 与监听器。
8. 装配入口同时是公共导出面，命名容易误导；本项目按 D-091 使用 `factory.ts`。

### 4.2 新项目实现

目录：

```text
packages/harness/src/agent-session/
├── types.ts                    AgentSessionConfig、AgentModelRuntime、扩展接缝
├── events.ts                   AgentSessionEvent、宿主生命周期事件
├── services.ts                 绑定 projectDir 的 services
├── session.ts                  AgentSession
├── runtime.ts                  AgentSessionRuntime
└── factory.ts                  createAgentSession
```

另有 `packages/harness/src/usage-totals.ts`，负责统计 token 与费用。

接缝：

```ts
interface AgentModelRuntime {
  getModel(provider: string, modelId: string): Model | undefined;
  hasConfiguredAuth(provider: string): boolean;
  getAuth(model: Model): Promise<AuthResult | undefined>;
  streamSimple(model, context, options?): AssistantMessageEventStream;
}

interface AgentExtensionHost {
  bind?(session: unknown): void | Promise<void>;
  emit?(event: AgentSessionEvent): void | Promise<void>;
  emitExtensionEvent?<T>(event: AgentSessionHostEvent): Promise<T | undefined>;
  hasHandlers?(eventType: string): boolean;
  invalidate?(reason: string): void;
}
```

本课默认提供空扩展实现；`session_before_switch`、`session_before_fork`、`session_shutdown` 由宿主处理，课程 20 接入真实 runner。

`AgentSessionServices`：

```text
projectDir / agentDir
settingsManager
modelRuntime
resourceLoader
diagnostics
```

创建顺序：settings → model runtime（注入或空实现）→ resource loader → reload → 收集诊断。

`AgentSession` 实现：

- 输入：`prompt`、`steer`、`followUp`、`abort`、`waitForIdle`、`clearQueue`
- 事件：`subscribe`、`bindExtensions`、`dispose`
- 状态：model、thinkingLevel、systemPrompt、messages、isStreaming、isIdle、isCompacting、sessionId、sessionName
- 模型：`setModel`（校验认证、同步思考档位）、`setThinkingLevel`（按模型能力收敛）
- 工具：`getActiveToolNames`、`getAllTools`、`getToolDefinition`、`setActiveToolsByName`（受 allowed/excluded 约束）
- 提示：`reload`（重载 settings、资源、工具与系统提示）
- 压缩：阈值、溢出、手动三种；`compact`、`abortCompaction`、`abortBranchSummary`
- 重试：assistant 错误按 retry 设置退避重试，发 `auto_retry_*`
- 摘要重试：压缩与分支摘要共用 `summarization_retry_*` 事件
- 导航：`navigateTree` 切 leaf、重建消息、按需生成 branch summary
- 统计：`getContextUsage`（压缩后未知）、`getSessionStats`（遍历全部条目）
- 导出：`exportToJsonl`、`getLastAssistantText`、`getUserMessagesForForking`

轮间刷新通过 `prepareNextTurnWithContext` 完成：下一轮开始前检查阈值压缩，并把最新的模型、思考档位、工具与系统提示注入循环。

`AgentSessionRuntime` 实现：

- `switchSession`、`newSession`、`fork`、`importFromJsonl`、`dispose`
- 切换前宿主事件与取消
- 按会话头 `projectDir` 重建 services
- 保留持久化模式与会话目录
- `setRebindSession` 回调

`createAgentSession`：

- 从 `projectDir` 或已有 `sessionManager` 解析目录
- 恢复模型（校验 `hasConfiguredAuth`）并返回 `modelFallbackMessage`
- 恢复思考档位：显式值 → 会话记录 → 模型专属 → 全局默认，最后按模型收敛
- 解析工具白名单、排除项与 `noTools` 模式
- 注入 `streamFn`、provider retry 设置、`sessionId`、队列模式、transport 与 thinking budgets
- 新会话写入初始 `model_change` 与 `thinking_level_change`

本课不实现：

- 扩展真实加载、命令、工具钩子、UI 钩子（课程 20）
- 真实模型目录与认证刷新（课程 18）
- CLI、print/json/rpc 模式（课程 19）
- TUI、HTML 导出（课程 23）
- bash 执行、custom 消息注入、模型循环切换（扩展/交互模式，课程 20/23）
- `@file` 与技能命令展开（模式层/CLI）

### 4.3 任务拆分

| 任务 | 范围 |
| --- | --- |
| T-17-1 | 事件、配置、依赖接口、services |
| T-17-2 | AgentSession 输入/队列/事件/持久化 |
| T-17-3 | 模型、思考、工具、系统提示、reload |
| T-17-4 | 压缩、重试、树导航、统计、JSONL 导出 |
| T-17-5 | 装配工厂、runtime、导出、测试、changelog |

### 4.4 测试与验收

- 事件：Agent 事件转发、内部处理顺序、queue_update、agent_settled、entry_appended（仅 custom）
- 输入：prompt、steer、followUp、abort、waitForIdle、clearQueue
- 持久化：消息与模型/思考条目写入；恢复后消息一致
- 模型：认证校验、恢复失败 fallback、模型切换后思考档位收敛
- 工具：白名单、排除项、`noTools: "all" | "builtin"`
- 压缩：阈值、溢出恢复、手动压缩、失败事件、摘要重试事件
- 重试：assistant 错误自动重试与 `auto_retry_*`
- 导航：切换 leaf、重建消息、生成 branch summary
- 统计：上下文占用、压缩后未知、全量 token 与费用
- Runtime：new/switch/fork/import、跨项目目录、取消、服务重建与 rebind
- 测试使用 faux stream 与内存/临时 SessionManager，不访问真实 provider

### 4.5 已确认结论

| 事项 | 结论 |
| --- | --- |
| 装配文件命名 | `factory.ts`（D-091） |
| ModelRuntime 与扩展 | 接口隔离，课程 18/20 填充（D-092） |
| 压缩与重试 | 本课实现（D-093） |
| 会话切换 | 只提供 rebind 回调，UI 后置（D-094） |
