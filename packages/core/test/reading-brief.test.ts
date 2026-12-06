import { mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import { briefTerms, type ReadingLetter, rankBrief, readingUrl } from "../src/brief-ranking.ts";
import { briefCommand, readBrief } from "../src/reading-brief.ts";
import { Store } from "../src/store.ts";

const item = (id: number, source = "lab", link = `https://example.org/${id}`): ReadingLetter => ({
  id,
  sourceId: source,
  sourceName: source,
  title: "Video alignment",
  body: "Original evidence. Video reward comparisons.",
  link,
  vote: 0,
});

describe("personal research briefs", () => {
  it("normalizes mixed queries and preserves source identity when only tracking varies", () => {
    expect(briefTerms("ＡＧＥＮＴ 视频偏好")).toEqual(["agent", "视频", "频偏", "偏好"]);
    expect(readingUrl("https://EXAMPLE.org/p?z=2&utm_medium=test&a=1#top")).toBe(
      "https://example.org/p?a=1&z=2",
    );
    expect(readingUrl("https://example.org/p?id=2")).not.toBe(
      readingUrl("https://example.org/p?id=1"),
    );
    for (const url of [
      "file:///tmp/doc",
      "https://user:pw@example.org",
      "https://example.org/?access_token=private",
      "https://example.org/?X-Amz-Signature=signed",
    ])
      expect(readingUrl(url)).toBeUndefined();
  });
  it("keeps citations and matched extracts, groups duplicates and leaves unsupported queries empty", () => {
    const letters = [item(1), item(2, "blog", "https://example.org/1?utm_source=rss"), item(3)];
    const picks = rankBrief(letters, "reward");
    expect(picks.map((p) => p.id)).toEqual([3, 2]);
    expect(picks[1]).toMatchObject({
      evidence: [2, 1],
      matches: ["reward"],
      excerpt: "Video reward comparisons.",
    });
    expect(rankBrief(letters, "从未出现")).toEqual([]);
    expect(rankBrief(letters, "video", { eligible: new Set([1]) }).map((p) => p.evidence)).toEqual([
      [1],
    ]);
  });
  it("uses past source votes to break a tie and hides already-rated copies", () => {
    const old = { ...item(1), vote: 1 };
    const pool = [old, item(2), item(3, "blog"), item(4, "blog", "https://example.org/1?gclid=x")];
    expect(rankBrief(pool, "video", { variant: "grouped" }).map((x) => x.id)).toEqual([3, 2]);
    expect(rankBrief(pool, "video").map((x) => x.id)).toEqual([2, 3]);
    expect(rankBrief(pool, "video")[0]?.sourceVotes).toEqual([1, 0]);
    expect(rankBrief(pool, "agent")).toEqual([]);
  });
  it("does not display RSS link metadata as an article excerpt or split a domain in half", () => {
    const letter = {
      ...item(1),
      body: "Article URL: https://example.org/video Comments URL: https://news.example.org/42 Points: 20 # Comments: 3",
    };
    expect(rankBrief([letter], "video")[0]?.excerpt).toBe("");
    expect(rankBrief([letter], "comments")).toEqual([]);
    expect(
      rankBrief(
        [{ ...letter, body: "See example.org for video details. Another sentence." }],
        "video",
      )[0]?.excerpt,
    ).toBe("See example.org for video details.");
  });
  it("migrates v19 with backup, isolates non-subscription mail and keeps votes across restarts", () => {
    const dir = mkdtempSync(join(tmpdir(), "noi-schema-"));
    const path = join(dir, "herd.db");
    let store = Store.open(path);
    try {
      store.mailbox.importReadingFeed(
        "https://example.org/feed",
        [{ id: "a", title: "Video alignment", link: "https://example.org/p" }],
        "2026-01-01",
      );
      const s = store.mailbox.sources()[0];
      if (!s) throw new Error("missing imported source");
      store.mailbox.addSource({ ...s, id: "private-mail", kind: "mail" });
      const id = store.mailbox.addLetters(
        "private-mail",
        [{ id: "m", title: "video from inbox" }],
        "2026-01-01",
      )[0]?.id;
      if (!id) throw new Error("missing mail fixture");
      expect(briefCommand(store, `vote ${id} up`, "en").ok).toBe(false);
      expect(briefCommand(store, `show ${id}`, "en").ok).toBe(false);
      briefCommand(store, "focus video", "en");
      store.close();
      const db = new DatabaseSync(path);
      db.exec(
        "ALTER TABLE mailbox_letters DROP COLUMN noi_vote; UPDATE schema_version SET version=19",
      );
      db.close();
      store = Store.open(path);
      expect(readdirSync(dir).some((p) => p.includes(".v19-") && p.endsWith(".bak"))).toBe(true);
      expect(readBrief(store, "en").text).toContain("[#1]");
      expect(readBrief(store, "en", "birds").text).toContain("No unread matches");
      expect(briefCommand(store, "settings", "en").text).toContain("Focus: video");
      briefCommand(store, "vote 1 up", "en");
      briefCommand(store, "vote 1 up", "en");
      expect(briefCommand(store, "settings", "en").text).toContain("Votes: 1");
      store.close();
      store = Store.open(path);
      expect(readBrief(store, "en").text).toContain("No unread matches");
      briefCommand(store, "vote 1 down", "en");
      expect(briefCommand(store, "settings", "en").text).toContain("#1 ↓");
      briefCommand(store, "vote 1 clear", "en");
      expect(readBrief(store, "en").text).toContain("[#1]");
      briefCommand(store, "clear", "en");
      expect(readBrief(store, "en").text).toContain("Set your topic");
    } finally {
      store.close();
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
