# Agent-Noi personal research brief

Suppose you follow video alignment papers through a lab, a weekly roundup and Hacker News. Two feeds promote the same paper. A third link is a general diffusion tutorial. Agent-Noi shows which papers matched your topic, which links point to the same original, and which source supplied each extract. You can ask a worker one question about a selected paper.

## Run it

From the repository root, run `pnpm install --frozen-lockfile` with Node 22.18+ and pnpm. The demo starts a fresh CLI process for each step. It uses an isolated temporary home, displays the evidence, records a vote, and reopens the database.

```sh
pnpm noi:brief-demo
pnpm noi:brief-eval
node scripts/noi-replay.ts --json
```

To use real data, save a public RSS or Atom snapshot with at most 200 entries and 2 MB. For example, to read recent Hacker News submissions that reached 100 points, run the commands below. On Windows use `curl.exe` if PowerShell aliases `curl`.

```sh
curl -L "https://hnrss.org/newest?points=100" -o feed.xml
node packages/cli/bin/agentherd.ts brief import "https://hnrss.org/newest?points=100" feed.xml
node packages/cli/bin/agentherd.ts brief focus "agent memory"
node packages/cli/bin/agentherd.ts brief
```

Import reads the named file. The URL identifies its source. Reimporting matches existing entry IDs and keeps votes. New snapshot-only sources start paused. When using the desktop, add or resume a mailbox source for regular polling. The existing host schedules it. A snapshot with no entries reports an empty result; an RSS entry with only link metadata displays its title and a source link.

Use an actual returned letter ID in these examples. The slash forms also work in the owner chat. The local CLI accepts the same `brief` subcommands without the slash.

| Action | Command |
| --- | --- |
| Inspect a letter, including its feed text | `/brief show 12` |
| Like, dislike or undo a vote | `/brief vote 12 up`, `/brief vote 12 down`, `/brief vote 12 clear` |
| Inspect the saved topic and recent vote IDs | `/brief settings` |
| Clear the saved reading topic | `/brief clear` |
| Preview a cited work request | `/brief handoff 12 Which signal ranks the preference pairs?` |
| Start that work from owner chat with a configured profile and an existing folder | `/brief-run 12 codex "~/research" Which signal ranks the preference pairs?` |

The last command creates a normal tracked task. Its report uses the owner's question as its title. Its transcript carries the original URL and local letter ID. In a model-enabled owner conversation, “what should I read about agent memory?” can use the read-only `research_brief` tool. A one-off topic leaves the stored topic intact. The existing morning digest can prioritize relevant reading alongside other scheduled items.

## Why build this on AgentHerd?

