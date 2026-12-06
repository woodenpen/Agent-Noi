# Agent-Noi

给它一个研究方向，例如 `video preference generation`，Agent-Noi 会从订阅中挑出最多三条值得读的材料。每条都能回到原文。同一篇论文被多次转载时，共用一个推荐位。你可以给来信打分，也可以选一条，带上自己的问题发起研究任务。

```sh
pnpm install --frozen-lockfile
pnpm noi:demo
pnpm noi:eval
```

运行环境为 Node 22.18+ 和 pnpm。演示自带数据，在临时 SQLite 数据库中运行，无需模型账号。使用自己的订阅时，运行 `node packages/cli/bin/agentherd.ts brief import <订阅地址> <本地XML文件>`，然后用 `brief focus <主题>` 设置关注方向。使用方法、实验数据和开源调研见[研究简报指南](docs/noi-reading-brief.md)。[English](README.md)

## 用一组子代理比较几篇论文

假设你订阅了两篇视频生成论文，要回答“它们的偏好标签分别从哪里来？” 在简报里找到两封来信的编号，在和主管的对话里输入 `/team plan 1,2 两篇工作的偏好标签分别从哪里来？`。计划会列出原文链接。选择 `/team start --model 1,2 两篇工作的偏好标签分别从哪里来？`，系统就用你配置的主管模型分工阅读。每次可以选 2 到 4 份订阅材料，编号以自己信箱为准。

