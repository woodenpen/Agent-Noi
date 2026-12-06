# 用 Agent-Noi 完成第一个任务

[English](quickstart.md) · [安装与离线演示](../README.zh-CN.md#快速开始)

完成首页的安装后，在 `Agent-Noi` 目录打开终端。想立即试自己的题目，可以只用本机模型。需要日常对话、个人记忆和消息提醒时，使用桌面与飞书。

## 用本机模型试一道题

这个示例用本机免密的 OpenAI Chat Completions 兼容服务。如果服务已经在运行，在浏览器打开它的 `/v1/models`，记下返回的 `id`。例如，使用 llama.cpp 时，在单独的终端启动服务，将 `model.gguf` 换成实际权重文件的路径。Windows 若从程序所在目录运行，把命令开头写成 `.\llama-server.exe`。[llama.cpp 下载](https://github.com/ggml-org/llama.cpp/releases) · [可用的 Qwen GGUF 权重](https://huggingface.co/Qwen/Qwen2.5-3B-Instruct-GGUF)

```sh
llama-server -m "model.gguf" --alias noi-local --host 127.0.0.1 --port 8080 --ctx-size 8192
```

保持服务运行。在仓库的终端提交任务。若使用已有服务，把地址和 `noi-local` 换成它的实际地址与模型 ID。

```sh
pnpm noi:work-live http://127.0.0.1:8080/v1 noi-local --goal "活动需要 18 个杯子，现有 11 个。请用一句话写出需要补买多少个杯子。"
```

在终端输出里找到 `status` 和 `steps`。每一步的 `needs` 表示它依赖的步骤，`output` 是它实际返回的文字。这道题可以直接核对是否写出了 **7 个**。把引号里的话换成你的材料和要求，即可再试一道题。这个入口处理纯文本任务，每次使用新的临时档案，退出时清理。

### 在终端保留任务记录

沿用刚才的本机服务，首次使用时登记服务并给主管选模型。本例中的本机服务免密，在密钥提示处直接结束输入即可。Windows 按 Ctrl+Z 再回车，macOS 按 Ctrl+D。

```sh
node packages/cli/bin/agentherd.ts model add-compatible local --base-url http://127.0.0.1:8080/v1 --models noi-local
node packages/cli/bin/agentherd.ts model use herder local/noi-local
node packages/cli/bin/agentherd.ts model test local/noi-local
```

之后直接提交任务。关掉终端再回来，`team list` 也能找到它。用实际任务 ID 替换最后一行的 `ID`。

```sh
node packages/cli/bin/agentherd.ts team do --text "活动需要 18 个杯子，现有 11 个。请用一句话写出需要补买多少个杯子。"
node packages/cli/bin/agentherd.ts team list
node packages/cli/bin/agentherd.ts team show ID
```

## 在桌面或飞书里工作

在 Windows 或 macOS 的仓库终端启动桌面端。首次启动会准备 Electron 并构建界面。

```sh
pnpm --filter @agentherd/desktop start
```

1. 当前源码版的欢迎页显示「欢迎使用 AgentHerd」。点「开始」，选好称呼和桌宠，然后用飞书或 Lark 扫码。可以先浏览设置，开始桌面对话前需完成绑定。
2. 在「添加模型服务」中选一个你能使用的服务。用本机模型时，添加自定义服务，填上面的地址和模型 ID，本例的 API Key 可留空。然后在「给主管选模型」中选中模型并测试。
3. 点桌宠打开对话，或给绑定的飞书机器人发消息。先告诉它「以后汇报时用编号列出要点」，再把下面这条任务发到**对话框**。

```text
/team do --text 这次更新增加了 CSV 导出，修复了暗色模式下文字对比度不足的问题。请给客户写一段更新说明，再给测试同事列一份验收清单。
```

交付时检查更新说明和清单是否都涵盖了两项改动。用 `/team list` 找到任务 ID，`/team show ID 步骤名` 查看该步原文，`/team recap ID` 按当前汇报偏好摘录结果。

### 让工作代理交付一个文件

准备一个测试文件夹，放入写有几条会议决定的 `notes.txt`。文件任务需要已配置模型的工作代理和选定的目录。在「Agent」页确认可用的代理。从源码安装随附的 Pi 和 Codex 时，在仓库终端运行 `pnpm --filter @agentherd/desktop fetch-agents`，再启动桌面端。

在对话框发送第一行，拿到计划的 ID 后再发第二行。把 `ID` 和 `FOLDER` 换成任务 ID 和测试文件夹的绝对路径。示例使用已配置好的 `pi`。

```text
/team plan --file summary.md -- 读取目录中的 notes.txt，把会议决定整理成三条，写入 summary.md。
/team run ID --agent pi --dir FOLDER
```

完成后，在原目录打开 `summary.md` 核对内容。步骤记录会显示系统核实过的文件路径和大小。如果执行停住，先用 `/team show ID` 查看是哪一步在等待以及原因。[任务命令、恢复和主动跟进](personal-task-teams.md)

### 如果下载中断

首次启动桌面端需要下载 Electron，`fetch-agents` 还需从 GitHub Releases 和 npm 获取工作代理。如果终端报告 `ECONNRESET`，检查终端能否访问对应的发布源。在 Windows 上使用 Node.js 24 和 HTTP 代理时，可以在当前 PowerShell 会话中将 `$env:HTTPS_PROXY` 和 `$env:HTTP_PROXY` 设为自己的代理地址，再设置 `$env:NODE_USE_ENV_PROXY = '1'`，重新运行 `fetch-agents`。已经安装并通过校验的工作代理会被复用。等待下载时，仍可以用上面的终端流程处理文本任务。
