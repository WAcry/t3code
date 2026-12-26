# T3 Code 私人构建的同步与发布

此私人 fork 提供带分栏的 T3 Code 构建。每次发布固定一个已发布的上游 nightly、一个已审阅的分栏 PR 提交和一组编号补丁。同步上游主分支时，清单也记录所采用的主分支提交。公开 `main` 保留发布历史。发布提交的第一父提交指向之前的 `main`，第二父提交指向这次实际构建的补丁栈。 [发布清单](.github/fork-nightly.json) · [上游发布](https://github.com/pingdotgg/t3code/releases) · [分栏 PR](https://github.com/pingdotgg/t3code/pull/28845)

- [同步上游、构建候选和发布](fork/SYNC.md)
- [新增、修改和退役补丁](fork/PATCHING.md)
- [补丁文档](fork/patches/)

## 桌面安装包

安装包使用上游 T3 Code (Nightly) 的名称和图标，沿用桌面应用 ID、版本号、配置和数据目录。桌面自动更新已关闭，通过本仓库下载新版。桌面包和独立服务端均支持 Linux 和 Windows 的 x64、arm64 架构。Linux 桌面版提供 AppImage 和 deb，Windows 提供 exe 安装器。每次发布附带 `SHA256SUMS` 和源码归档。 [下载 Release](https://github.com/WAcry/t3code/releases)

## 在远端运行服务端

独立服务端文件名以 `t3-` 开头，版本号对应 fork 发布标签去掉开头的 `v`。按操作系统和处理器选择 Linux 或 Windows 的 x64 或 arm64 包。用同一发布的 `SHA256SUMS` 校验，整目录解压后运行其中的 `t3 serve`（Windows 为 `t3.exe serve`）。包自带运行时和 Web 客户端。[下载页](https://github.com/WAcry/t3code/releases)

升级自管主机时，保留原启动参数、账户和 `T3CODE_HOME`，将启动命令指向新解压目录的可执行文件，再重启原进程。若使用 `t3 service`，可用新版本的可执行文件运行 `service install` 更新已注册的后台服务。更新会中断运行中的任务和远端连接。用新二进制的 `--version` 和后台服务的 `service status` 核对 fork 版本。

桌面通过 SSH 管理服务器时，会从本仓库下载并校验与桌面发行版配套的运行时，按版本缓存，不需要在 Linux 的 PATH 里安装 `t3`。Windows 本机的 WSL 则使用同版本的内嵌 Linux 包。连接已独立运行的服务器时，先在对应主机手动换装，再重新连接。独立 fork 的 `t3 update` 只提示下载页，不安装任何版本。

## 遥测补丁

此 fork 强制关闭项目自身的遥测，包括统计、代理反馈、T3 Connect 客户端追踪、OTLP 导出与移动端崩溃和启动上报。本地诊断日志仍可用。模型请求、授权和远端连接按各自的协议运行。独立运行的模型提供商 CLI、官方客户端和官方托管服务有各自的遥测规则。 [保留行为和验证](fork/patches/0004-telemetry.md)
