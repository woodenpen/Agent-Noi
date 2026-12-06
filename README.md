# Agent-Noi

Agent-Noi is a personal assistant for everyday work on your computer. Give it a goal in the desktop chat or Feishu. It can answer from context, delegate one task or organize a team of workers. You can inspect their progress, approve tool requests, receive files and come back to unfinished work later. The assistant remembers preferences you can inspect and correct. [简体中文](README.zh-CN.md)

## Delegate a goal

Each step has an instruction, a deliverable and dependencies. When a worker finishes, its direct consumers receive the result. Independent steps can run at the same time. Within the concurrency limit, a longer remaining chain gets priority. You can assign different installed workers to different tool steps, select the working folder and check the actual output files. If plans change, revise one step and its downstream work. Completed independent branches keep their results. [Task team guide](docs/personal-task-teams.md)

## Follow up between conversations

Tell the assistant which existing source to follow for a particular goal. When a new notice arrives, the configured model compares it with the saved plan. A question shows the original constraint, a quote from the notice and the affected steps. You can update the plan, set this notice aside or mute the source just for this goal. Unanswered suggestions expire. For example, a changed review date can reopen the schedule and the final brief while preserving a finished exhibit label. [Goal follow-up design](docs/adr/0116-team-revisions-and-goal-follow-ups.md)

## Try it locally

Use Node 22.18+ and pnpm from the repository root.

```sh
pnpm install --frozen-lockfile
pnpm noi:demo
pnpm noi:follow-demo
```

