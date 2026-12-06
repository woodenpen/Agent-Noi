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
  host.launchWork = (...a) => {
    starts.push(a);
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
  expect(saved?.goal).toBe(goal);
  await expect(call("team_run", { id, project: join(tmpdir(), "unselected") })).rejects.toThrow(
    /project/,
  );
  await expect(call("team_run", { id, profile: "zcode" })).rejects.toThrow(/worker/);
  await call("team_run", { id, project: tmpdir(), profile: "pi" });
  expect(starts).toEqual([[id, tmpdir(), "pi"]]);
  turn.typedText = "Prepare instructions for the spinning class.";
  await expect(call("team_run", { id, profile: "pi" })).rejects.toThrow(/worker/);
  turn.kind = "letters";
  for (const [n, a] of [
    ["team_plan", args],
    ["team_run", { id }],
    ["team_recall", { id }],
  ] as const)
    await expect(call(n, a)).rejects.toThrow(/owner/);
  turn.kind = "owner";
  turn.resumed = true;
  await expect(call("team_run", { id })).rejects.toThrow(/fresh/);
});
