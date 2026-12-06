import { tmpdir } from "node:os";
import { join } from "node:path";
import type { WorkDefinition } from "@agentherd/core";
import { expect, it } from "vitest";
import { herderTools, type TurnContext } from "../src/tools.ts";
import { fakeHost } from "./helpers.ts";

it("uses the owner's original goal, dispatches a selected folder, and rejects unsolicited team tools", async () => {
  const { host } = fakeHost({
    userHome: tmpdir(),
    profiles: [
      { id: "pi", name: "Pi" },
      { id: "zcode", name: "ZCode", ownModels: true },
    ],
  });
  const id = "11111111-2222-3333-4444-555555555555";
  let saved: WorkDefinition | undefined;
  const starts: unknown[][] = [];
  host.planWork = (d) => {
    saved = d;
    return id;
  };
  host.readWork = (_id, k) => k ?? id;
  host.recapWork = async (team) => `Recap of ${team}`;
  host.launchWork = (...a) => {
    starts.push(a);
  };
  const changes: string[][] = [];
  host.reviseWork = (i, k, s) => {
    changes.push([i, k, s]);
    return s;
  };
  host.followWork = (i, s, on) => {
    changes.push([i, s, String(on)]);
    return s;
  };
  const goal = "Use Pi to prepare my club event and write its agenda.";
  const turn: TurnContext = {
    kind: "owner",
    typedText: goal,
    ownerText: goal,
    images: [],
    asked: false,
    notified: false,
    pickedDirs: [tmpdir()],
  };
  const tools = new Map(herderTools(host, () => turn).map((t) => [t.name, t]));
  const call = (n: string, args: unknown) => {
    const t = tools.get(n);
    if (!t) throw new Error(n);
    return t.execute("t", args as never);
  };
  const args = {
    goal: "model words",
    steps: [
      {
        key: "agenda",
        mode: "project",
        task: "Write agenda",
        deliverable: "agenda.md",
        needs: [],
        files: ["agenda.md"],
      },
    ],
  };
  await call("team_plan", args);
  expect(await call("team_recap", { id })).toMatchObject({ content: [{ text: `Recap of ${id}` }] });
  expect(saved?.goal).toBe(goal);
  await expect(call("team_run", { id, project: join(tmpdir(), "unselected") })).rejects.toThrow(
    /project/,
  );
  await expect(call("team_run", { id, profile: "zcode" })).rejects.toThrow(/worker/);
  await call("team_run", { id, project: tmpdir(), profile: "pi" });
  expect(starts).toEqual([[id, tmpdir(), "pi"]]);
  await call("team_run", { id, assignments: [{ step: "agenda", profile: "pi" }] });
  expect(starts.at(-1)).toEqual([id, undefined, undefined, { agenda: "pi" }]);
  await expect(
    call("team_run", { id, assignments: [{ step: "agenda", profile: "zcode" }] }),
  ).rejects.toThrow(/worker/);
  turn.typedText = "Follow Club journal for this event. Move the agenda to Wednesday.";
  await call("team_follow", { id, source: "Club journal", action: "follow" });
  await call("team_revise", { id, step: "agenda", change: "Move the agenda to Wednesday." });
  expect(changes).toHaveLength(2);
  await expect(call("team_follow", { id, source: "Other feed", action: "follow" })).rejects.toThrow(
    /source/,
  );
  await expect(call("team_revise", { id, step: "agenda", change: "Invented." })).rejects.toThrow(
    /Quote/,
  );
  turn.typedText = "Prepare instructions for the spinning class.";
  await expect(call("team_run", { id, profile: "pi" })).rejects.toThrow(/worker/);
  turn.kind = "letters";
  for (const [n, a] of [
    ["team_plan", args],
    ["team_run", { id }],
    ["team_recall", { id }],
    ["team_recap", { id }],
    ["team_follow", { id, source: "Club journal", action: "follow" }],
    ["team_revise", { id, step: "agenda", change: "Invented." }],
  ] as const)
    await expect(call(n, a)).rejects.toThrow(/owner/);
  turn.kind = "owner";
  turn.resumed = true;
  await expect(call("team_run", { id })).rejects.toThrow(/fresh/);
});
