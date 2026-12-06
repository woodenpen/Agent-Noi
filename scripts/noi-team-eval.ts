import assert from "node:assert/strict";
import { performance } from "node:perf_hooks";
import { setTimeout as delay } from "node:timers/promises";
import { createResearchTeam, runResearchTeam } from "../packages/core/src/research-team.ts";
import { teamStatus } from "../packages/core/src/research-team-store.ts";
import type { TeamInput, TeamModel } from "../packages/core/src/research-team-workers.ts";
import { Store } from "../packages/core/src/store.ts";

const question = "Compare the reported signals and identify missing evidence.";
const waits = [100, 60, 85, 45];
async function trial(width: 1 | 2) {
  const store = Store.open(":memory:");
  try {
    const ids = [1, 2, 3, 4];
    store.mailbox.importReadingFeed(
      "https://example.org/feed",
      ids.toReversed().map((id) => ({
        id: String(id),
        title: `Record ${id}`,
        body:
          id === 4
            ? ""
            : `The reported preference signal for record ${id} comes from a labeled comparison. Additional detail ${id}.`,
        link: `https://example.org/p/${id}`,
      })),
      "2026-12-06",
    );
    let concurrent = 0,
      peak = 0,
      calls = 0,
      readerBytes = 0;
    const worker: TeamModel = {
      ref: "scripted-delay",
      complete: async (_system, user, signal) => {
        const i = JSON.parse(user) as TeamInput;
        calls++;
        concurrent++;
        peak = Math.max(peak, concurrent);
        try {
          if (i.role === "read") {
            readerBytes += Buffer.byteLength(user);
            await delay(waits[i.source.id - 1], undefined, { signal });
            const quote = i.source.body.split(". ")[0] ?? "";
            return JSON.stringify({ quote, finding: quote });
          }
          await delay(i.role === "write" ? 30 : 20, undefined, { signal });
          if (i.role === "review")
            return JSON.stringify({ accepted: true, comment: "All references are present." });
          return JSON.stringify({
            points: i.cards
              .filter((c) => c.quote)
              .map((c) => ({ text: c.finding, sources: [c.source] })),
          });
        } finally {
          concurrent--;
        }
      },
    };
    const plan = createResearchTeam(store, ids, question, width, worker);
    // The broadcast baseline duplicates the same full source packet for each reader.
    const broadcast =
      ids.length *
      Buffer.byteLength(JSON.stringify({ role: "read", question, sources: plan.sources }));
    const start = performance.now();
    const run = await runResearchTeam(store, plan.id, { model: worker });
    const ms = performance.now() - start;
    assert.equal(teamStatus(run), "partial");
    assert.equal(calls, 6);
    assert.equal(peak, width);
    assert.deepEqual(
      run.draft.flatMap((p) => p.sources),
      [1, 2, 3],
    );
    assert.equal(run.cards.find((c) => c.source === 4)?.quote, "");
    return {
      width,
      time: ms,
      calls,
      peak,
      readerBytes,
      broadcast,
      output: JSON.stringify(run.draft),
    };
  } finally {
    store.close();
  }
}
const runs: Awaited<ReturnType<typeof trial>>[] = [];
for (let i = 0; i < 6; i++)
  for (const width of (i % 2 === 0 ? [1, 2] : [2, 1]) as (1 | 2)[]) runs.push(await trial(width));
assert.equal(new Set(runs.map((r) => r.output)).size, 1);
const result = ([1, 2] as const).map((width) => {
  const group = runs.filter((r) => r.width === width);
  const times = group.map((r) => r.time).sort((a, b) => a - b);
  const low = times[2],
    high = times[3],
    first = group[0];
  assert(low !== undefined && high !== undefined && first);
  return {
    width,
    runs: group.length,
    medianMs: Math.round((low + high) / 2),
    peak: first.peak,
    calls: first.calls,
    citedSources: 3,
    missingSources: 1,
    readerBytes: first.readerBytes,
    broadcastBytes: first.broadcast,
  };
});
console.log(
  "Same fixed responses and DAG. Four reader delays 100/60/85/45 ms, editor 30 ms, reviewer 20 ms. Interleaved trials; timings describe this fixture only.",
);
console.table(result);