| Evidence from other projects | Design choice in Noi |
| --- | --- |
| AgentHerd already polls sources, files letters, schedules a digest and starts approved tasks. A contributor added ZCode as a qualified worker through the existing ACP interface. [Upstream base](https://github.com/zszz3/AgentHerd/tree/2ba3ddb69380b623eeaebf5a7c7aa2c5c8fd305c), [ZCode PR](https://github.com/zszz3/AgentHerd/pull/203) | Extend a real entry point. Reuse the mailbox, owner check, host tool and worker lifecycle. |
| MiniCode is a terminal coding agent. One fork implemented its CLI in Go. Another added a domain knowledge service and a separate retrieval evaluation suite. [MiniCode architecture](https://github.com/LiuMengxuan04/MiniCode/blob/main/ARCHITECTURE.md), [Go implementation](https://github.com/ssbsunshengbo/MiniCode-go/commit/d90811bdc9cae38300e051e59f74c23d56a6dbd2), [knowledge service](https://github.com/Frrrrrranz/TCM-Agent/commit/d83548d1155e13bc4124cf76af08be24b34b6a50), [evaluation commit](https://github.com/Frrrrrranz/TCM-Agent/commit/83814b0d693d13f44c2886b9b23372d163c79bd5) | Adopt the idea of a vertical use case with a separable evaluation. Noi's implementation builds on AgentHerd. |
| Letta exposes persistent memory blocks that users and agents can inspect and edit. [Letta memory blocks](https://docs.letta.com/v1-sdk/memory/memory-blocks) | Persist a narrow piece of owner state. Expose commands to see it, correct it and undo feedback. |
| DeepSeek's Super-agent prototype listens to events for one GitHub repository. Its design distinguishes incoming events, work items, authorization and execution. [Prototype](https://github.com/deepseek-ai/dsh-superagent-prototype), [domain model](https://github.com/deepseek-ai/dsh-superagent-prototype/blob/main/docs/001-domain.md), [execution](https://github.com/deepseek-ai/dsh-superagent-prototype/blob/main/docs/003-execution.md) | Separate passive evidence from authorized work. Collapse repeated signals before they take the owner's attention. Preserve a citation when the owner chooses to start work. |

## Retrieval and state

1. Read at most 2,000 retained mailbox rows. RSS, GitHub repository subscriptions and HN can supply research letters. Personal mail, social mentions, scheduled jobs and work requests do not feed the ranker.
2. Normalize words with NFKC and case folding. Index overlapping pairs of Han characters. Count title occurrences twice and calculate BM25 with `k1=1.2` and `b=0.75` on the eligible unread pool. Require a matching term. Return at most three resources. Break ties by arrival ID.
3. A like or dislike records a single vote on a letter. For a source with `u` upvotes and `d` downvotes, multiply the lexical score by `1 + 0.6 × (u − d) / (2 + u + d)`. One upvote gives 1.2. Repeating that vote keeps the same count. Undoing it restores eligibility unless another copy still has a vote. Changing focus preserves source votes.
4. Normalize HTTP(S) links, discard tracking parameters and fragments, and retain other resource-identifying query values. Show the top-ranked copy and its matching evidence IDs. Missing or unusable URLs stay separate. A displayed excerpt is taken from feed text. `show` opens the retained record, and the URL goes to the publisher. A link is a locator, not a factual verification of the publisher's claims.

The [ranker](../packages/core/src/brief-ranking.ts), [command and handoff](../packages/core/src/reading-brief.ts), [mailbox store](../packages/core/src/mailbox-store.ts) and [decision record](adr/0113-personal-research-brief.md) are short entry points for reviewing the change.

## Frozen temporal replay

The corpus contains 26 manually ordered arrivals from four illustrative feeds, using real paper titles and links plus short authored descriptions. The first four entries supply scripted historical votes. The remaining 22 can be recommended. Four questions are ranked after arrival 15 and again after arrival 26. Judgments on the 0–3 scale are keyed by original paper. They are read by the scorer only. Later arrivals are invisible at the earlier checkpoint. The two checkpoints overlap and the judgments come from one authored fixture. [Corpus and judgments](../scripts/noi-corpus.ts), [replay and scorer](../scripts/noi-replay.ts)

| Variant | nDCG@3 | Precision@3 | Duplicate slots | Returned / offered slots |
| --- | ---: | ---: | ---: | ---: |
| Newest arrivals | 0.245 | 0.292 | 0 | 24 / 24 |
| BM25 | 0.907 | 0.750 | 5 | 23 / 24 |
| BM25 + URL grouping | 0.988 | 0.917 | 0 | 22 / 24 |
| BM25 + grouping + source feedback | 0.988 | 0.917 | 0 | 22 / 24 |

nDCG compares the order with ideal unique papers available at that checkpoint. A second copy earns zero gain. Precision counts unique relevant resources and always divides by three, even when the brief returns fewer. For every pick, the scorer checks that each cited ID was already available and resolves to the selected resource.

Grouping accounted for the measured improvement. Source feedback changed which copy could lead and moved equally relevant candidates in a controlled test. It added no measured nDCG on these eight checkpoints. The extra diagnostic asks for “长期记忆智能体” against English-only descriptions and returns zero items. Multilingual candidate retrieval is a plausible next experiment. An independent relevance set, prospective reader feedback, time-to-read and live worker answer quality would measure different properties from this fixture.

## Independent retrieval benchmark

Cranfield provides 1,400 documents, 225 queries and 1,837 published query–document judgments. Use `pnpm noi:cranfield` for a download and replay, or `pnpm noi:cranfield /path/to/cran.tar.gz` to supply the archive. The script uses Node and the system `tar`, verifies the uncompressed archive's SHA-256, and reads three named members. The collection fits the mailbox's 2,000-letter retention window. [University of Glasgow collection](https://ir.dcs.gla.ac.uk/resources/test_collections/cran/), [ir_datasets documentation](https://ir-datasets.com/cranfield.html), [benchmark code](../scripts/noi-cranfield.ts)

| Ranker | Binary nDCG@3 | MRR@3 | Hit@3 |
| --- | ---: | ---: | ---: |
| Number of distinct matching query terms | 0.207 | 0.319 | 0.427 |
| Noi production ranker | 0.348 | 0.473 | 0.689 |

Both receive the same title and abstract, use the same tokenizer and break ties by document ID. The overlap baseline counts each matched term once. Noi accounts for term rarity, document length and title frequency. Scores count grades greater than zero as relevant, treat unjudged documents as zero, and average over all 225 queries. The two blank source records are retained. The benchmark supplies one source and no owner votes or duplicate URLs. It independently measures lexical retrieval. The separate subscription replay measures duplicate slots and source feedback.

## Verification

The new path is exercised by the [CLI import test](../packages/cli/test/brief-import.test.ts), [ranking and migration tests](../packages/core/test/reading-brief.test.ts), [owner and scheduled-digest test](../packages/core/test/e2e/mailbox.e2e.test.ts), [cited worker test](../packages/core/test/e2e/relay.e2e.test.ts) and [conversational tool test](../packages/herder/test/mailbox.test.ts). The project has separate tests for the inherited desktop and channels. The demo and replay use no external model calls.
