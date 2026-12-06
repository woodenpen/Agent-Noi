# Subscriptions and source comparisons

Choose a topic when you want a brief from your feeds. The assistant ranks recent RSS, repository and Hacker News entries, groups links to the same original, and shows the source behind each excerpt. Each profile starts with an empty focus. The owner supplies the sources, topic and feedback.

| What you want to do | Owner chat |
| --- | --- |
| Set or clear the topic | `/brief focus weekend route` or `/brief clear` |
| Read the current selection and open a source | `/brief` then `/brief show ID` |
| Give or undo feedback | `/brief vote ID up`, `/brief vote ID down` or `/brief vote ID clear` |
| See the current topic and feedback | `/brief settings` |
| Hand one source to a worker | `/brief handoff ID QUESTION` previews the task. `/brief-run ID WORKER "FOLDER" QUESTION` starts it. |
| Compare two to four distinct originals | `/team compare plan 1,2 Which entrance is accessible?` previews the sources. `/team compare start 1,2 Which entrance is accessible?` runs locally. Replace the example IDs with the ones shown in your own brief. |
| Read or continue a comparison | `/team show RUN_ID` or `/team resume RUN_ID` |

Each comparison reader takes one saved source. The editor receives their excerpts. The reviewer may request one rewrite. Every quoted passage is checked against its assigned source. Where a source contains no relevant passage the report marks the gap. To use your configured model, add `--model` immediately after `start`. A comparison works on the stored excerpts. Open the original link for the full notice.

## Run the examples

From the repository root after installing dependencies, these commands use synthetic notices and temporary profiles.

```sh
pnpm noi:brief-demo
pnpm noi:team-demo
pnpm noi:brief-eval
```

The first command imports notices, selects a topic, records a vote and reopens the same temporary database. The second compares entrance information from two venues alongside an unrelated printer update. It checks that the report cites the relevant sources and that reopening a completed run reuses its results. The third replays four topics at two cutoffs and reports ranking, source attribution and duplicate slots. The reserved example URLs identify fixtures and need no network service.

A local RSS or Atom snapshot can also be imported with `node packages/cli/bin/agentherd.ts brief import SOURCE_URL FILE`. Run `pnpm noi:demo` for team examples across scheduling, writing and file work, including a real file written by a local test worker. [General task guide](personal-task-teams.md) · [Ranking logic](../packages/core/src/brief-ranking.ts) · [Comparison checks](../packages/core/test/research-team.test.ts)
