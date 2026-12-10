# 关闭 Codex 的 update_plan 工具

T3 Code 启动 Codex 线程时，通过 `config` 覆盖强制开启 `tools.update_plan.enabled`。这个 fork 不推荐使用 Update Plan 工具，因此把该覆盖改为 `false`，Codex 不会向模型暴露 `update_plan`。

### 必须保留的行为

- `CODEX_THREAD_CONFIG` 中 `tools.update_plan.enabled` 为 `false`，其余键（`mcp_optional_startup_grace_ms`、`features.concurrent_reasoning_summaries`）不变。
- Codex 线程的 `thread/start`、`thread/resume` 和 `thread/fork` 请求都携带该配置，不因恢复会话而改回 `true`。

### 取舍

- Codex 不再产生 update_plan 的待办列表事件，T3 界面不会显示该工具的进度。Plan 模式本身（提问、审阅计划）不受影响。
- 上游若改变 Codex 配置键名，需同步更新本补丁。

### 退役条件

若团队重新推荐 Update Plan，或上游把该功能改为由 T3 自身的计划 UI 接管，删除本补丁。

### 验证

1. `apps/server` 中 `CodexAdapter.test.ts` 的线程配置断言通过，并断言 `tools.update_plan.enabled` 为 `false`。
2. 启动候选服务端，新建 Codex 线程并要求其更新计划，确认 Codex 不调用 `update_plan`。
