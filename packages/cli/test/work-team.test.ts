import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { Herd, Store, type WorkDefinition } from "@agentherd/core";
import { type HostApi, serveApi, socketPath } from "@agentherd/host";
import { expect, it, vi } from "vitest";
import { FakeChannel } from "../../channel-fake/src/index.ts";
import { main } from "../src/main.ts";

it("imports a general plan, forwards project work to the local host and verifies its actual file", async () => {
  const dir = mkdtempSync(join(tmpdir(), "noi-cli-team-"));
  const project = join(dir, "owner project");
  mkdirSync(project);
  writeFileSync(join(project, "noi-demo-fixture.marker"), "synthetic receipts");
  writeFileSync(join(project, "expenses.csv"), "item,amount\nRail,5\nTea,3\n");
  vi.stubEnv("AGENTHERD_HOME", dir);
  const store = Store.open(join(dir, "herd.db")),
    channel = new FakeChannel("owner");
  const bin = fileURLToPath(
    new URL("../../mock-agent/test/fixtures/expense-worker.ts", import.meta.url),
  );
  const herd = new Herd({
    home: dir,
    userHome: dir,
    locale: "en",
    channel,
    binding: { channelId: "fake", ownerId: "owner", data: {} },
    mode: "assist",
    profiles: [
      {
        id: "fixture",
        name: "File worker",
        command: [process.execPath, bin],
        env: {},
        exporter: null,
      },
    ],
    store,
  });
  const plan: WorkDefinition = {
    goal: "Balance the receipts",
    steps: [
      {
        key: "sum",
        mode: "project",
        needs: [],
        task: "Read amounts and save a summary",
        deliverable: "Report",
        files: ["expenses.md"],
      },
    ],
  };
  const file = join(dir, "plan.json");
  writeFileSync(file, JSON.stringify(plan));
  const commands: string[] = [];
  await herd.start();
  const api = await serveApi(
    {
      onEvent: () => () => {},
      petSay: async (s: string) => {
        commands.push(s);
        await channel.say(s);
        return { connected: true };
      },
    } as unknown as HostApi & { onEvent: () => () => void },
    socketPath(dir),
  );
  try {
    const out: string[] = [];
    const output = (s: string) => out.push(s);
    expect(await main(["team", "import", file], output)).toBe(0);
    const id = store.workTeams.recent()[0]?.id as string;
    await channel.say(`/team run ${id} --agent fixture --dir ${project}`, "visitor");
    expect(store.workTeams.get(id)?.steps[0]?.attempts).toBe(0);
    expect(
      await main(["team", "run", id, "--assign", "sum=fixture", "--dir", project], output),
    ).toBe(0);
    expect(store.workTeams.get(id)?.settings?.assignments).toEqual({ sum: "fixture" });
    const result = store.workTeams.get(id)?.steps[0];
    expect(result?.child).toBeTruthy();
    expect(result?.receipts?.[0]?.path).toBe("expenses.md");
    expect(readFileSync(join(project, "expenses.md"), "utf8")).toContain("Total: 8");
    expect(await main(["team", "resume", id], output)).toBe(0);
    expect(commands).toHaveLength(1);
    expect(store.workTeams.get(id)?.steps[0]?.attempts).toBe(1);
    expect(await main(["team", "show", id, "sum"], output)).toBe(0);
    expect(out.at(-1)).toContain("expenses.md");
    expect(await main(["team", "recap", id], output)).toBe(0);
    const recap = out.at(-1);
    expect(recap).toContain("[sum]");
    await channel.say(`/team recap ${id}`, "visitor");
    expect(channel.ofKind("text").some((message) => message.view.text === recap)).toBe(false);
    await channel.say(`/team recap ${id}`);
    expect(channel.ofKind("text").at(-1)?.view.text).toBe(recap);
    expect(store.workTeams.get(id)?.steps[0]).toEqual(result);
  } finally {
    await api.close();
    await herd.stop();
    store.close();
    vi.unstubAllEnvs();
    rmSync(dir, { recursive: true, force: true });
  }
});
