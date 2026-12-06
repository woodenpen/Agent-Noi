/** Three different saved owner goals. Text roles use fixtures; file work goes through a real ACP process. */
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { FakeChannel } from "../packages/channel-fake/src/index.ts";
import { Herd } from "../packages/core/src/herd.ts";
import { Store } from "../packages/core/src/store.ts";
import type { TeamModel } from "../packages/core/src/team-model.ts";
import {
  createWorkPlan,
  type WorkDefinition,
  type WorkPacket,
  workStatus,
} from "../packages/core/src/work-plan.ts";

type Step = WorkDefinition["steps"][number];
const textStep = (key: string, task: string, deliverable: string, needs: string[] = []): Step => ({
  key,
  task,
  deliverable,
  needs,
  mode: "text",
});
const meeting: WorkDefinition = {
  goal: "Find a common time and draft an invitation",
  context: JSON.stringify({ alice: ["Monday", "Tuesday"], bo: ["Tuesday", "Thursday"] }),
  steps: [
    textStep("alice", "Extract Alice's availability", "Days"),
    textStep("bo", "Extract Bo's availability", "Days"),
    textStep("invite", "Choose their overlap and draft the invitation", "A usable invitation", [
      "alice",
      "bo",
    ]),
  ],
};
const release: WorkDefinition = {
  goal: "Draft release notes and an internal checklist",
  context: "Export data as CSV. Fixed contrast in dark mode.",
  steps: [
    textStep("notes", "Draft customer-facing release notes", "Release note"),
    textStep("check", "List two checks for the release", "Checklist"),
  ],
};
const expense: WorkDefinition = {
  goal: "Turn the project's receipts into a report and hand its result to the owner",
  steps: [
    {
      key: "file",
      task: "Read expenses.csv and create expenses.md",
      deliverable: "The Markdown report, count and total",
      mode: "project",
      files: ["expenses.md"],
      needs: [],
    },
    textStep(
      "handoff",
      "Give the owner the receipt total and the artifact location",
      "Handoff message",
      ["file"],
    ),
  ],
};
const worker: TeamModel = {
  ref: "offline/fixtures",
  complete: async (_system, user) => {
    const p = JSON.parse(user) as WorkPacket;
    let output: string;
    switch (p.step.key) {
      case "alice":
      case "bo":
        output = (JSON.parse(p.context) as Record<string, string[]>)[p.step.key]?.join(",") ?? "";
        break;
      case "invite": {
        const [a, b] = p.inputs;
        const day = a?.output?.split(",").find((d) => b?.output?.split(",").includes(d));
        assert(day);
        output = `Can we meet on ${day}?`;
        break;
      }
      case "notes":
        output = `Release notes\n${p.context}`;
        break;
      case "check":
        output = p.context
          .split(".")
          .filter((s) => s.trim())
          .map((s) => `[ ] Verify: ${s.trim()}`)
          .join("\n");
        break;
      case "handoff":
        assert.equal(p.inputs[0]?.files?.[0]?.path, "expenses.md");
        output = `Handoff: ${p.inputs[0]?.output}`;
        break;
      default:
        throw new Error("Unexpected fixture key.");
    }
    return output;
  },
};
const dir = mkdtempSync(join(tmpdir(), "noi-general-demo-"));
const project = join(dir, "example project");
mkdirSync(project);
writeFileSync(join(project, "noi-demo-fixture.marker"), "synthetic receipts");
writeFileSync(join(project, "expenses.csv"), "item,amount\nRail,36\nLunch,24\nBus,10\n");
const db = Store.open(join(dir, "herd.db"));
const channel = new FakeChannel("owner");
const bin = fileURLToPath(
  new URL("../packages/mock-agent/test/fixtures/expense-worker.ts", import.meta.url),
);
const herd = new Herd({
  home: dir,
  userHome: dir,
  channel,
  binding: { channelId: "fake", ownerId: "owner", data: {} },
  locale: "en",
  mode: "assist",
  profiles: [
    {
      id: "fixture",
      name: "Local expense worker",
      command: [process.execPath, bin],
      env: {},
      exporter: null,
    },
  ],
  store: db,
  teamModel: () => worker,
});
try {
  await herd.start();
  console.log(
    "Offline replay: supplied plans and deterministic text responses. The expense step uses a real ACP subprocess and writes a temporary Markdown file.",
  );
  for (const spec of [meeting, release, expense]) {
    const plan = createWorkPlan(db, spec);
    await channel.say(
      `/team run ${plan.id}${spec === expense ? ` --agent fixture --dir ${project}` : ""}`,
    );
    const completed = db.workTeams.get(plan.id);
    assert(completed);
    assert.equal(workStatus(completed), "delivered", JSON.stringify(completed.steps));
    const outputs = completed.steps
      .filter((s) => !completed.steps.some((n) => n.needs.includes(s.key)))
      .map((s) => s.output);
    console.log(
      `\n${spec.goal}\n${completed.steps.map((s) => `${s.key} ← ${s.needs.join("+") || "owner"}`).join(" | ")}\n${outputs.join("\n")}`,
    );
    if (spec === meeting) assert.deepEqual(outputs, ["Can we meet on Tuesday?"]);
    if (spec === release)
      assert(
        outputs.length === 2 && outputs.every((o) => o?.includes("CSV") && o.includes("contrast")),
      );
    if (spec === expense) {
      assert(completed.steps[0]?.child);
      assert(outputs[0]?.includes("Total: 70"));
      assert(readFileSync(join(project, "expenses.md"), "utf8").includes("Total: 70"));
      console.log(readFileSync(join(project, "expenses.md"), "utf8"));
    }
  }
} finally {
  await herd.stop();
  db.close();
  rmSync(dir, { recursive: true, force: true });
}