| 哪部分 | 已经能做什么 | 从哪里看 |
| --- | --- | --- |
| 上游 AgentHerd | 桌面或飞书接收请求，主管协调外部工作代理，通过 ACP 管理任务、权限和状态。信箱、订阅、定时简报和 SQLite 存储也来自上游。 | [上游版本](https://github.com/zszz3/AgentHerd/tree/2ba3ddb69380b623eeaebf5a7c7aa2c5c8fd305c) |
| Agent-Noi 个人简报 | 保存关注方向，在订阅中按主题检索，把转载合并为一条推荐，记住可撤销的来源反馈，保留来信编号和原文。可以把一条材料交给外部工作代理深入研究。 | [简报实现和评测](docs/noi-reading-brief.md) |
| Agent-Noi 研究团队 | 多篇材料围绕同一个问题分工阅读。每个阅读者只看自己的一篇，编辑汇总证据，审阅者可以要求返工一次，之后还能取回上次的报告和原句。 | [调度器](packages/core/src/research-team.ts) · [证据校验](packages/core/src/research-team-workers.ts) |

**调度怎样工作。** 选三篇材料时，主管先派两个阅读者。谁先交，空出来的位置就派给第三篇。三张卡都交回后，编辑才写比较，最后交给审阅者。每张卡包含来信编号、能在该篇材料中逐字找到的引文、以及这段话对问题说明了什么。材料没有回答问题时，阅读者可以交空卡。编辑漏引时，程序要求按有证据的来源逐项补写。

**隔天回来能看到什么。** 每完成一步，主管就把结果存进 SQLite。一个阅读者失败时，已经完成的卡片保留。用 `/team show 任务ID` 能看卡在哪一步，`/team resume 任务ID` 补跑未完成的工作，`/team forget 任务ID` 删除这次保存的材料和结果。编辑和审阅者读取本次任务的证据卡，各阅读者都看不到其他人的对话。

**怎样验证。** `pnpm noi:team-demo` 用三条公开论文的示例简介跑通流程，无需模型账户。`pnpm noi:team-eval` 固定每个角色的回答和等待时间，测量调度开销。在本次 Windows 回放中，串行和双并发耗时中位数为 368 和 228 毫秒，两者交出的引文一致。另用同一台机器上的 Qwen2.5-0.5B 跑了三道真实推理小题，团队有两题选中了预期来源，单次直接回答有一题。团队在记忆题里虽然选对两篇，仍把 Reflexion 的做法同时归给了 MemGPT。报告保留了原句，可以查出这类错误。[实验条件和复现命令](docs/noi-research-team.md#measurements) · [逐题模型输出](docs/experiments/noi-team-qwen.json)

## AgentHerd 基座

下方介绍的桌宠、信箱和任务运行时来自 [zszz3/AgentHerd](https://github.com/zszz3/AgentHerd/tree/2ba3ddb69380b623eeaebf5a7c7aa2c5c8fd305c)。

<div align="center">

<img src="docs/images/hero.zh-CN.webp" alt="AgentHerd：跟桌宠说一句，Agent 在你的电脑上做完" width="100%">

[English](README.md) · 简体中文

[![macOS | Windows](https://img.shields.io/badge/platform-macOS%20%7C%20Windows-111)](docs/spec/02-architecture.md) [![Feishu / Lark](https://img.shields.io/badge/chat-Feishu%20%2F%20Lark-3370ff)](docs/spec/05-channels.md) [![ACP](https://img.shields.io/badge/protocol-ACP-6b5bd6)](https://agentclientprotocol.com) [![License: MIT](https://img.shields.io/badge/license-MIT-green)](LICENSE)<br>
[![agent: Pi](https://img.shields.io/badge/agent-Pi-444)](https://github.com/earendil-works/pi) [![agent: Codex](https://img.shields.io/badge/agent-Codex-444)](https://github.com/openai/codex) [![agent: Claude Code](https://img.shields.io/badge/agent-Claude%20Code-444)](https://github.com/anthropics/claude-code) [![agent: Antigravity](https://img.shields.io/badge/agent-Antigravity-444)](https://antigravity.google) [![agent: ZCode](https://img.shields.io/badge/agent-ZCode-444)](https://github.com/william0wang/zcode-acp)

[一个例子](#一个例子) · [能做什么](#能做什么) · [支持的 Agent](#支持的-agent) · [开始使用](#开始使用) · [文档](#文档)

</div>

> **状态：** 正在开发，还没有发布版本，请从源码运行。

AgentHerd 是一个桌面 App，让 Pi、Codex、Claude Code、Antigravity 和 ZCode 这些 Agent 在你的电脑上替你干活。

点一下桌面角上的桌宠，就能跟「主管」说要做什么。主管开任务、盯进度，做完用一两句话告诉你；推代码、对外发消息、一次删很多文件之前，会先问你。

## 一个例子

1. 你点一下桌宠，说：「修一下登录接口的 401，修好开个 PR」。
2. 主管开一个任务「修登录 401」，让 Codex 在 shop-api 的副本里改。
3. Codex 要推送分支时，对话里出现一张「等你确认」卡片，你点了「同意」。
4. 做完桌宠跳一下，主管说：「token 过期时间把秒当成了毫秒，改好了，加了测试，PR #128 已经开好」。Codex 的原话点一下就能看。

## 能做什么

### 桌面上的主管

- **点她就能说话。** 大肥鱼、Claude 娘、Clawd 或另外 14 个动漫形象浮在桌面一角。点一下就是和主管的对话，任务卡、要你同意的事都在里面；文件拖到她身上，就交给主管处理。
- **看她就知道在干什么。** 她在想时捧着书、头上冒「…」，回复到了会跳一下；头顶每个在跑的任务一个小圆点，哪个在等你一眼就看得出。
- **不在眼前也知道。** 有事会弹系统通知，菜单栏的图标能看状态，晚上可以设免打扰。
- **快捷键。** 在任何应用里按 ⇧⌘空格 直接跟她说话，按两下 ⇧⌘Y 同意最早那件等你的事。

### 派活和跟进

- **主管替你盯着。** 它挑合适的 Agent 和模型，盯进度，任务卡住了会发现，做完用自己的话告诉你。
- **任务能接着做。** 每个任务在项目的副本里干活，做完也保留，过几天还能接着说。
- **人不在电脑前也行。** 主管也在飞书里，桌宠里的对话和卡片飞书里都有，在手机上一样能派活、点同意。
- **做了什么都看得到。** App 里能看到每个任务的完整对话、主管每一步的理由，以及每次请求用了多少 token、花了多少钱。

### 只在必须时问你

- 本地的改动直接放行。推送、开或合并 PR、发布、部署、替你给别人发消息、一次删一大片文件，都会先问你；你在任务里明说过要做的，就不再问。
- 没人回的问题一小时后自动收起，不会一直催。
- 只在本机运行，没有 AgentHerd 服务器。Key 和登录凭据存在 `~/.agentherd/secrets.json`。

### 替你盯着外面

- **文档。** 让主管把结果「写成一篇文档」，任务就写成 Markdown 放在 `~/.agentherd/docs`。App 的「文档」页像飞书文档那样排版，能分文件夹、置顶，每次改动都用 Git 留版本。
- **信箱。** 比如「盯一下 openai/codex 的新 issue」。GitHub 仓库、RSS、Hacker News 搜索、你自己写的脚本，还有定时的事，都由代码按时去看，有新东西才交给主管。要紧的马上告诉你，其余的留到早上汇总。
- **飞书文档和日程。** 用官方 lark-cli 登录一次，任务就能读你的文档、表格和日程，结果写成新文档；改已有的东西会先问你。
- **插件。** 能装 Claude Code 插件和 Gemini CLI 扩展。装之前先给你看它会运行什么。
- **记忆。** 主管记得怎么称呼你、你在做什么，也记得你纠正过它的地方。在「记忆」页能看能改。

## 支持的 Agent

| Agent | 从哪来 | 用谁的模型 |
|---|---|---|
| Pi | 随 App 一起装 | 你在 App 里加的模型服务 |
| Codex | 随 App 一起装，GPT 模型的任务交给它 | 你在 App 里加的模型服务 |
| Claude Code | 用你电脑上的 `claude`；没有的话在「Agent」页下载 | 你自己的 Anthropic 接口服务 |
| Antigravity | 用你自己装的 `agy`，你点名时才用 | 你 Google 账号里的模型 |
| DeepSeek Harness | 用你自己装的 DSH 桌面版，你点名时才用 | 你在 DSH 里配好的模型 |
| ZCode | 用你自己装的 `zcode-acp` 桥（`zcode-acp-server` 0.95.1 或更新），你点名时才用 | 你 ZCode 账号里的模型 |

它们都通过 [Agent Client Protocol](https://agentclientprotocol.com) 运行。任务第一轮出错时，如果可以自动换模型，主管会试下一个。ZCode 不会被自动选来接手其他任务；用 ZCode 跑的任务也不会擅自换 Agent 或账号。

先登录 ZCode，再用 `npm install -g zcode-acp-server` 安装桥。用 `/run zcode <dir> <task>` 可以直接跑，不用给 AgentHerd 配模型服务；也可以给主管配好模型，再请它用 ZCode 跑。AgentHerd 会确认会话处于 `build` 模式，并处理 ZCode 转来的审批请求。实测 ZCode 的内置读取工具（包括读取工作区外的文件）和 `ls`、`echo` 这类无害命令不会向 AgentHerd 请求审批。测试环境和覆盖范围见 [ZCode 验证记录](openspec/changes/support-zcode-acp/evidence/qualification.md)。

## 开始使用

需要 macOS 或 Windows、Node 22.18+、pnpm，以及一个飞书（或 Lark）账号。

```bash
pnpm install
pnpm --filter @agentherd/desktop fetch-agents   # 从源码运行时，下载 Pi 和 Codex
pnpm --filter @agentherd/desktop start
```

第一次打开会一步步带你：告诉主管怎么称呼你、选形象、扫码接飞书、加模型服务和 Key（电脑上 Claude Code、Codex、CC Switch 等已经配好的会自动找出来，点一下就能加；也可以用 ChatGPT、Claude、Copilot 等订阅账号登录）、给主管选模型。然后点一下桌宠，跟主管说要做什么就行。

<details>
<summary>Windows、打包、开发和命令行</summary>

- **Windows：** 在 PowerShell 里运行同样的命令。关掉窗口后 AgentHerd 收进系统托盘，保持连接；彻底退出要右键托盘图标。暂时没有 Windows 安装包。
- **macOS 打包：** `pnpm --filter @agentherd/desktop package:mac` 打出 `AgentHerd.app` 和 `.dmg`（暂未签名）。打包版自带 Pi 和 Codex。
- **开发界面：** `pnpm --filter @agentherd/desktop dev` 热重载。
- **不用 App，用命令行：**

```bash
node packages/cli/bin/agentherd.ts setup feishu                                # 用飞书扫码
node packages/cli/bin/agentherd.ts model add deepseek --models deepseek-flash   # 从标准输入读取 Key
node packages/cli/bin/agentherd.ts model use herder deepseek/deepseek-flash
node packages/cli/bin/agentherd.ts start
```

直接跑一个任务：`run --profile pi /tmp/demo "Create out.txt containing hello"`；看最近的决定：`status`。

</details>

## 文档

[产品](docs/spec/01-product.md) · [架构](docs/spec/02-architecture.md) · [Agent](docs/spec/03-agents.md) · [主管](docs/spec/04-herder.md) · [渠道](docs/spec/05-channels.md) · [安全](docs/spec/06-security.md) · [ADR](docs/adr/README.md) · [参考项目](docs/references.md) · [AGENTS.md](AGENTS.md)

## 许可证

AgentHerd 使用 [MIT 许可证](LICENSE)。

<sub>主管的循环 fork 自 [Pi](https://github.com/earendil-works/pi) 的 agent loop（MIT，[`packages/herder-loop`](packages/herder-loop/UPSTREAM.md)）。上下文管理用的是 [billion-context](https://github.com/ranxianglei/billion-context) 的 [acp-kernel](https://github.com/ranxianglei/acp-kernel)（MIT，另加一条署名条款），代码复制在 [`packages/context-kernel`](packages/context-kernel/UPSTREAM.md)。详见[参考项目](docs/references.md)。桌宠形象来自社区的 Codex 宠物：大肥鱼和 Claude 娘由画师 ZipZipPipe 绘制，来自 [llm-pet](https://github.com/savanna0425/llm-pet)；Clawd 和 12 个动漫形象来自 [awesome-codex-pet](https://github.com/legeling/awesome-codex-pet)；高松灯和若叶睦来自 [Petdex](https://petdex.dev)。它们不在 MIT 许可证范围内，不可商用，角色版权归原作。每个形象的作者、授权和原图链接见[说明](apps/desktop/src/renderer/src/pet/figures/NOTICE.md)。</sub>
