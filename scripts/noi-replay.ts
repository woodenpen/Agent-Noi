import assert from "node:assert/strict";
import { type BriefVariant, rankBrief, readingUrl } from "../packages/core/src/brief-ranking.ts";
import { isEntry } from "./entry.ts";
import { arrivals, calibrationSize, cutoffs, type Reader, readers } from "./noi-corpus.ts";

const variants: BriefVariant[] = ["recent", "lexical", "grouped", "personal"];
const k = 3;
const gain = (grade: number, position: number) => (2 ** grade - 1) / Math.log2(position + 2);
const resourceId = (url: string) => new URL(url).pathname.split("/").at(-1) ?? "";

export function evaluate(reader: Reader, cutoff: number, variant: BriefVariant) {
  assert(Object.keys(reader.votes).every((id) => Number(id) <= calibrationSize));
  const history = arrivals
    .filter((l) => l.id <= cutoff)
    .map((l) => ({ ...l, vote: reader.votes[l.id] ?? 0 }));
  const pool = history.filter((l) => l.id > calibrationSize);
  const eligible = new Set(pool.map((l) => l.id));
  const picks = rankBrief(history, reader.query, { variant, limit: k, eligible });
  const idealResources = new Set(pool.map((l) => resourceId(l.link ?? "")));
  const ideal = Array.from(idealResources, (id) => reader.grades[id] ?? 0)
    .sort((a, b) => b - a)
    .slice(0, k)
    .reduce((sum, grade, i) => sum + gain(grade, i), 0);
  const seen = new Set<string>();
  let dcg = 0;
  let relevant = 0;
  let duplicates = 0;
  for (const [position, pick] of picks.entries()) {
    for (const id of pick.evidence) {
      const origin = pool.find((l) => l.id === id);
      assert(
        origin && readingUrl(origin.link) === pick.link,
        "citation must refer to an available copy of the same resource",
      );
    }
    const id = resourceId(pick.link ?? "");
    if (seen.has(id)) {
      duplicates++;
      continue;
    }
    seen.add(id);
    const grade = reader.grades[id] ?? 0;
    dcg += gain(grade, position);
    if (grade > 0) relevant++;
  }
  return {
    reader: reader.name,
    cutoff,
    variant,
    ndcg: ideal ? dcg / ideal : 0,
    precision: relevant / k,
    duplicates,
    filled: picks.length,
    ids: picks.map((p) => p.id),
  };
}

if (isEntry(process.argv[1], import.meta.url)) {
  const cases = readers.flatMap((reader) =>
    cutoffs.flatMap((at) => variants.map((v) => evaluate(reader, at, v))),
  );
  const summary = variants.map((variant) => {
    const sample = cases.filter((c) => c.variant === variant);
    const mean = (key: "ndcg" | "precision") =>
      Number((sample.reduce((n, c) => n + c[key], 0) / sample.length).toFixed(3));
    return {
      variant,
      cases: sample.length,
      "nDCG@3": mean("ndcg"),
      "P@3": mean("precision"),
      duplicateSlots: sample.reduce((n, c) => n + c.duplicates, 0),
      returned: sample.reduce((n, c) => n + c.filled, 0),
    };
  });
  const travelReader = readers.find((r) => r.name === "Weekend travel");
  assert(travelReader);
  const diagnostic = evaluate({ ...travelReader, query: "周末路线" }, arrivals.length, "personal");
  const helped = cases.filter((c) => {
    if (c.variant !== "personal") return false;
    const base = cases.find(
      (x) => x.reader === c.reader && x.cutoff === c.cutoff && x.variant === "grouped",
    );
    assert(base);
    return c.ndcg > base.ndcg + 1e-9;
  }).length;
  if (process.argv.includes("--json"))
    console.log(JSON.stringify({ summary, cases, diagnostic, helped }, null, 2));
  else {
    console.log(
      `Frozen replay: ${arrivals.length} arrivals, first ${calibrationSize} calibration-only; ${readers.length} topics × ${cutoffs.length} checkpoints. Duplicate slots earn zero.`,
    );
    console.table(summary);
    console.log(
      `Feedback improved nDCG on ${helped}/${readers.length * cutoffs.length} checkpoints over grouped retrieval. Chinese query on English-only text: ${diagnostic.filled} hits.`,
    );
  }
}
