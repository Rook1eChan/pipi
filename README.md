# pipi

从零复现 Pi Coding Agent 的学习项目。

本仓库不是 `my-pi` 的 fork，也不是在原项目上删改得到的副本。它以 `my-pi`（`@earendil-works/pi-*` 0.85.1）为只读参考，按照"最小可运行 Agent → 完整编码助手"的顺序重新实现。课程阶段已经结束，课程资料归档在 `docs/lecture/`；之后的改动按普通项目维护处理。

## 目录

```text
pipi/
├── AGENTS.md                   # 开发规则
├── docs/
│   ├── RELEASE.md              # 构建、发布与评测说明
│   └── lecture/                # 课程阶段归档
│       ├── LECTURE_AGENTS.md   # 课程阶段的协作规则
│       ├── SOURCE_COVERAGE.md  # 原项目源码覆盖清单
│       ├── LEARNING_PLAN.md    # 课程大纲、依赖与学习进度
│       ├── BUILD_PLAN.md       # 构建任务、决策与验收状态
│       ├── 00-...md            # 课程 00
│       └── ...
├── packages/                   # 复现代码（按课程逐步建立）
└── README.md
```

## 文档导航

| 文件 | 作用 |
| --- | --- |
| [AGENTS.md](AGENTS.md) | 开发规则：代码质量、提交与 Changelog、网络 |
| [docs/lecture/LEARNING_PLAN.md](docs/lecture/LEARNING_PLAN.md) | 26 门课程的顺序、依赖、覆盖范围与学习状态 |
| [docs/lecture/SOURCE_COVERAGE.md](docs/lecture/SOURCE_COVERAGE.md) | 原项目逐文件覆盖、模块职责与课程归属 |
| [docs/lecture/BUILD_PLAN.md](docs/lecture/BUILD_PLAN.md) | 项目决策表、已批准构建任务与验收状态 |
| [docs/RELEASE.md](docs/RELEASE.md) | 构建、检查、发布、workflow 与评测操作说明 |

已生成的课程：

| 课程 | 主题 |
| --- | --- |
| [00](docs/lecture/00-project-overview.md) | 项目全景与构建地图 |
| [01](docs/lecture/01-engineering-base.md) | 工程基座 |
| [02](docs/lecture/02-core-types.md) | LLM 数据契约 |
| [03](docs/lecture/03-streaming-protocol.md) | 流式响应协议 |
| [04](docs/lecture/04-provider-registry.md) | Provider 注册表与模型目录 |
| [05](docs/lecture/05-openai-adapter.md) | 第一个 API 适配器（OpenAI 兼容） |
| [06](docs/lecture/06-api-families.md) | 多 API 家族与请求基础设施 |
| [07](docs/lecture/07-auth-and-credentials.md) | API Key 认证与凭据 |
| [08](docs/lecture/08-images.md) | 图像输入与生成（可选） |
| [09](docs/lecture/09-agent-loop.md) | Agent 循环与事件协议 |
| [10](docs/lecture/10-agent-state.md) | Agent 状态机与消息队列 |
| [11](docs/lecture/11-tool-execution.md) | 工具执行语义 |
| [12](docs/lecture/12-builtin-tools.md) | 内置工具 |
| [13](docs/lecture/13-session-persistence.md) | 会话持久化与分支 |
| [14](docs/lecture/14-prompts-context-skills.md) | 提示、上下文与技能 |
| [15](docs/lecture/15-compaction.md) | 上下文压缩与分支摘要 |
| [16](docs/lecture/16-cli-config-trust.md) | CLI、配置与项目信任 |
| [17](docs/lecture/17-agent-session.md) | AgentSession 编排 |
| [18](docs/lecture/18-model-runtime.md) | 模型运行时与解析 |
| [19](docs/lecture/19-run-modes.md) | 运行模式 |
| [20](docs/lecture/20-extensions-packages.md) | 扩展系统与包管理 |
| [21](docs/lecture/21-tui-core.md) | 终端与渲染内核 |
| [22](docs/lecture/22-tui-components.md) | 组件与编辑器 |
| [23](docs/lecture/23-interactive-mode.md) | 交互模式 |
| [24](docs/lecture/24-build-release-evals.md) | 构建、发布与评测 |

每门课程包含：A（概念与功能）、讨论与确认记录、B（实现规划）。与整体系统的关系放在 A 末尾，复现选项与待确认决策放在 B 末尾。

## 工作流程

```text
学习 A → 讨论并修订 B → 用户确认 B → 写入 BUILD_PLAN
→ 编码与测试 → 用户验收 → 下一课
```

- B 阶段未确认，不写 `BUILD_PLAN.md`，不开始编码。
- 课程未验收，不进入下一课。
- 不自动提交或推送，Git 操作由用户指挥。

## 从哪里开始

如果你是第一次接触这些概念，先读课程 00 的 **第 0 节：零基础术语表**，再进入正文。后面课程首次出现的名词也会先解释。

## 当前进度

- 课程 00–05、07、09–24 已实现；课程 06 暂缓，课程 08 跳过。
- 课程 23、24 已验收；课程 00–24 的复现范围已完成验收。
- `BUILD_PLAN.md`：课程 01–24 的任务记录与验收状态。
- 复现代码：`llm`、`agent`、`tui`、`harness`、`eval` 五个包，包含 CLI、交互模式、扩展系统、会话持久化、构建与发布设施。

## 构建与运行

```bash
npm ci --ignore-scripts
npm run build
node packages/harness/dist/bundle/cli.js --help
```

完整的构建、检查、发布与评测说明见 [docs/RELEASE.md](docs/RELEASE.md)。