The first replay uses fixture text responses and a local ACP subprocess that creates a real file. The second runs a synthetic notice through the normal mailbox, owner response and scheduler. With a local model server, `pnpm noi:follow-demo http://127.0.0.1:8080/v1 MODEL` exercises model-based notice assessment. The text workers in this replay use fixtures in both modes. For everyday use, start the desktop app and select a model service in settings. [Desktop setup](#get-started) · [Task and file examples](docs/personal-task-teams.md) · [Subscription briefs](docs/noi-reading-brief.md)

## An example

1. You click the pet and say: "Fix the 401 on the login API, then open a PR."
2. The Herder starts a task, "Fix login 401", and has Codex work on a copy of shop-api.
3. When Codex wants to push the branch, a "Needs your OK" card appears in the conversation. You click Allow.
4. When it is done the pet hops and the Herder says: "Token expiry was read as milliseconds, not seconds. Fixed, with a test. PR #128 is open." Codex's own reply is one click away.

## What it does

### The Herder on your desktop

- **Click her to talk.** 大肥鱼, Claude 娘, Clawd or one of 14 anime figures sits in a corner of your screen. A click opens the conversation with the Herder, with task cards and approvals right there. Drop a file on her to hand it over.
- **See what she is doing.** She reads a book while she thinks and hops when a reply arrives; a small dot above her for each running task shows which one waits for you.
- **Out of sight, still in the loop.** System notifications, an icon in the menu bar for status, and quiet hours at night.
- **Shortcuts.** ⇧⌘Space talks to her from any app; ⇧⌘Y twice allows the oldest approval.

### Hand out work and follow it

- **The Herder keeps watch.** It picks the agent and model, follows progress, notices a stuck task, and tells you each result in its own words.
- **Tasks keep going.** Each task works on a copy of your project and is kept after it ends, so you can pick it up days later.
- **Away from your desk too.** The Herder is also in Feishu: the pet's conversation and cards are in Feishu too, so you can hand out work and approve from your phone.
- **You can see what happened.** The app shows every task's conversation, why the Herder took each step, and the tokens and cost of every request.

### It asks only when it must

- Local work goes through. A push, a pull request, a merge, a publish, a deploy, a message to someone or a mass delete asks you first, unless your request said to do it.
- Questions nobody answers close after an hour instead of nagging.
- Local only: there is no Agent-Noi server. Keys and sign-ins stay in `~/.agentherd/secrets.json`.

### It watches the world around your work

- **Documents.** Ask the Herder to "write it up" and the task writes Markdown into `~/.agentherd/docs`. The app's 文档 page lays it out like a Feishu document, with folders and pins, and every change is kept in Git.
- **A mailbox.** "Keep an eye on new issues in openai/codex." A GitHub repository, an RSS feed, a Hacker News search, your own script and timers are looked at by code on their own clock; only new things reach the Herder. What matters now reaches you now; the rest waits for a morning digest.
- **Your Feishu docs and calendar.** Sign in once with the official lark-cli and tasks read your docs, sheets and calendar and write results as new docs. Changing existing things asks you.
- **Plugins.** Install Claude Code plugins and Gemini CLI extensions. You see what they run before you install.
- **Memory.** The Herder remembers what to call you, what you work on, and what you corrected. You can see and edit it on the Memory page.

## Agents

| Agent | Where it comes from | Whose models |
|---|---|---|
| Pi | Comes with the app | The model services you add in the app |
| Codex | Comes with the app; takes tasks on GPT models | The model services you add in the app |
| Claude Code | Your own `claude`, or a download on the **Agent** page | Your own Anthropic-style model service |
| Antigravity | Your own `agy`, only when you ask for it | The models of your Google account |
| DeepSeek Harness | Your own DSH desktop app, only when you ask for it | The models you set up in DSH |
| ZCode | Your own `zcode-acp` bridge (`zcode-acp-server` 0.95.1+), only when you ask for it | The models of your ZCode account |

They all speak [Agent Client Protocol](https://agentclientprotocol.com). When a task is eligible for automatic fallback after a first-turn failure, the Herder tries the next model. ZCode is never an automatic fallback, and a ZCode task doesn't switch agents or accounts without your choice.

To use ZCode, sign in to ZCode and install the bridge with `npm install -g zcode-acp-server`. Start with `/run zcode <dir> <task>`, which needs no Agent-Noi model service, or name ZCode in a request to a Herder with a configured model. Agent-Noi verifies `build` mode and handles the approval requests ZCode forwards. ZCode's built-in reads, including reads outside the workspace, and harmless commands such as `ls` and `echo` were observed to run without asking Agent-Noi. See the [ZCode evidence record](openspec/changes/support-zcode-acp/evidence/qualification.md) for the tested setup and limits.

## Get started

Needs macOS or Windows, Node 22.18+, pnpm and a Feishu (or Lark) account.

```bash
pnpm install
pnpm --filter @agentherd/desktop fetch-agents   # from source: download Pi and Codex
pnpm --filter @agentherd/desktop start
```

The first run walks you through it: what the Herder should call you, its figure, a QR scan for Feishu, a model service and key (those already set up in Claude Code, Codex, CC Switch and similar apps are found for you, one tap to add; or a ChatGPT, Claude, Copilot or other plan), and the Herder's model. Then click the pet and tell the Herder what you want.

<details>
<summary>Windows, packaging, development and the command line</summary>

- **Windows:** run the same commands in PowerShell. Closing the window keeps Agent-Noi connected in the system tray; right-click the tray icon to quit. There is no Windows installer yet.
- **macOS packaging:** `pnpm --filter @agentherd/desktop package:mac` builds `AgentHerd.app` and an unsigned `.dmg`. The packaged app includes Pi and Codex.
- **UI development:** `pnpm --filter @agentherd/desktop dev` for live reload.
- **Without the app:**

```bash
node packages/cli/bin/agentherd.ts setup feishu                                # scan the QR code with Feishu
node packages/cli/bin/agentherd.ts model add deepseek --models deepseek-flash   # reads the key from stdin
node packages/cli/bin/agentherd.ts model use herder deepseek/deepseek-flash
node packages/cli/bin/agentherd.ts start
```

Run one task with `run --profile pi /tmp/demo "Create out.txt containing hello"`, and see recent decisions with `status`.

</details>

## Docs

[Product](docs/spec/01-product.md) · [Architecture](docs/spec/02-architecture.md) · [Agents](docs/spec/03-agents.md) · [Herder](docs/spec/04-herder.md) · [Channels](docs/spec/05-channels.md) · [Security](docs/spec/06-security.md) · [ADRs](docs/adr/README.md) · [References](docs/references.md) · [AGENTS.md](AGENTS.md)

## License

Agent-Noi is built on [AgentHerd](https://github.com/zszz3/AgentHerd/tree/2ba3ddb69380b623eeaebf5a7c7aa2c5c8fd305c).

Agent-Noi is under the [MIT License](LICENSE).

<sub>The Herder's loop is a fork of [Pi](https://github.com/earendil-works/pi)'s agent loop (MIT, [`packages/herder-loop`](packages/herder-loop/UPSTREAM.md)). Its context management uses [acp-kernel](https://github.com/ranxianglei/acp-kernel) from [billion-context](https://github.com/ranxianglei/billion-context) (MIT plus an attribution term), copied into [`packages/context-kernel`](packages/context-kernel/UPSTREAM.md). See [References](docs/references.md). The desktop pet's figures come from community Codex pets: 大肥鱼 and Claude 娘 drawn by ZipZipPipe from [llm-pet](https://github.com/savanna0425/llm-pet), Clawd plus twelve anime figures from [awesome-codex-pet](https://github.com/legeling/awesome-codex-pet), and two pixel figures from [Petdex](https://petdex.dev). They are not under the MIT License and may not be used commercially; the characters belong to their original works. Every figure's maker, terms and link are in the [notice](apps/desktop/src/renderer/src/pet/figures/NOTICE.md).</sub>
