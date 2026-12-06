# Agent-Noi

[简体中文](README.zh-CN.md)

Agent-Noi is a personal assistant for desktop and Feishu. It remembers how you like to work, can delegate a goal to several agents, and follows up when a source you chose changes something you were counting on.

Suppose you're organizing an exhibition. The schedule and exhibit labels are ready when the organizer moves the review from Friday to Wednesday. Noi shows the old date alongside the organizer’s notice and asks whether to adjust the schedule. If you agree and resume, the team updates the schedule and briefing. It reuses the finished labels.

## What it remembers

- **Your preferences and decisions.** Tell Noi “When you give me a recap, use a numbered list.” You can inspect, edit or forget the entry in desktop memory. The assistant recalls relevant context each turn. After a team delivers, ask for a personal recap or use `/team recap ID`. It selects passages from the saved results and labels each with its step so you can open the original.
- **What you're waiting for.** Bind an unfinished goal to a source you follow, such as an RSS feed or GitHub repository. A follow-up includes the original constraint, the new passage and the steps it affects. Accept, skip, or mute this source for this goal. An unanswered question expires.
- **What you want to read.** Set a topic for your subscription brief. Noi groups items pointing to the same original and keeps their source links. Your votes adjust source ranking and can be cleared.

## Give it work

Ask a question, hand one task to a worker, or give the assistant a goal with several outputs. To try a text-only team in owner chat, use this example.

```text
/team do --text Our release adds CSV export and fixes text contrast in dark mode. Draft a customer update and a separate acceptance checklist for QA.
```

The planner names each deliverable and its dependencies. Among ready steps, the scheduler starts the longest remaining chain first, with up to four steps in flight. Each worker sees the shared goal and the results its step depends on. A tool step can use an installed ACP worker in a chosen folder. When you declare a file, Noi checks its path and size on disk. Step results are saved in SQLite so you can inspect them later, resume a run, or revise one branch. [Task commands and file example](docs/personal-task-teams.md)

## Try it locally

From the repository root, with Node.js 22.18+ and pnpm, replay the exhibition example.

```sh
pnpm install --frozen-lockfile
pnpm noi:follow-demo
```

The replay supplies the notices, model replies and owner clicks. It checks the final date and prints the number of attempts per step. For a file example, `pnpm noi:demo` starts an ACP subprocess that reads a CSV and writes a Markdown report. To run your own tasks on Windows or macOS, start the desktop app and follow setup to choose a model service and connect Feishu or Lark.

```sh
pnpm --filter @agentherd/desktop fetch-agents
pnpm --filter @agentherd/desktop start
```

[Capability inventory, evidence and open questions](docs/personal-agent-capabilities.md) · [Subscription brief](docs/noi-reading-brief.md) · [Supported workers](docs/spec/03-agents.md)

## License and credits

Agent-Noi is built on [AgentHerd](https://github.com/zszz3/AgentHerd).

The code uses the [MIT license](LICENSE). The supervisor uses the [Pi agent loop](packages/herder-loop/UPSTREAM.md) and [acp-kernel](https://github.com/ranxianglei/acp-kernel) from [billion-context](https://github.com/ranxianglei/billion-context). The desktop figures have separate terms. [Context kernel license](packages/context-kernel/LICENSE) · [Artwork credits](apps/desktop/src/renderer/src/pet/figures/NOTICE.md)
