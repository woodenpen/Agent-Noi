import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { briefCommand, Store } from "@agentherd/core";
import { expect, it } from "vitest";
import { importReadingFile } from "../src/brief-import.ts";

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
      name: "Science",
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
      "<rss><channel><item><guid>https://example.org/p?token=hide</guid><title>Video model</title><description>Evidence dummy-sensitive-value</description><link>https://example.org/p?token=hide</link></item><item><guid>live</guid><title>A duplicate</title></item></channel></rss>",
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
