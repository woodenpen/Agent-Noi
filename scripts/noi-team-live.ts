/** Optional end-to-end qualification. Feed notes are authored descriptions of public papers. */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { teamFinished, teamStatus } from "../packages/core/src/research-team-store.ts";
import { Store } from "../packages/core/src/store.ts";

const [endpoint, model] = process.argv.slice(2).filter((s) => s !== "--");
assert(endpoint && model, "Usage: pnpm noi:team-live http://127.0.0.1:PORT/v1 MODEL");
const url = new URL(endpoint);
assert(
  url.protocol === "http:" &&
    ["127.0.0.1", "[::1]", "localhost"].includes(url.hostname) &&
    !url.username &&
    !url.password,
  "Use a loopback model endpoint.",
);
const baseUrl = url.href.replace(/\/$/, "");
const sources = [
  {
    id: 1,
    title: "VideoDPO",
    body: "VideoDPO uses an automatic preference score to rank video pairs.",
    link: "https://arxiv.org/abs/2412.14167",
  },
  {
    id: 2,
    title: "Improving Video Generation with Human Feedback",
    body: "Human preference judgments are used to train a video reward model.",
    link: "https://arxiv.org/abs/2501.13918",
  },
  {
    id: 3,
    title: "Dense Passage Retrieval",
    body: "Two encoders retrieve evidence passages for open-domain question answering.",
    link: "https://arxiv.org/abs/2004.04906",
  },
  {
    id: 4,
    title: "MemGPT",
    body: "A memory hierarchy manages conversational context across interactions.",
    link: "https://arxiv.org/abs/2310.08560",
  },
  {
    id: 5,
    title: "Reflexion",
    body: "The agent stores verbal feedback in episodic memory across trials.",
    link: "https://arxiv.org/abs/2303.11366",
  },
];
const video = "How does each paper obtain its video preference signal?";
const cases = [
  { name: "video pair", question: video, ids: [1, 2], expected: [1, 2] },
  { name: "video with distractor", question: video, ids: [1, 3], expected: [1] },
  {
    name: "agent memory",
    question: "What information do these agents retain in memory?",
    ids: [4, 5],
    expected: [4, 5],
  },
];
const home = mkdtempSync(join(tmpdir(), "noi-team-live-"));
const cli = fileURLToPath(new URL("../packages/cli/bin/agentherd.ts", import.meta.url));
const run = (args: string[]) =>
  spawnSync(process.execPath, [cli, ...args], {
    env: { ...process.env, AGENTHERD_HOME: home },
    encoding: "utf8",
    windowsHide: true,
    timeout: 300_000,
  });
const obj = (properties: Record<string, unknown>) => ({
  type: "object",
  properties,
  required: Object.keys(properties),
  additionalProperties: false,
});
const same = (a: number[], b: number[]) => a.length === b.length && a.every((id) => b.includes(id));

async function singlePass(question: string, selected: typeof sources) {
  const idField = { type: "integer", enum: selected.map((s) => s.id) };
  const schema = obj({
    points: {
      type: "array",
      items: obj({ text: { type: "string" }, sources: { type: "array", items: idField } }),
    },
    quotes: {
      type: "array",
      items: obj({
        id: idField,
        quote: { type: "string", enum: [...selected.map((s) => s.body), ""] },
      }),
    },
  });
  const response = await fetch(`${baseUrl}/chat/completions`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    redirect: "error",
    signal: AbortSignal.timeout(60_000),
    body: JSON.stringify({
      model,
      max_tokens: 1024,
      response_format: {
        type: "json_schema",
        json_schema: { name: "single_pass", strict: true, schema },
      },
      messages: [
        {
          role: "system",
          content:
            'Answer from the supplied source bodies. Return {"points":[{"text":"supported claim","sources":[source ID]}],"quotes":[{"id":1,"quote":"exact passage"}]}. Address every source that supports any part of the question. For an unrelated source omit the point and quote. No outside knowledge.',
        },
        { role: "user", content: JSON.stringify({ question, sources: selected }) },
      ],
    }),
  });
  assert(response.ok, `Local model HTTP ${response.status}`);
  const completion = (await response.json()) as { choices: { message: { content: string } }[] };
  const raw = completion.choices[0]?.message.content ?? "";
  try {
    const response = JSON.parse(raw) as {
      points: { text: string; sources: number[] }[];
      quotes: { id: number; quote: string }[];
    };
    const linked = new Set(response.points.filter((p) => p.text?.trim()).flatMap((p) => p.sources));
    const supported = selected
      .filter(
        (s) =>
          linked.has(s.id) &&
          response.quotes.some(
            (q) => q.id === s.id && q.quote.length >= 6 && s.body.includes(q.quote),
          ),
      )
      .map((s) => s.id);
    return {
      formatValid: response.points.every(
        (p) => p.text && p.sources.length && p.sources.every((id) => supported.includes(id)),
      ),
      supported,
      raw,
    };
  } catch {
    return { formatValid: false, supported: [] as number[], raw };
  }
}
try {
  writeFileSync(
    join(home, "config.json"),
    JSON.stringify({
      locale: "en",
      models: {
        services: [
          {
            id: "local-test",
            name: "Local test",
            kind: "openai-compatible",
            baseUrl,
            models: [model],
          },
        ],
        roles: { herder: { serviceId: "local-test", model } },
      },
    }),
  );
  const file = join(home, "feed.xml");
  writeFileSync(
    file,
    `<rss><channel>${sources
      .toReversed()
      .map(
        (s) =>
          `<item><guid>${s.id}</guid><title>${s.title}</title><description>${s.body}</description><link>${s.link}</link></item>`,
      )
      .join("")}</channel></rss>`,
  );
  assert.equal(run(["brief", "import", "https://demo.example/publications", file]).status, 0);
  const results = [];
  for (const c of cases) {
    const single = await singlePass(
      c.question,
      sources.filter((s) => c.ids.includes(s.id)),
    );
    const command = run(["team", "start", "--model", c.ids.join(","), c.question]);
    if (command.error) throw command.error;
    const id = /\/team show ([\da-f-]{36})/.exec(command.stdout)?.[1];
    assert(id, command.stdout);
    const db = Store.open(join(home, "herd.db"));
    try {
      const t = db.researchTeams.get(id);
      assert(t);
      const points = teamFinished(t) ? t.draft : [];
      const supported = [...new Set(points.flatMap((p) => p.sources))].sort((a, b) => a - b);
      results.push({
        ...c,
        single: {
          calls: 1,
          exactSourceSet: single.formatValid && same(single.supported, c.expected),
          ...single,
        },
        team: {
          status: teamStatus(t),
          calls: t.steps.reduce((n, s) => n + s.attempts, 0),
          supported,
          exactSourceSet: teamFinished(t) && same(supported, c.expected),
          steps: t.steps.map((s) => ({
            key: s.key,
            state: s.state,
            attempts: s.attempts,
            ...(s.error ? { error: s.error } : {}),
          })),
          cards: t.cards,
          points,
          review: t.review ?? null,
        },
      });
    } finally {
      db.close();
    }
  }
  console.log(
    JSON.stringify(
      {
        model,
        fixture:
          "Five authored short descriptions of public papers, three questions. Exact source set checks citation coverage, not semantic correctness.",
        cases: results,
      },
      null,
      2,
    ),
  );
} finally {
  rmSync(home, { recursive: true, force: true });
}
