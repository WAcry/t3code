# 关闭给智能体使用的 PR、CI 和工单工具

本构建不向智能体提供 T3 自带的 PR、CI 和工单工具，也不注入要求关联、监控或优先使用这些工具的提示词。编号 0006 曾用于旧发布的 macOS 构建环境。

### 必须保留的行为

- 服务端不注册 `PullRequestsToolkit` 和 `IssuesToolkit`。普通列表、延迟搜索、直接调用和 `tool_call` 均不能使用这些工具。MCP 请求不再为这些工具探测项目的代码托管平台。
- 通用运行时、Pi 扩展、Antigravity 会话和已有 PR 的监控通知都不要求模型调用这些工具。不要增加替代提示词。
- 保留线程、委派、工作树、浏览器和其他工具。保留用户界面、既有链接和监控、终端命令创建 PR 后的自动识别，以及历史工具调用的显示。第三方 MCP 服务器不在这个补丁的范围内。
- `t3 thread list --json` 和 `t3 thread show --json` 从线程本身读取所有已关联 PR，包含已合并和关闭的 PR。普通智能体仍只收到最多五条开放 PR 的预览。客户端标签仅用于选择返回格式。

### 同步与验证

上游若拆分工具组或调整提示词入口，复查实际注册表、工具搜索描述、各提供方收到的请求和监控通知。若上游提供能同时关闭工具注册、调用与提示词的开关，可改用该开关。

1. 运行 `AgentContextBudget.test.ts` 检查真实注册表和 Codex、Claude 的输入，按实测更新 `agentContextBudget.json`。
2. 运行 MCP 服务端和会话测试、Pi 和 Antigravity 的提示词测试，以及 Kiro 和 Muse 的录制回放。录制数据只移除对应的提示词块。
3. 在 `evals` 目录运行 `node mcp-tool-use/run.ts --dry-run --case cli-ci-failure-why --case work-on-issue-links-thread`，检查请求里不含已关闭的工具和关联指令。评测默认使用 `raw`，显式选择 `--arm tools` 可对比工具定义。
