# Agent-Noi

[简体中文](README.zh-CN.md)

Agent-Noi is a personal agent for the desktop and Feishu. Give it a question, a file to work on, or a goal with several deliverables. It can answer directly, call a local worker, or coordinate a team. You can inspect each result, answer approval requests and return to unfinished work in a later conversation.

## How a team works

Suppose you want a customer update and an internal checklist from the same release notes. The two drafts can run in parallel. If you also ask for a single handover document, the step that assembles it waits for both drafts. Each worker gets the goal, the shared background and the outputs it needs from earlier steps. You can try this request in chat once you have configured a model.

```text
/team do --text Our release adds CSV export and fixes dark mode contrast. Draft a short customer update and a separate checklist for QA.
```

- **Scheduling.** The supervisor breaks a goal into steps with dependencies and expected outputs. Among ready steps, the scheduler gives priority to the longest remaining dependency chain. You can assign different installed tool agents to different steps.
- **Tools and delivery.** Tool agents run through the Agent Client Protocol (ACP) in a scratch workspace or a project you select. For a declared file output, the host checks the actual path and file size before passing a receipt downstream.
- **Memory and recovery.** You can inspect and correct personal preferences. The team separately saves step results and progress in SQLite. Revising one requirement reopens that branch and its dependents. Completed independent work remains available. An interrupted external action can be inspected before you decide whether to retry it.

## When something changes between conversations

For an unfinished goal, choose a source you already follow, such as an RSS feed or a GitHub repository. When a new notice may affect the plan, Agent-Noi shows the original requirement, a passage from the notice and the steps concerned. You can accept the change, skip the notice or mute that source for this goal. An unanswered suggestion expires. Accepting updates the plan. Resuming starts the revised work.

Try the exhibition example from the repository root with Node.js 22.18+ and pnpm.

```sh
pnpm install --frozen-lockfile
pnpm noi:follow-demo
```

The organizer moves a review from Friday to Wednesday. After confirmation, the team revisits the schedule, reuses the exhibit label and prepares the briefing. The demo checks its final output.

```text
After confirmation and resume: Wednesday | Exhibit A: city maps
Attempts: schedule=2, label=1, brief=1
```

The default replay uses fixture notices, owner responses and model replies. With a local model server, `pnpm noi:follow-demo http://127.0.0.1:8080/v1 MODEL` uses that model to decide which notices warrant a question. For an example with file I/O, `pnpm noi:demo` starts an ACP worker that reads a CSV and writes a Markdown report in a temporary project. [Task commands, demos and recorded model results](docs/personal-task-teams.md)

## Use the desktop app

On Windows or macOS, run these commands after installing dependencies. The setup flow connects your model service and pairs Feishu or Lark. You can then send a task from the desktop or your phone.

```sh
pnpm --filter @agentherd/desktop fetch-agents
pnpm --filter @agentherd/desktop start
```

The desktop also lets you review task history, manage memory, set reminders and read subscription briefs. [Goal follow-ups](docs/adr/0116-team-revisions-and-goal-follow-ups.md) · [Subscription briefs](docs/noi-reading-brief.md) · [Agent integrations](docs/spec/03-agents.md)

## License and credits

Agent-Noi is built on [AgentHerd](https://github.com/zszz3/AgentHerd).

The code is available under the [MIT license](LICENSE). The supervisor uses the [Pi agent loop](packages/herder-loop/UPSTREAM.md) and [acp-kernel](https://github.com/ranxianglei/acp-kernel) from [billion-context](https://github.com/ranxianglei/billion-context). The desktop figures have separate terms and artist credits. [Context kernel license](packages/context-kernel/LICENSE) · [Artwork notices](apps/desktop/src/renderer/src/pet/figures/NOTICE.md)
