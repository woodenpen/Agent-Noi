# Agent-Noi

[English](README.md)

Agent-Noi 是运行在桌面和飞书上的个人助手。它能记住你的工作习惯，把一个目标分给多个子代理，还能在你关注的消息影响原计划时，带着依据回来找你。

比如你在筹备展览，日程和展品标签都已写好，主办方突然把评审从周五提前到周三。Noi 会把原定日期和改期通知并排给你看，问要不要调整日程。你确认并选择继续后，团队重做日程、更新最终说明，已经写好的标签可以直接沿用。

## 它怎么记住你的事

- **记得你喜欢怎样沟通。** 你可以告诉它“以后给我汇报，用编号列要点”，也能在桌面的记忆页更正或删除。普通对话会逐轮召回相关记忆。团队交付后，说“按我的习惯汇报一下”，或输入 `/team recap 任务ID`，就能按当前偏好读到摘录。每条摘录都标着来自哪一步，方便打开原件。
- **跟进还没结束的目标。** 你可以让一个目标关注某个已有的 RSS 或 GitHub 来源。新消息可能影响计划时，Noi 会列出原要求、新消息的原文和受影响的步骤。你可以接受、略过，或只对这个目标关闭该来源的跟进。到期未答，提问会收起。
- **整理你订阅的内容。** 设定关注主题后，简报会把指向同一原文的消息合并，保留出处。你对条目投票后，对应来源的排序会随之调整，反馈也可以清除。

## 怎样把任务交给它

简单问题可以直接问，单项任务可以交给一个工作代理。需要多份交付物时，可以在对话里试试下面的请求。

```text
/team do --text 这次更新增加了 CSV 导出，修复了暗色模式下文字对比度不足的问题。请给客户写一段更新说明，再单独给测试同事列一份验收清单。
```

主管列出每步要交付什么、依赖谁的结果。调度器从已经就绪的步骤里优先派发后续依赖链更长的任务，最多并行四步。子代理收到共同目标和直接前序的产物。需要工具的步骤可以交给指定的 ACP 工作代理，在选定目录中执行。声明了输出文件时，系统会到磁盘上核对路径和大小。每步结果保存在 SQLite 中，隔天回来可以查看、继续执行或只修改一条分支。[任务命令与文件交付示例](docs/personal-task-teams.md)

## 在本机试用

准备 Node.js 22.18+ 和 pnpm，在仓库根目录运行两行，即可重放上面的展览改期场景。

```sh
pnpm install --frozen-lockfile
pnpm noi:follow-demo
```

演示使用预设通知、模型回复和用户选择，会核对最终日期，打印每一步执行了几次。要看真实的文件读写，可以运行 `pnpm noi:demo`，它会启动一个 ACP 子进程读取 CSV 并写出 Markdown 报告。要处理自己的任务，在 Windows 或 macOS 启动桌面端，按向导选择模型服务、连接飞书或 Lark。

```sh
pnpm --filter @agentherd/desktop fetch-agents
pnpm --filter @agentherd/desktop start
```

[完整功能、实现依据与能力边界](docs/personal-agent-capabilities.md) · [订阅简报](docs/noi-reading-brief.md) · [可接入的工作代理](docs/spec/03-agents.md)

## 许可与致谢

代码采用 [MIT 许可证](LICENSE)。主管使用 [Pi 的代理循环](packages/herder-loop/UPSTREAM.md)，上下文管理使用 [billion-context](https://github.com/ranxianglei/billion-context) 的 [acp-kernel](https://github.com/ranxianglei/acp-kernel)。桌宠美术素材有各自的授权条款和作者署名。[上下文组件许可](packages/context-kernel/LICENSE) · [美术素材授权](apps/desktop/src/renderer/src/pet/figures/NOTICE.md)
