import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { briefCommand, Store } from "@agentherd/core";
import { expect, it, vi } from "vitest";
import { importReadingFile } from "../src/brief-import.ts";
import { main } from "../src/main.ts";

it("imports only the requested local snapshot, skips retries, and leaves the live source and delivery queue alone", () => {
  const dir = mkdtempSync(join(tmpdir(), "noi-import-"));
  const store = Store.open(":memory:", { secrets: { API_TOKEN: "dummy-sensitive-value" } });
  try {
    const url = "https://example.org/feed";
    const path = join(dir, "one.xml");
    const run = () => importReadingFile(store, [url, path]);
    writeFileSync(path, "plain text");
    expect(run().ok).toBe(false);
    writeFileSync(path, "<feed></feed>");
    expect(run().ok).toBe(false);
    expect(store.mailbox.sources()).toEqual([]);
    store.mailbox.addSource({
      id: "s",
      kind: "rss",
      name: "Service updates",
      note: "live",
      config: { url },
      everyMinutes: 60,
      paused: false,
      by: "owner",
      act: "sort",
      trials: 0,
      createdAt: "2026-01-01",
      started: true,
      fails: 0,
      letters: 0,
    });
    store.mailbox.addLetters("s", [{ id: "live", title: "already waiting" }], "2026-01-02");
    writeFileSync(
      path,
      "<rss><channel><item><guid>https://example.org/p?token=hide</guid><title>Bus timetable</title><description>Evidence dummy-sensitive-value</description><link>https://example.org/p?token=hide</link></item><item><guid>live</guid><title>A duplicate</title></item></channel></rss>",
    );
    expect(run().text).toContain("Imported 1 ");
    expect(run().text).toContain("Imported 0 ");
    expect(store.mailbox.sources()).toMatchObject([{ id: "s", paused: false, started: true }]);
    expect(store.mailbox.unsent(10).map((l) => l.letterId)).toEqual(["live"]);
    const imported = store.mailbox.letters(2)[0];
    if (!imported) throw new Error("missing imported letter");
    expect(imported.fate).toBe("noted");
    expect(JSON.stringify(imported)).not.toMatch(/token=hide|dummy-sensitive-value/);
    expect(briefCommand(store, `handoff ${imported.id} Summarize.`, "en").ok).toBe(false);
    expect(importReadingFile(store, ["https://example.org/feed?token=t", path]).ok).toBe(false);
  } finally {
    store.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

it("starts a second profile with its own empty focus, sources, feedback and task history", async () => {
  const root = mkdtempSync(join(tmpdir(), "noi-profile-"));
  const first = join(root, "first");
  const second = join(root, "second");
  mkdirSync(first);
  mkdirSync(second);
  const feed = join(root, "feed.xml");
  writeFileSync(
    feed,
    "<rss><channel><item><guid>one</guid><title>Weekend transit</title><link>https://notices.example/route</link></item></channel></rss>",
  );
  const plan = join(root, "plan.json");
  writeFileSync(
    plan,
    JSON.stringify({
      goal: "Prepare a venue checklist",
      steps: [
        { key: "draft", mode: "text", needs: [], task: "Draft the list", deliverable: "Checklist" },
      ],
    }),
  );
  async function cli(...args: string[]) {
    const lines: string[] = [];
    expect(await main(args, (line) => lines.push(line))).toBe(0);
    return lines.join("\n");
  }
  try {
    vi.stubEnv("AGENTHERD_HOME", first);
    await cli("brief", "import", "https://notices.example/feed", feed);
    await cli("brief", "focus", "transit");
    await cli("brief", "vote", "1", "up");
    await cli("team", "import", plan);
    const firstSettings = await cli("brief", "settings");
    const firstTeams = await cli("team", "list");
    expect(firstSettings).toContain("transit");
    expect(firstSettings).toContain("#1");
    expect(firstTeams).toContain("Prepare a venue checklist");
    vi.stubEnv("AGENTHERD_HOME", second);
    expect(await cli("brief")).toContain("Set your topic");
    expect(await cli("brief", "settings")).toContain("Votes: 0");
    expect(await cli("team", "list")).toContain("No saved task teams");
    const fresh = Store.open(join(second, "herd.db"));
    try {
      expect(fresh.mailbox.sources()).toEqual([]);
      expect(fresh.memory.list()).toEqual([]);
    } finally {
      fresh.close();
    }
    vi.stubEnv("AGENTHERD_HOME", first);
    expect(await cli("brief", "settings")).toBe(firstSettings);
    expect(await cli("team", "list")).toBe(firstTeams);
  } finally {
    vi.unstubAllEnvs();
    rmSync(root, { recursive: true, force: true });
  }
});
