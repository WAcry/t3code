# 发布自有桌面包和远端运行时

本 fork 通过自己的 GitHub Release 提供安装包。桌面端沿用上游 nightly 的 T3 Code 名称、图标、应用标识、版本和数据目录。桌面与独立服务端的内置更新入口关闭，用户可以保留原配置和对话数据手动更新。

### 同步检查

- Fork CI 使用 GitHub 托管 runner，上游私有 runner 只留给上游。构建任务从已校验的提交出包；发布任务只允许从本仓库 main 复用同一提交通过验证的产物。
- 发布矩阵仅包含 Linux 和 Windows，各构建 x64 和 arm64。确认桌面包和 Web 界面使用上游 T3 Code 品牌资源。本 fork 跳过需要 macOS 的移动端原生静态检查和 macOS 预览构建。独立服务安装和 SSH 只选择本 fork 提供的归档，上游版本沿用上游的平台列表。
- 独立服务端、SSH 自动部署和 Windows 内嵌的 WSL 运行时用完整 fork 标签去掉开头的 v 作为版本。SSH 默认下载匹配的 fork 包，旧缓存和同版本的官方安装不能冒充 fork。保留独立运行的服务由原主机管理员换装的行为。
- 远端更新入口与 CLI 更新命令不得把 fork 运行时换成官方版本。先看实际 SSH 与服务启动路径，再改下载源和版本字段。

### 冲突与移除条件

上游重构发布流程时，保留版本来源、runner 选择和发布授权条件，按新的打包入口保留禁用更新逻辑。若上游提供可覆盖这些行为的正式 fork 配置，可用配置替换对应修改。同步上游后，确认发布矩阵、产物校验和发布说明都只列出 Linux 和 Windows。

### 验证

在 GitHub Actions 校验 6 个桌面包（Linux 每个架构各有 AppImage、deb，Windows 各有 exe）和 4 个独立服务端归档。启动每个架构的服务端并核对完整 fork 版本。检查 Windows 安装器内嵌的 WSL 归档是否与同架构 Linux 服务端一致，核对 SSH 下载源。发布附件应为上述 10 个文件和覆盖它们的 `SHA256SUMS`。

[发布工作流](../../.github/workflows/fork-nightly.yml) · [SSH 脚本](../../apps/desktop/src/ssh/DesktopSshEnvironment.ts) · [安装器打包](../../scripts/build-desktop-artifact.ts)
