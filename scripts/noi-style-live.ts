/** Replay a real model's personal recaps over fixed deliveries without touching the owner's data. */
import assert from "node:assert/strict";
import { Store } from "../packages/core/src/store.ts";
import { personalTeamCommand } from "../packages/core/src/team-command.ts";
import { createWorkPlan } from "../packages/core/src/work-plan.ts";
import { localDemoModel } from "./noi-demo-model.ts";

const [endpoint, alias] = process.argv.slice(2).filter((a) => a !== "--");
assert(endpoint && alias, "Supply a loopback /v1 endpoint and its model alias.");
const model = await localDemoModel(endpoint, alias);
const db = Store.open(":memory:");
const owner = { actor: "owner", source: "owner_edit" } as const;
const outputs = {
  record: '{"day":"Friday","person":"Jo"}',
  letter: "Dear Sam, the Atlas review is confirmed for Friday. Jo will send the agenda.",
};

function setStyle(value: string) {
  const { ids } = db.memory.write(
    [{ op: "add", kind: "profile", abstract: `回答方式：${value}` }],
    owner,
  );
  assert(ids[0]);
  return ids[0];
}

try {
  const job = createWorkPlan(db, {
    goal: "Prepare a JSON record and a message for Sam about the Atlas review.",
    steps: Object.keys(outputs).map((key) => ({
      key,
      task: `Prepare the ${key}.`,
      deliverable: key,
      mode: "text",
      needs: [],
    })),
  });
  const run = await personalTeamCommand(db, `run ${job.id}`, "en", {
    model: () => ({
      ref: "fixture",
      complete: async (_s, raw) => outputs[JSON.parse(raw).step.key as keyof typeof outputs],
    }),
  });
  assert(run.ok, run.text);
  const original = db.workTeams.get(job.id);
  const recap = async (name: string) => {
    const result = await personalTeamCommand(db, `recap ${job.id}`, "en", { model: () => model });
    assert(result.ok, result.text);
    assert.deepEqual(db.workTeams.get(job.id), original);
    console.log(`\n${name}\n${result.text}`);
  };

  console.log("Two fixed source texts. Only excerpt selection and layout use the local model.");
  setStyle("Use a numbered list in my recaps. Put the letter first.");
  await recap("Numbered preference");
  const id = setStyle("Use bullets in my recaps. Put the record first.");
  await recap("Edited preference");
  db.memory.write([{ op: "remove", id }], owner);
  await recap("Forgotten preference (default view)");
  console.log("\nBoth original outputs and their attempt counts are unchanged.");
} finally {
  db.close();
}
