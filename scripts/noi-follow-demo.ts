/** Replays a changing personal goal through the owner channel and production mailbox. */
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { FakeChannel } from "../packages/channel-fake/src/index.ts";
import { Herd } from "../packages/core/src/herd.ts";
import type { Letter } from "../packages/core/src/mailbox.ts";
import type { ModelSettings, SecretStore } from "../packages/core/src/models.ts";
import { Store } from "../packages/core/src/store.ts";
import type { TeamModel } from "../packages/core/src/team-model.ts";
import { createWorkPlan, type WorkPacket, workStatus } from "../packages/core/src/work-plan.ts";

const [endpoint, alias] = process.argv.slice(2).filter((a) => a !== "--");
const dir = mkdtempSync(join(tmpdir(), "noi-follow-demo-"));
const store = Store.open(join(dir, "herd.db"));
const channel = new FakeChannel();
const task = "Prepare for the exhibition review on Friday.";
const notice = "The exhibition review has moved from Friday to Wednesday.";
const idle = { subject: "", step: "", basis: "", evidence: "", why: "" };
let notices: Letter[] = [];
let live: TeamModel | undefined;
const decisions: string[] = [];
const model: TeamModel = {
  ref: "demo/text-fixture",
  complete: async (system, user, signal, format) => {
    if (format?.name === "noi_goal_impact") {
      const reply = live
        ? await live.complete(system, user, signal, format)
        : JSON.stringify(
            user.includes(notice)
              ? {
                  subject: "exhibition",
                  step: "schedule",
                  basis: "exhibition review on Friday",
                  evidence: notice,
                  why: "The old review date changes.",
                }
              : idle,
          );
      decisions.push(reply);
      return reply;
    }
    const p = JSON.parse(user) as WorkPacket;
    if (p.step.key === "label") return "Exhibit A: city maps";
    if (p.step.key === "schedule")
      return p.amendments?.length ? "Wednesday" : "NEEDS_INPUT: Await the final review date.";
    return p.inputs.map((i) => i.output).join(" | ");
  },
};
const herd = new Herd({
  home: dir,
  userHome: dir,
  store,
  channel,
  profiles: [],
  mode: "assist",
  locale: "en",
  binding: { channelId: "fake", ownerId: "owner", data: {} },
  teamModel: () => model,
  mailbox: { check: async () => ({ letters: notices }) },
});
try {
  if (endpoint || alias) {
    assert(endpoint && alias, "Supply both a local /v1 endpoint and its model alias.");
    const url = new URL(endpoint);
    assert(
      url.protocol === "http:" &&
        ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname) &&
        !url.username &&
        !url.password,
    );
    // Load the desktop provider only for live inference. The offline replay runs without it.
    const {
      teamModel,
    }: { teamModel: (settings: ModelSettings, keys: SecretStore) => TeamModel | undefined } =
      await import(new URL("../packages/herder/src/models.ts", import.meta.url).href);
    live = teamModel(
      {
        services: [
          {
            id: "local-demo",
            name: "Loopback",
            kind: "openai-compatible",
            baseUrl: url.href.replace(/\/$/, ""),
            models: [alias],
          },
        ],
        roles: { herder: { serviceId: "local-demo", model: alias } },
      },
      { get: () => undefined, set() {}, delete() {} },
    );
    assert(live, "Local model could not be configured.");
  }
  await herd.start();
  const box = herd.mailbox;
  assert(box);
  const source = box.add({
    kind: "rss",
    name: "Organizer updates",
    config: { url: "https://example.org/organizer" },
  });
  await box.runNow(source.id);
  const goal = createWorkPlan(store, {
    goal: "Prepare the exhibition schedule and label for the organizer",
    steps: [
      { key: "schedule", task, deliverable: "Review day", needs: [], mode: "text" },
      {
        key: "label",
        task: "Write the label for Exhibit A",
        deliverable: "Label",
        needs: [],
        mode: "text",
      },
      {
        key: "brief",
        task: "Combine the review day and the exhibit label",
        deliverable: "Organizer briefing",
        needs: ["schedule", "label"],
        mode: "text",
      },
    ],
  });
  await channel.say(`/team follow ${goal.id} Organizer updates`);
  await channel.say(`/team run ${goal.id}`);
  const latest = () =>
    channel
      .ofKind("ask")
      .filter((m) => m.view.askId.startsWith("noi-goal:") && !m.view.final)
      .at(-1)?.view;
  console.log(
    `Source and text workers use fixtures. Notice assessment: ${live?.ref ?? "deterministic fixture"}.`,
  );
  for (const [id, title] of [
    ["unrelated", "The city library has new opening hours."],
    ["unchanged", "The exhibition review will still take place on Friday as planned."],
    ["changed", notice],
  ] as const) {
    notices = [{ id, title, body: "" }];
    await box.runNow(source.id);
    console.log(`${title} -> ${latest() ? "asked" : "quiet"}`);
    if (id !== "changed") assert(!latest(), `Unexpected interruption for a ${id} notice.`);
  }
  const card = latest();
  if (!card && live) console.log("Model decisions:", decisions);
  assert(card, "The changed date did not produce a grounded question.");
  console.log(card.text);
  await channel.tap(card.askId, "apply");
  assert.equal(store.workTeams.get(goal.id)?.steps.find((s) => s.key === "label")?.attempts, 1);
  await channel.say(`/team resume ${goal.id}`);
  const result = store.workTeams.get(goal.id);
  assert(result);
  assert.equal(workStatus(result), "delivered");
  assert.equal(result.steps.at(-1)?.output, "Wednesday | Exhibit A: city maps");
  console.log(`After confirmation and resume: ${result.steps.at(-1)?.output}`);
  console.log(`Attempts: ${result.steps.map((s) => s.key + "=" + s.attempts).join(", ")}`);
} finally {
  await herd.stop();
  store.close();
  rmSync(dir, { recursive: true, force: true });
}
