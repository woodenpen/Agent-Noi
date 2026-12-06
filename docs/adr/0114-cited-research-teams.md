# 0114. One coordinator gives source readers, an editor and a reviewer a shared research brief

Status: Accepted in Agent-Noi

## Context

The reading brief can send one citation to an ACP task. A reader comparing several papers needs to see which claim came from which paper, what is missing, and what survived an interrupted run. A group chat alone does not expose these facts.

## Decision

The owner selects two to four distinct subscription originals and asks a question. The Herder may propose a plan and recall previous work. An explicit owner start runs a dependency graph. A source reader sees only its excerpt. The editor receives the question and sorted evidence cards. The reviewer receives those cards and the draft. Roles in model mode are independent, tool-free requests to the configured Herder model. Local mode uses a deterministic extractor through the same contracts.

A single coordinator dispatches ready steps in source order, with a per-run width of two by default. It persists each validated result. A review can request one rewrite. An editor that omitted a supported card can use its normal retry to fill one field per evidenced source. An unknown citation, missing required field or unverified quote fails the step. The final report keeps the quotes, links and missing sources visible even when the reviewer accepts. Mechanical checks cannot establish relevance or entailment.

SQLite schema 21 stores the question, source snapshots, steps, model reference, accepted artifacts and recent transitions. A renewable token and expiry grant one writer per run. A resumed writer uses completed evidence again and retries unfinished work. A crash between receiving a provider response and saving the result can repeat that call. The owner can inspect or forget a run.

## Alternatives and consequences

An arbitrary model-generated graph could handle more task types. Our narrow paper comparison can be planned in code and its dependencies can be tested without a model. Sending the whole transcript to each role would also expose unrelated sources and make context costs grow with team size. The existing one-source worker remains available for tasks requiring tools, a working directory or a longer investigation. The team operates on subscription excerpts and cannot answer details available only in the full text.

See the [architecture, experiments and primary research](../noi-research-team.md) and [reading brief decision](0113-personal-research-brief.md).
