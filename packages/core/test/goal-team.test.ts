import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { FakeChannel } from "@agentherd/channel-fake";
import { afterEach, expect, it } from "vitest";
import { FakeClock } from "../src/clock.ts";
import { Herd } from "../src/herd.ts";
import type { Letter } from "../src/mailbox.ts";
import { Store } from "../src/store.ts";
import type { TeamModel } from "../src/team-model.ts";
import { createWorkPlan, type WorkPacket, workPacket, workStatus } from "../src/work-plan.ts";
import { affectedSteps, reviseWork } from "../src/work-revision.ts";
import { runWork } from "../src/work-team.ts";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => {
  for (const close of cleanups.splice(0).reverse()) await close();
});
const friday = "Prepare the Orion review for Friday";
const wednesday = "The Orion review moved from Friday to Wednesday.";
const plan = {
  goal: "Prepare the Orion launch review",
  steps: [
    {
      key: "handoff",
      mode: "text",
      needs: ["dates", "copy"],
      task: "Combine the results",
      deliverable: "Invitation",
    },
    { key: "dates", mode: "text", needs: [], task: friday, deliverable: "Confirmed date" },
    {
      key: "copy",
      mode: "text",
      needs: [],
      task: "Write the product description",
      deliverable: "Copy",
    },
  ],
};
async function setup() {
  const dir = mkdtempSync(join(tmpdir(), "noi-goal-test-"));
  const channel = new FakeChannel("owner");
  const clock = new FakeClock("2026-12-06T06:00:00Z");
  const assessments: string[] = [],
    packets: WorkPacket[] = [];
  let letters: Letter[] = [{ id: "baseline", title: wednesday, body: "" }];
  let retryOnce = false;
  const model: TeamModel = {
    ref: "fixture/local",
    complete: async (_s, user, _a, f) => {
      if (f?.name === "noi_goal_impact") {
        const { notice } = JSON.parse(user) as { notice: string };
        assessments.push(notice);
        if (retryOnce) {
          retryOnce = false;
          throw new Error("temporary provider outage");
        }
        if (notice.includes("bad JSON")) return "invalid";
        if (notice.includes("星河"))
          return JSON.stringify({
            subject: "星河",
            step: "dates",
            basis: "周五为星河展览布置会场",
            evidence: "星河展览的布展时间从周五改为周三",
            why: "需要把布展安排提前两天。",
          });
        if (notice.includes("no change"))
          return JSON.stringify({ step: "", basis: "", evidence: "", why: "" });
        if (notice.includes("library"))
          return JSON.stringify({
            subject: "the",
            step: "dates",
            basis: friday,
            evidence: "the library changed",
            why: "A shared article is insufficient.",
          });
        return JSON.stringify({
          subject: "Orion",
          step: "dates",
          basis: friday,
          evidence: wednesday,
          why: "The already scheduled review date changed.",
        });
      }
      const p = JSON.parse(user) as WorkPacket;
      packets.push(p);
      if (p.step.key === "copy") return "Orion product description";
      if (p.step.key === "dates")
        return p.amendments?.length ? "Wednesday" : "NEEDS_INPUT: Confirm the review date";
      return p.inputs.map((i) => i.output).join(" | ");
    },
  };
  let store: Store, herd: Herd;
  async function open() {
    store = Store.open(join(dir, "test.db"));
    herd = new Herd({
      home: dir,
      userHome: dir,
      channel,
      clock,
      store,
      profiles: [],
      mode: "assist",
      locale: "en",
      binding: { channelId: "fake", ownerId: "owner", data: {} },
      teamModel: () => model,
      mailbox: { check: async () => ({ letters }) },
    });
    await herd.start();
  }
  await open();
  cleanups.push(async () => {
    await herd.stop();
    store.close();
    rmSync(dir, { recursive: true, force: true });
  });
  const db = () => store,
    box = () => {
      if (!herd.mailbox) throw Error("no mailbox");
      return herd.mailbox;
    };
  const team = createWorkPlan(db(), plan);
  const source = box().add({
    kind: "rss",
    name: "Orion calendar",
    config: { url: "https://example.org/orion" },
  });
  await box().runNow(source.id);
  const say = (command: string, from = "owner") => channel.say(command, from);
  const poll = async (id: string, title: string) => {
    letters = [{ id, title, body: "" }];
    await box().runNow(source.id);
  };
  const ask = () => channel.ofKind("ask").filter((m) => m.view.askId.startsWith("noi-goal:"));
  async function restart() {
    await herd.stop();
    store.close();
    await open();
  }
  return {
    team,
    source,
    say,
    poll,
    ask,
    channel,
    clock,
    db,
    box,
    assessments,
    packets,
    restart,
    failOnce: () => {
      retryOnce = true;
    },
  };
}

