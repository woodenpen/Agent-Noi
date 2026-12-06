import assert from "node:assert/strict";
import { afterEach, expect, it } from "vitest";
import { Store } from "../src/store.ts";
import { personalTeamCommand } from "../src/team-command.ts";
import type { TeamModel } from "../src/team-model.ts";
import { createWorkPlan, type WorkPacket } from "../src/work-plan.ts";
import { reviseWork } from "../src/work-revision.ts";

const stores: Store[] = [];
const owner = { actor: "owner", source: "owner_edit" } as const;
const originals: Record<string, string> = {
  notes: "intermediate-only",
  data: '{"day":"Friday","person":"Jo"}',
  letter: "Dear Sam, the review is on Friday. Jo will send the agenda.",
};
afterEach(() => {
  while (stores.length) stores.pop()?.close();
});

async function delivered() {
  const db = Store.open(":memory:");
  stores.push(db);
  db.memory.write(
    [
      { op: "add", kind: "profile", abstract: "身份：private-role" },
      {
        op: "add",
        kind: "profile",
        abstract: "回答方式：numbered",
        body: "private-body",
        evidence: "private-quote",
      },
    ],
    owner,
  );
  const plan = createWorkPlan(db, {
    goal: "Produce two documents.",
    context: "private-workspace-context",
    steps: [
      { key: "notes", needs: [], mode: "text", task: "Collect notes", deliverable: "Notes" },
      {
        key: "data",
        needs: ["notes"],
        mode: "text",
        task: "Give JSON",
        deliverable: "A JSON object",
      },
      {
        key: "letter",
        needs: ["notes"],
        mode: "text",
        task: "Write to Sam",
        deliverable: "One letter",
      },
    ],
  });
  const workers: string[] = [];
  const result = await personalTeamCommand(db, `run ${plan.id}`, "en", {
    model: () => ({
      ref: "fixture",
      complete: async (_sys, raw) => {
        workers.push(raw);
        const packet = JSON.parse(raw) as WorkPacket;
        return originals[packet.step.key] ?? "";
      },
    }),
  });
  expect(result.ok).toBe(true);
  expect(result.text).toContain("/team recap");
  expect(workers.join(" ")).not.toMatch(/numbered|private-(role|body|quote)/);
  const recap = (complete: TeamModel["complete"]) =>
    personalTeamCommand(db, `recap ${plan.id}`, "en", {
      model: () => ({ ref: "recap", complete }),
    });
  return { db, id: plan.id, recap };
}
const picks = [
  { step: "letter", quote: "Jo will send the agenda." },
  { step: "data", quote: '"day":"Friday"' },
];

it("recaps only terminal outputs, rereads the owner's current preference and preserves both originals", async () => {
  const { db, id, recap } = await delivered();
  const before = db.workTeams.get(id);
  const seen: string[] = [];
  const choose: TeamModel["complete"] = async (_sys, raw) => {
    seen.push(raw);
    return JSON.stringify({ layout: JSON.parse(raw).responseStyle, items: picks });
  };
  expect((await recap(choose)).text).toContain(
    '1. [letter] Jo will send the agenda.\n2. [data] "day":"Friday"',
  );
  const edit = db.memory.write(
    [{ op: "add", kind: "profile", abstract: "回答方式：paragraphs" }],
    owner,
  );
  expect((await recap(choose)).text).toContain("[letter] Jo will send the agenda.\n\n[data]");
  const newId = edit.ids[0];
  assert(newId);
  db.memory.write([{ op: "remove", id: newId }], owner);
  expect((await recap(choose)).text).toContain(`• [data] ${originals.data}`);
  expect(seen.map((s) => JSON.parse(s).responseStyle)).toEqual(["numbered", "paragraphs"]);
  expect(seen.join(" ")).not.toMatch(/intermediate-only|private-(role|body|quote|workspace)/);
  expect(db.workTeams.get(id)).toEqual(before);
});

it.each([
  "invalid-json",
  JSON.stringify({ layout: "bullets", items: [picks[0]] }),
  JSON.stringify({ layout: "numbered", items: [picks[0], picks[0]] }),
  JSON.stringify({
    layout: "bullets",
    items: [picks[0], { step: "data", quote: "fictional date" }],
  }),
  JSON.stringify({
    layout: "bullets",
    items: [picks[0], { step: "data", quote: "Jo will send the agenda." }],
  }),
])("falls back to keyed source excerpts for an invalid selection", async (raw) => {
  const { recap } = await delivered();
  const result = await recap(async () => raw);
  expect(result.ok).toBe(true);
  expect(result.text).toContain(`• [data] ${originals.data}`);
  expect(result.text).toContain(`• [letter] ${originals.letter}`);
});
it("uses the originals when a provider fails or the style is local, inferred or no longer active", async () => {
  const { db, recap } = await delivered();
  let calls = 0;
  const fail = async () => {
    calls++;
    throw new Error("Unavailable");
  };
  expect((await recap(fail)).ok).toBe(true);
  for (const [scope, source, until] of [
    ["project:another", "owner_edit", undefined],
    ["global", "noticed", undefined],
    ["global", "review", undefined],
    ["global", "owner_edit", "2000-01-01"],
  ] as const) {
    const previous = db.memory
      .list({ kinds: ["profile"] })
      .find((r) => r.abstract.startsWith("回答方式"));
    if (previous) db.memory.write([{ op: "remove", id: previous.id }], owner);
    db.memory.write(
      [
        {
          op: "add",
          kind: "profile",
          abstract: "回答方式：paragraphs",
          scope,
          ...(until ? { until } : {}),
        },
      ],
      { actor: "owner", source },
    );
    expect((await recap(fail)).text).toContain(`• [data] ${originals.data}`);
  }
  expect(calls).toBe(1);
});
it("drops an outdated selection when the owner changes their preference or revises the team", async () => {
  const { db, id, recap } = await delivered();
  const choose = JSON.stringify({ layout: "numbered", items: picks });
  const changed = await recap(async () => {
    db.memory.write([{ op: "add", kind: "profile", abstract: "回答方式：bullets" }], owner);
    return choose;
  });
  expect(changed.text).toContain(`• [data] ${originals.data}`);
  const revised = await recap(async () => {
    reviseWork(db, id, "data", { text: "The review moved." });
    return choose;
  });
  expect(revised.ok).toBe(false);
  expect(revised.text).not.toContain("Friday");
});
