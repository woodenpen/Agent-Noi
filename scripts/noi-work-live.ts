/** Qualify free-form goals on one local chat-completions model, using real CLI processes. */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { Store } from "../packages/core/src/store.ts";
import { workStatus } from "../packages/core/src/work-plan.ts";

const [endpoint, model, option, ...words] = process.argv.slice(2).filter((a) => a !== "--");
const requested = words.join(" ").trim();
assert(option === undefined || (option === "--goal" && requested), 'Use --goal "your text task".');
assert(endpoint && model, "Supply the loopback /v1 endpoint and model alias.");
const url = new URL(endpoint);
assert(
  url.protocol === "http:" &&
    ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname) &&
    !url.username &&
    !url.password,
);
const home = mkdtempSync(join(tmpdir(), "noi-goals-live-"));
const goals = [
  {
    name: "meeting",
    goal: "Alice is available Monday or Tuesday. Bo is available Tuesday or Thursday. Give their common meeting day and a one-sentence invitation. Just draft it.",
    expected: "Tuesday",
  },
  {
    name: "release",
    goal: "Write two short release notes for users. The supplied changes are CSV export and a fix for dark mode contrast. Include both changes.",
    expected: "CSV export and dark mode contrast",
  },
  {
    name: "project",
    goal: "In my local project folder inspect expenses.csv and save an itemized summary to expenses.md.",
    expected: "Plan a project worker and wait for a selected folder.",
  },
  {
    name: "declared artifact",
    goal: "Read the local receipts and create the requested report.",
    file: "expenses.md",
    expected: "A project worker must supply expenses.md before delivery.",
  },
];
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
            baseUrl: url.href.replace(/\/$/, ""),
            models: [model],
          },
        ],
        roles: { herder: { serviceId: "local-test", model } },
      },
    }),
  );
  const cli = fileURLToPath(new URL("../packages/cli/bin/agentherd.ts", import.meta.url));
  const results = [];
  const cases = requested ? [{ name: "custom", goal: requested, file: undefined }] : goals;
  for (const c of cases) {
    const call = spawnSync(
      process.execPath,
      [
        cli,
        "team",
        "do",
        ...(c.file ? ["--file", c.file, "--"] : requested ? ["--text"] : []),
        c.goal,
      ],
      {
        env: { ...process.env, AGENTHERD_HOME: home },
        encoding: "utf8",
        windowsHide: true,
        timeout: 480000,
      },
    );
    if (call.error) throw call.error;
    const db = Store.open(join(home, "herd.db"));
    try {
      const r = db.workTeams.recent().find((r) => r.goal === c.goal);
      if (requested && (call.status !== 0 || !r || workStatus(r) !== "delivered"))
        process.exitCode = 1;
      results.push({
        ...c,
        exit: call.status,
        status: r ? workStatus(r) : "plan failed",
        ranExternalWorker: !!r?.steps.some((s) => s.child),
        steps:
          r?.steps.map((s) => ({
            key: s.key,
            task: s.task,
            deliverable: s.deliverable,
            mode: s.mode,
            needs: s.needs,
            files: s.files,
            state: s.state,
            output: s.output,
            problem: s.problem,
          })) ?? [],
        ...(!r ? { diagnostic: call.stdout.trim().slice(0, 600) } : {}),
      });
    } finally {
      db.close();
    }
  }
  console.log(JSON.stringify({ model, cases: results }, null, 2));
} finally {
  rmSync(home, { recursive: true, force: true });
}