it("takes new evidence through owner chat, selectively reopens a branch and hands fresh results to its consumer", async () => {
  const { team, source, say, poll, ask, channel, db, assessments, packets, restart } =
    await setup();
  await say(`/team follow ${team.id} Orion calendar`, "visitor");
  expect(db().goalWatches.watches(team.id)).toHaveLength(0);
  await say(`/team follow ${team.id} Orion calendar`);
  await poll("baseline", wednesday);
  expect(assessments).toHaveLength(0);
  await say(`/team run ${team.id}`);
  expect(
    db()
      .workTeams.get(team.id)
      ?.steps.find((s) => s.key === "copy")?.state,
  ).toBe("done");
  for (const [id, text] of [
    ["one", "no change in lunch"],
    ["two", "bad JSON"],
    ["three", "invented evidence"],
    ["noise", "the library changed"],
  ] as const)
    await poll(id, text);
  expect(ask()).toHaveLength(0);
  await poll("four", wednesday);
  const card = ask()[0]?.view;
  if (!card) throw Error("missing follow-up card");
  expect(card.text).toContain(friday);
  expect(card.text).toContain(wednesday);
  expect(card.text).toContain("dates, handoff");
  await restart();
  await channel.tap(card.askId, "apply", "visitor");
  expect(db().workTeams.get(team.id)?.revision).toBeUndefined();
  await channel.tap(card.askId, "apply");
  await channel.tap(card.askId, "apply");
  expect(db().workTeams.get(team.id)?.revision).toBe(1);
  expect(packets).toHaveLength(2);
  expect(db().goalWatches.history(team.id)[0]).toMatchObject({
    state: "applied",
    source: source.id,
  });
  await say(`/team resume ${team.id}`);
  const run = db().workTeams.get(team.id);
  if (!run) throw Error("missing team");
  expect(workStatus(run)).toBe("delivered");
  expect(Object.fromEntries(run.steps.map((s) => [s.key, s.attempts]))).toEqual({
    dates: 2,
    copy: 1,
    handoff: 1,
  });
  expect(run.steps[0]?.output).toBe("Wednesday | Orion product description");
  expect(packets.at(-1)?.amendments?.[0]?.letter).toBeGreaterThan(0);
  await poll("five", wednesday + " Again.");
  expect(ask()).toHaveLength(1);
});

it("remembers skip and per-goal mute, suppresses identical notices, and refuses late and obsolete answers", async () => {
  const { team, source, say, poll, ask, channel, clock, db, restart } = await setup();
  const follow = () => say(`/team follow ${team.id} ${source.id}`);
  const latest = () => {
    const card = ask().at(-1)?.view;
    if (!card) throw Error("missing card");
    return card;
  };
  await follow();
  await poll("seed", "Old update");
  await poll("1", wednesday);
  await channel.tap(latest().askId, "skip");
  await poll("2", wednesday);
  expect(ask()).toHaveLength(1);
  await poll("3", wednesday + " New invitation.");
  await channel.tap(latest().askId, "mute");
  await restart();
  expect(db().goalWatches.watches(team.id)[0]?.muted).toBe(true);
  await poll("4", wednesday + " During quiet time.");
  await follow();
  await poll("5", wednesday + " Confirmed by the organizer.");
  expect(ask()).toHaveLength(3);
  await clock.advance(61 * 60_000);
  await channel.tap(latest().askId, "apply");
  expect(db().goalWatches.history(team.id)[0]?.state).toBe("expired");
  await poll("6", wednesday + " Updated room.");
  await say(`/team revise ${team.id} dates Move the session online`);
  await channel.tap(latest().askId, "apply");
  expect(db().goalWatches.history(team.id)[0]?.state).toBe("stale");
  expect(db().workTeams.get(team.id)?.revision).toBe(1);
  await poll("7", wednesday + " New chair.");
  await say(`/team forget ${team.id}`);
  await poll("8", "no change");
  expect(latest().final).toBeTruthy();
  expect(db().goalWatches.history(team.id)).toEqual([]);
  const oldId = latest().askId;
  const replacement = createWorkPlan(db(), plan);
  await say(`/team follow ${replacement.id} ${source.id}`);
  await poll("9", wednesday);
  expect(latest().askId).not.toBe(oldId);
  await channel.tap(oldId, "apply");
  expect(db().workTeams.get(replacement.id)?.revision).toBeUndefined();
});

it("checks Chinese subject words and quoted constraints before raising a question", async () => {
  const { source, say, poll, ask, db } = await setup();
  const ownerGoal = createWorkPlan(db(), {
    goal: "筹备星河展览",
    steps: [
      {
        key: "dates",
        mode: "text",
        needs: [],
        task: "周五为星河展览布置会场",
        deliverable: "布展排期",
      },
    ],
  });
  await say(`/team follow ${ownerGoal.id} ${source.id}`);
  await poll("first", "星河音乐节更换了灯光设备。");
  expect(ask()).toHaveLength(0);
  await poll("second", "星河展览的布展时间从周五改为周三。");
  expect(ask().at(-1)?.view.text).toContain("从周五改为周三");
});

