# Agent-Noi

[English](README.md)

Agent-Noi 是桌面和飞书上的个人智能助手。你可以问它一个问题，交给它一份文件，也可以让它组织多个子代理把一件事做完。任务进展、需要你决定的操作和最终交付物都能查看，过几天回来也能继续。

## 一件事怎样分给多个子代理

假设你要把同一份版本更新记录整理成两份材料，一份给客户，一份给测试同事。这两步可以同时做。如果还要汇成一份交接文档，汇总步骤就得等两份初稿都交回。每个子代理会拿到总目标、共同背景，以及自己需要的前序结果。配置模型后，可以在对话里试试这个请求。

```text
/team do --text 这次更新增加了 CSV 导出，修复了暗色模式下文字对比度不足的问题。请写一段给客户的更新说明，再单独给测试同事列一份验收清单。
```

- **任务调度。** 主管将目标拆成有依赖关系的步骤，写明每步要交付什么。多个步骤同时就绪时，调度器优先安排后续依赖链更长的步骤。需要使用工具的步骤，可以分别指定不同的工作代理。
- **工具与文件。** 工作代理通过 ACP（Agent Client Protocol）接入，在临时工作区或你选定的项目目录中执行。若某步要求生成文件，系统会在项目里核对路径和大小，再把文件信息交给下一步。
- **记忆与恢复。** 你可以查看和纠正助手记住的个人偏好。团队进度和每一步的交付结果单独保存在 SQLite 中。需求变更后，已完成且独立的结果可以继续用。对执行中断的外部操作，你可以先检查实际结果，再决定是否重试。

## 没有新对话，助手什么时候来问你

你可以给一个未完成的目标指定要关注的信息源，例如已订阅的 RSS 或 GitHub 仓库。当新消息可能改变计划时，助手会把原要求、通知原文和受影响的步骤放在一起，请你判断。你可以确认调整、略过这条，或让这个目标对该来源静音。未答建议到期收起。确认会更新计划，选择继续执行后，团队才开始处理变更。

仓库里有一个可以重放的展览筹备任务。准备好 Node.js 22.18+ 和 pnpm，在仓库根目录运行下面两行。

```sh
pnpm install --frozen-lockfile
pnpm noi:follow-demo
```

组织者把评审从周五提前到周三。用户确认后，团队重新处理日程，沿用已经完成的展品标签，交付最终说明。运行末尾可以看到实际结果和每个步骤的执行次数。

```text
After confirmation and resume: Wednesday | Exhibit A: city maps
Attempts: schedule=2, label=1, brief=1
```

默认回放使用模拟通知、用户点击和固定模型回答。已有本地模型服务时，用 `pnpm noi:follow-demo http://127.0.0.1:8080/v1 模型名` 可以让模型实际判断该不该提醒。想看真实的文件操作，可运行 `pnpm noi:demo`，其中一个 ACP 子进程会读取 CSV 并在临时项目里写出 Markdown 报告。[任务命令、演示和模型实测记录](docs/personal-task-teams.md)

## 启动桌面端

Windows 和 macOS 都可以在安装依赖后运行以下命令。首次启动时按向导配置模型服务、连接飞书或 Lark，之后就能从电脑或手机交代任务。

```sh
pnpm --filter @agentherd/desktop fetch-agents
pnpm --filter @agentherd/desktop start
```

在桌面端还可以查看任务历史、管理记忆、设定提醒和阅读订阅简报。[目标跟进的实现](docs/adr/0116-team-revisions-and-goal-follow-ups.md) · [订阅简报](docs/noi-reading-brief.md) · [工作代理接入](docs/spec/03-agents.md)

## 许可与致谢

代码采用 [MIT 许可证](LICENSE)。主管使用了 [Pi 的代理循环](packages/herder-loop/UPSTREAM.md)，上下文管理使用 [billion-context](https://github.com/ranxianglei/billion-context) 的 [acp-kernel](https://github.com/ranxianglei/acp-kernel)。桌宠美术素材有各自的授权条款和作者署名。[上下文组件许可](packages/context-kernel/LICENSE) · [美术素材授权](apps/desktop/src/renderer/src/pet/figures/NOTICE.md)
