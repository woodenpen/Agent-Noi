# A personal research team for comparisons across sources

An owner who monitors video generation asks how two papers obtain their preference labels. Readers extract source passages. The editor compares them. The reviewer can send the draft back. The output puts the claim, source ID, verbatim excerpt, and link within reach of the owner. A third source can explicitly contribute no evidence. Inputs are the subscription excerpts saved in the mailbox.

## Run it

Node 22.18+ and pnpm are required. From the repository root run `pnpm install --frozen-lockfile`, then `pnpm noi:team-demo`. The demo imports three public-paper descriptions into a temporary home, starts a local team via the production CLI, reopens it from another process, and verifies that resuming a finished team leaves its output intact.

| In owner chat | What happens |
| --- | --- |
| `/brief` | Find candidate reading-letter IDs. Use the existing brief filters or ask the Herder for a one-off search. |
| `/team plan 1,2 How do the studies obtain preference labels?` | Preview the original links and the two start commands. IDs in this example refer to your saved letters. |
| `/team start 1,2 How do the studies obtain preference labels?` | Run the offline extractive baseline. A term-overlap score picks a sentence. A local check reports evidence coverage. |
| `/team start --model 1,2 How do the studies obtain preference labels?` | Use the owner's configured Herder model. Each role receives a fresh system instruction and its own JSON input. |
| `/team start --model --serial 1,2 Compare the evidence` | Use one slot in this run. The default is two. |
| `/team list`, `/team show RUN_ID`, `/team resume RUN_ID`, `/team forget RUN_ID` | List the 20 most recent runs, show the evidence and step states, continue an interrupted run, or remove its saved snapshot. An active lease prevents deletion. |

The CLI equivalent is `node packages/cli/bin/agentherd.ts team ...`. It prints the run ID before dispatch. For model mode configure the **Herder** model in desktop settings first. Plan and recall also work as read-only tools on an owner's conversational turn. A feed item can supply evidence but cannot start a team. One-source `/brief-run` remains the route to an ACP worker with a working directory. [Reading brief guide](noi-reading-brief.md)

## Scheduling and memory

```mermaid
flowchart LR
    O[Owner selects sources and a question] --> R1[Reader A]
    O --> R2[Reader B]
    O --> R3[Reader C]
    R1 -->|Card A| E[Editor]
    R2 -->|Card B| E
    R3 -->|Card C or explicit gap| E
    E --> V[Reviewer]
    V -->|Approve| D[Saved report with citations]
    V -. One revision .-> E
```

The coordinator assigns one reader per selected source. It scans the ready steps in selection order and launches up to the per-run limit. Whenever one finishes, a free slot can take another ready step immediately. The editor waits for **every** reader to complete, including readers that found nothing. The review depends on the editor. The forward dependencies are acyclic. A rejected review resets only the editorial stages once. This design gives the editor all available excerpts and avoids making a fast reader wait for a slow sibling before admitting the next reader. [Coordinator](../packages/core/src/research-team.ts)

| Participant | Information it receives | Artifact it returns |
| --- | --- | --- |
| Lead and coordinator | Owner's question, selected IDs, task states. Each URL has one immutable snapshot, with up to 1,600 characters of cleaned body. | Plan, run ID and persisted progress. |
| Reader | Question and its own source ID, title, link and body. | One verbatim quote and its interpretation, or two empty fields for a gap. |
| Editor | Question and evidence cards sorted by source ID. A requested rewrite also sees the previous draft and review comment. | Up to six claims citing the IDs of cards with evidence. |
| Reviewer | Question, cards and current draft. | Acceptance or a reason to revise. |
| Owner on a later day | Stored question, status, finished claims if accepted, excerpts, links, step attempts and review. | Can resume an interrupted run or forget the saved record. |

The coordinator checks quotes against the assigned body and checks cited IDs against the cards. If an editor omits a card containing evidence, the second attempt asks it to write a separate claim for each evidenced source. The runtime binds these fields to their source IDs. It still validates the text and submits it for review. A reviewer can approve an irrelevant passage or a mistaken interpretation. Owners can inspect every excerpt. Model workers get no tools, previous conversation, or database access. Per-role schemas constrain compatible chat-completions endpoints. Other providers use a JSON prompt and the same validator. [Worker contracts](../packages/core/src/research-team-workers.ts) · [Model adapter](../packages/herder/src/models.ts)

## Interruptions and delivery

