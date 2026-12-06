/** Optional external retrieval benchmark. Cranfield relevance judgments are used only by the scorer. */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gunzipSync } from "node:zlib";
import { briefTerms, type ReadingLetter, rankBrief } from "../packages/core/src/brief-ranking.ts";

const url = "https://ir.dcs.gla.ac.uk/resources/test_collections/cran/cran.tar.gz";
const digest = "8a1b4594aab4f49cf9227af4c1262c4c52c6a8969d019211736fd9c03963dea9";
const path = process.argv.slice(2).find((arg) => arg !== "--");
async function loadArchive() {
  if (path) return readFileSync(path);
  const response = await fetch(url, { signal: AbortSignal.timeout(90000) });
  if (!response.ok)
    throw new Error(
      `Cranfield download returned HTTP ${response.status}. Supply a local copy of cran.tar.gz.`,
    );
  return Buffer.from(await response.arrayBuffer());
}

function records(text: string) {
  const docs: { id: number; title: string; body: string }[] = [];
  let field: "title" | "body" | undefined;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (line.startsWith(".I ")) {
      docs.push({ id: Number(line.slice(3)), title: "", body: "" });
      field = undefined;
    } else if (/^\.[A-Z]$/.test(line)) {
      field = line === ".T" ? "title" : line === ".W" ? "body" : undefined;
    } else if (line && field) {
      const doc = docs.at(-1);
      assert(doc);
      doc[field] = doc[field] ? `${doc[field]} ${line}` : line;
    }
  }
  return docs;
}

function scores(ids: number[], positives: ReadonlySet<number>) {
  const hits = ids.map((id) => positives.has(id));
  const weight = (i: number) => 1 / Math.log2(i + 2);
  const ideal = Array.from({ length: Math.min(positives.size, 3) }, (_, i) => weight(i)).reduce(
    (a, b) => a + b,
    0,
  );
  const first = hits.indexOf(true);
  return [
    ideal ? hits.reduce((s, hit, i) => s + (hit ? weight(i) : 0), 0) / ideal : 0,
    first < 0 ? 0 : 1 / (first + 1),
    hits.some(Boolean) ? 1 : 0,
  ];
}

const compressed = await loadArchive();
const data = compressed[0] === 31 && compressed[1] === 139 ? gunzipSync(compressed) : compressed;
assert.equal(createHash("sha256").update(data).digest("hex"), digest, "unexpected archive content");
const scratch = mkdtempSync(join(tmpdir(), "noi-cranfield-"));
try {
  const archive = join(scratch, "cran.tar");
  writeFileSync(archive, data);
  const member = (name: string) =>
    execFileSync("tar", ["-xOf", archive, name], {
      encoding: "utf8",
      maxBuffer: 3_000_000,
      windowsHide: true,
    });
  const corpus: ReadingLetter[] = records(member("cran.all.1400")).map((d) => ({
    ...d,
    sourceId: "cran",
    sourceName: "Cranfield",
    vote: 0,
  }));
  const queries = records(member("cran.qry"));
  const judgments = new Map<number, Set<number>>();
  const rows = member("cranqrel").trim().split(/\r?\n/);
  for (const row of rows) {
    const [qid, did, grade] = row.trim().split(/\s+/).map(Number);
    assert(qid && did && grade !== undefined);
    const positives = judgments.get(qid) ?? new Set<number>();
    if (grade > 0) positives.add(did);
    judgments.set(qid, positives);
  }
  assert.equal(corpus.length, 1400);
  assert.equal(queries.length, 225);
  assert.equal(rows.length, 1837);
  assert.deepEqual(
    corpus.filter((d) => !d.title && !d.body).map((d) => d.id),
    [471, 995],
  );
  assert(queries.every((q) => q.body.length > 0));
  const words = corpus.map((d) => ({
    id: d.id,
    terms: new Set(briefTerms(`${d.title} ${d.body}`)),
  }));
  const sums = { overlap: [0, 0, 0], noi: [0, 0, 0] };
  for (const [index, q] of queries.entries()) {
    // The collection's qrels number the queries by position, including gaps in original .I labels.
    const positives = judgments.get(index + 1);
    assert(positives?.size, `missing positive judgments for query ${index + 1}`);
    const query = [...new Set(briefTerms(q.body))];
    const overlap = words
      .map((d) => ({ id: d.id, value: query.filter((w) => d.terms.has(w)).length }))
      .filter((d) => d.value > 0)
      .sort((a, b) => b.value - a.value || b.id - a.id)
      .slice(0, 3)
      .map((d) => d.id);
    const ranked = rankBrief(corpus, q.body).map((p) => p.id);
    for (const variant of ["overlap", "noi"] as const) {
      const result = scores(variant === "noi" ? ranked : overlap, positives);
      sums[variant] = sums[variant].map((v, i) => v + (result[i] ?? 0));
    }
  }
  console.log(
    "Cranfield • 1400 documents, 225 queries, 1837 published judgments. Binary relevance = grade > 0.",
  );
  console.table(
    Object.entries(sums).map(([variant, totals]) => {
      const [ndcg, mrr, hit] = totals.map((v) => Number((v / queries.length).toFixed(3)));
      return { variant, "binary nDCG@3": ndcg, "MRR@3": mrr, "Hit@3": hit };
    }),
  );
} finally {
  rmSync(scratch, { recursive: true, force: true });
}