it("upgrades v22 without turning previously imported letters into follow-ups", () => {
  const dir = mkdtempSync(join(tmpdir(), "noi-schema22-")),
    file = join(dir, "herd.db");
  let db = Store.open(file);
  try {
    const r = createWorkPlan(db, plan);
    db.mailbox.importReadingFeed(
      "https://example.org/history",
      [{ id: "past", title: "Historical item", body: wednesday }],
      "2026-12-01",
    );
    const source = db.mailbox.sources()[0];
    if (!source) throw Error("missing imported source");
    db.close();
    const old = new DatabaseSync(file);
    try {
      old.exec(
        "DROP TRIGGER noi_close_removed_watch; DROP TABLE noi_goal_offers; DROP TABLE noi_goal_watches; DROP INDEX noi_new_goal_letters; ALTER TABLE mailbox_letters DROP COLUMN noi_live; UPDATE schema_version SET version=22",
      );
    } finally {
      old.close();
    }
    db = Store.open(file);
    expect(db.workTeams.get(r.id)?.goal).toBe(plan.goal);
    const inspect = new DatabaseSync(file);
    try {
      expect(inspect.prepare("SELECT noi_live FROM mailbox_letters").get()?.noi_live).toBe(0);
    } finally {
      inspect.close();
    }
    expect(db.goalWatches.watches(r.id)).toEqual([]);
  } finally {
    db.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

it("retries a transient assessment without moving the cursor or duplicating a question", async () => {
  const { team, source, say, poll, ask, clock, failOnce } = await setup();
  await say(`/team follow ${team.id} ${source.id}`);
  await poll("seed", "Old");
  failOnce();
  await poll("1", wednesday);
  expect(ask()).toHaveLength(0);
  await clock.advance(6 * 60_000);
  await poll("1", wednesday);
  expect(ask()).toHaveLength(1);
});

it("routes two installed workers, preserves independent work, and requires inspection before external replay", async () => {
  const store = Store.open(":memory:");
  try {
    const r = createWorkPlan(store, {
      goal: "Collect two independent checks",
      steps: [
        {
          key: "both",
          mode: "agent",
          task: "combine",
          deliverable: "both",
          needs: ["first", "second"],
        },
        { key: "first", mode: "agent", task: "inspect", deliverable: "left", needs: [] },
        { key: "second", mode: "agent", task: "inspect", deliverable: "right", needs: [] },
      ],
    });
    const calls: string[] = [];
    const rt = {
      profiles: ["alpha", "bravo"],
      agent: async (
        profile: string,
        _dir: string | undefined,
        p: WorkPacket,
        _s: AbortSignal,
        child: (id: string) => void,
      ) => {
        child(`child-${p.step.key}`);
        calls.push(`${profile}/${p.step.key}`);
        return `${p.step.key} result`;
      },
    };
    const started = await runWork(store, r.id, rt, {
      profile: "alpha",
      assignments: { second: "bravo" },
    });
    expect(calls).toEqual(["alpha/first", "bravo/second", "alpha/both"]);
    expect([...affectedSteps(started, "first")]).toEqual(["first", "both"]);
    const changed = reviseWork(store, r.id, "first", { text: "Check Tuesday" });
    expect(changed.steps.find((s) => s.key === "first")).toMatchObject({
      state: "blocked",
      child: "child-first",
    });
    expect(changed.steps.find((s) => s.key === "second")).toEqual(
      started.steps.find((s) => s.key === "second"),
    );
    expect(
      (await runWork(store, r.id, rt)).steps.filter((s) => s.state === "blocked"),
    ).toHaveLength(2);
    expect(calls).toHaveLength(3);
    await expect(runWork(store, r.id, rt, { assignments: { second: "alpha" } })).rejects.toThrow(
      /original/,
    );
    expect(reviseWork(store, r.id, "first", { text: "Check Tuesday" }).revision).toBe(1);
    reviseWork(store, r.id, "first", { text: "Check Wednesday" });
    reviseWork(store, r.id, "first", { text: "Check Tuesday" });
    const newer = reviseWork(store, r.id, "both", { text: "Summarize the two checks" });
    await runWork(store, r.id, rt, { retry: "first" });
    const done = await runWork(store, r.id, rt, { retry: "both" });
    expect(workStatus(done)).toBe("delivered");
    expect(calls.slice(3)).toEqual(["alpha/first", "alpha/both"]);
    const joinStep = done.steps.find((s) => s.key === "both");
    if (!joinStep) throw Error("missing joined result");
    expect(workPacket(done, joinStep).amendments?.map((n) => n.revision)).toEqual([1, 2, 3, 4]);
    expect(newer.revision).toBe(4);
  } finally {
    store.close();
  }
});