Validated results are committed after each step. Each step has at most two attempts per execution pass and a 35-second default deadline per attempt. After a second negative review, the run retains the rejected result and stops. An interrupted run can be resumed with its original model reference. Completed readers keep their cards. A 90-second SQLite lease fences out concurrent coordinators, and a stale token cannot overwrite the new owner's progress. A process crash after a remote model answered and before the write can repeat a billable request. The saved record keeps the latest 80 transitions and survives mailbox cleanup until the owner forgets it. [Persistent state](../packages/core/src/research-team-store.ts)

An accepted report is labeled *delivered* if all sources returned quotes, *partial* if some abstained, and *insufficient evidence* if all abstained. *Blocked* means an attempted step failed. A failed run still shows completed source cards and the error. These labels report the state of the work and the cards supplied by the readers. [Command and rendering](../packages/core/src/research-team-command.ts)

## Measurements

**Scheduler replay.** `pnpm noi:team-eval` fixes four reader delays at 100, 60, 85 and 45 ms, plus 30 ms for editing and 20 ms for review. Six runs at each width alternate order. On Windows, Node 24.13.0, the median in one recorded run was **368 ms with one slot and 228 ms with two**. Peak active roles rose from one to two. All twelve runs took six logical calls, returned the same cited points, cited three sources and recorded one gap. The reader JSON inputs totaled 963 bytes, compared with 2,700 bytes if every reader received every source. These figures describe scripted waits and reader payloads only. They exclude system instructions and schemas and do not estimate provider latency, total tokens or costs. [Replay](../scripts/noi-team-eval.ts)

**Real local model.** Five short, authored descriptions of public papers form three comparison tasks. A single model call sees all the selected descriptions. The team uses the same model and endpoint, a 1,024-token per-call output limit, and multiple calls. The expected source set is declared in advance in the harness. We check cited IDs and verbatim quotes separately from reading the meaning of the claims. The examples were used during development and are suitable for failure analysis. [Harness and fixtures](../scripts/noi-team-live.ts) · [Inputs, model outputs and manual observations](experiments/noi-team-qwen.json)

| Question | Expected relevant IDs | One direct call | Final team | Reading the actual result |
| --- | --- | --- | --- | --- |
| Automatic or human video preference? | 1, 2 | 1 | 1, 2 · 6 calls | The two claims distinguish the signals correctly. The reviewer's written objection conflicts with its acceptance flag. |
| Video preference with an unrelated retrieval study | 1 | 1 | 1, 3 · 5 calls | The team cites a real sentence from the retrieval paper that has no bearing on video preference. |
| What do MemGPT and Reflexion retain? | 4, 5 | No valid cited point | 4, 5 · 4 calls | The team assigns both IDs to Reflexion's episodic feedback. It leaves out MemGPT's conversational context. |

Before the source-keyed repair and prompt changes, the editor exhausted both attempts on two cases and the third reached delivery. In the final run all three reached delivery. Exact cited-source sets matched in **2/3** team cases and **1/3** single-pass cases. A manual reading found an attribution error in one of the two matching team cases. The direct model handled the distractor better. These three examples cannot establish a general quality advantage. A separate blind set with human judgments per claim would test relevance, attribution and completeness.

For a repeat, serve Qwen2.5-0.5B-Instruct GGUF Q4_K_M through llama.cpp b6328 on loopback. The recorded CPU run used two slots, an 8,192-token context, four threads, a server temperature of zero and seed 17. With the server model alias `noi-small`, run `pnpm noi:team-live http://127.0.0.1:8080/v1 noi-small`. The script creates its own temporary profile. [Model](https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct-GGUF) · [Inference engine](https://github.com/ggml-org/llama.cpp/releases/tag/b6328)

## Research behind the design

- LLMCompiler separates planning from dependency-aware dispatch and function execution. Noi uses the same independence criterion, with a small fixed graph determined by the owner's sources. [Kim et al., ICML 2024](https://proceedings.mlr.press/v235/kim24y.html)
- MetaGPT uses role-specific work products in a standard workflow. The handoff here is a small evidence card that a program can check and save. [Hong et al., ICLR 2024](https://proceedings.iclr.cc/paper_files/paper/2024/hash/6507b115562bb0a305f1958ccc87355a-Abstract-Conference.html)
- A study of multi-agent failures identifies problems in task specification, coordination and verification. The explicit source contract, negative tests, and bounded review address these distinct failure sites. The experiments above show a verification failure that remains. [Cemri et al., NeurIPS 2025](https://papers.nips.cc/paper_files/paper/2025/hash/b1041e52d3be19f0a9bc491657488e4a-Abstract-Datasets_and_Benchmarks_Track.html)

The DeepSeek Super-agent prototype and MiniCode forks informed the earlier work on separating incoming events from owner-authorized work and on evaluating one domain workflow. Their original sources and the implemented differences are in the [reading brief research notes](noi-reading-brief.md).
