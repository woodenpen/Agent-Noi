import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import { createResearchTeam, runResearchTeam, TEAM_LEASE_MS } from "../src/research-team.ts";
import { renderResearchTeam, researchTeamCommand } from "../src/research-team-command.ts";
import { teamStatus } from "../src/research-team-store.ts";
import {
  type TeamInput,
  type TeamModel,
  validateTeamResult,
} from "../src/research-team-workers.ts";
import { Store } from "../src/store.ts";

function seed(s: Store, n = 3) {
  s.mailbox.importReadingFeed(
    "https://lab.example/feed",
    Array.from({ length: n }, (_, i) => ({
      id: `n${i}`,
      title: `Study ${i + 1}`,
      body: `Video preference evidence from study ${i + 1}. Private reader tail ${i + 1}.`,
      link: `https://lab.example/${i + 1}`,
    })).reverse(),
    "2026-12-06",
  );
}
const question = "Compare video preference evidence";
function answer(input: TeamInput): unknown {
  if (input.role === "read")
    return {
      quote: `${input.source.body.split(". ")[0]}.`,
      finding: `Study ${input.source.id} reports preference evidence.`,
    };
  if (input.role === "review")
    return { accepted: true, comment: "Supported by the selected quotes." };
  return {
    points: input.cards
      .filter((c) => c.quote)
      .map((c) => ({ text: c.finding, sources: [c.source] })),
  };
}
function model(fn: (i: TeamInput, signal: AbortSignal) => unknown): TeamModel {
  return {
    ref: "test/reader",
    complete: async (_system, user, signal) =>
      JSON.stringify(await fn(JSON.parse(user) as TeamInput, signal)),
  };
}

describe("personal research teams", () => {
  it("stream-schedules a third source as soon as a slot opens; writer and reviewer see only shared artifacts", async () => {
    const store = Store.open(":memory:");
    try {
      seed(store);
      let release = () => {};
      const gate = new Promise<void>((resolve) => {
        release = resolve;
      });
      const seen: TeamInput[] = [];
      const worker = model(async (input) => {
        seen.push(input);
        if (input.role === "read" && input.source.id === 1) await gate;
        if (input.role === "read" && input.source.id === 3) {
          expect(seen.some((i) => i.role === "write")).toBe(false);
          release();
        }
        return answer(input);
      });
      const t = createResearchTeam(store, [1, 2, 3], question, 2, worker);
      const result = await runResearchTeam(store, t.id, { model: worker });
      expect(teamStatus(result)).toBe("delivered");
      expect(seen.map((i) => i.role)).toEqual(["read", "read", "read", "write", "review"]);
      expect(
        seen.filter((i) => i.role === "read").every((i) => !("cards" in i) && !("sources" in i)),
      ).toBe(true);
      expect(JSON.stringify(seen.slice(-2))).not.toContain("Private reader tail");
      expect(result.draft.flatMap((p) => p.sources)).toEqual([1, 2, 3]);
      expect(
        result.events.findIndex((e) => e.step === "read-3" && e.change === "start"),
      ).toBeLessThan(result.events.findIndex((e) => e.step === "read-1" && e.change === "done"));
    } finally {
      store.close();
    }
  });
  it("saves a sibling, withholds the join, reopens a v20 store and resumes only incomplete work", async () => {
    const dir = mkdtempSync(join(tmpdir(), "noi-team-test-"));
    const path = join(dir, "herd.db");
    let store = Store.open(path);
    try {
      seed(store, 2);
      store.close();
      const db = new DatabaseSync(path);
      db.exec("DROP TABLE noi_research_teams; UPDATE schema_version SET version=20");
      db.close();
      store = Store.open(path);
      expect(readdirSync(dir).some((f) => f.includes(".v20-"))).toBe(true);
      const invalid = model((i) =>
        i.role === "read" && i.source.id === 2
          ? { quote: "made-up passage", finding: "false" }
          : answer(i),
      );
      const t = createResearchTeam(store, [1, 2], question, 2, invalid);
      const blocked = await runResearchTeam(store, t.id, { model: invalid });
      expect(teamStatus(blocked)).toBe("blocked");
      expect(blocked.steps.map((s) => s.attempts)).toEqual([1, 2, 0, 0]);
      expect(blocked.cards.map((c) => c.source)).toEqual([1]);
      expect(renderResearchTeam(blocked, "en")).not.toContain("\nDelivery");
      store.close();
      store = Store.open(path);
      const good = model(answer);
      const done = await runResearchTeam(store, t.id, { model: good });
      expect(done.steps.map((s) => s.attempts)).toEqual([1, 3, 1, 1]);
      expect(teamStatus(done)).toBe("delivered");
      const again = await runResearchTeam(store, t.id, { model: good });
      expect(again.events).toEqual(done.events);
    } finally {
      store.close();
      rmSync(dir, { recursive: true, force: true });
    }
  });
  it("allows one editorial revision and withholds a twice-rejected delivery across resume", async () => {
    const store = Store.open(":memory:");
    try {
      seed(store, 2);
      let reviews = 0;
      const seen: TeamInput[] = [];
      const worker = model((i) => {
        seen.push(i);
        if (i.role === "review") {
          reviews++;
          return { accepted: false, comment: "The comparison overstates agreement." };
        }
        return answer(i);
      });
      const t = createResearchTeam(store, [1, 2], question, 2, worker);
      const r = await runResearchTeam(store, t.id, { model: worker });
      expect(r.revision).toBe(1);
      expect(teamStatus(r)).toBe("blocked");
      const drafts = seen.filter((i) => i.role === "write");
      expect(drafts[1]?.correction).toContain("overstates");
      expect(drafts[1]?.previous).toEqual(r.draft);
      expect(r.steps.map((s) => s.attempts)).toEqual([1, 1, 2, 2]);
      expect((await runResearchTeam(store, t.id, { model: worker })).review?.accepted).toBe(false);
      expect(reviews).toBe(2);
    } finally {
      store.close();
    }
  });
  it("rejects unsupported and missing citations and refuses cross-source quotes", () => {
    const cards = [
      { source: 3, quote: "Observed evidence.", finding: "Observed." },
      { source: 4, quote: "", finding: "" },
    ];
    const input: TeamInput = { role: "write", question, cards };
    const clean = (s: string) => s;
    expect(() =>
      validateTeamResult(input, { points: [{ text: "unsourced", sources: [4] }] }, clean),
    ).toThrow(/citation/);
    expect(() => validateTeamResult(input, { points: [] }, clean)).toThrow(/omitted/);
    expect(() =>
      validateTeamResult(input, { points: [{ text: "see [#15]", sources: [3] }] }, clean),
    ).toThrow(/structured/);
    expect(
      validateTeamResult({ ...input, cards: cards.filter((c) => !c.quote) }, { points: [] }, clean),
    ).toMatchObject({ draft: [] });
  });
  it("requires a separately written claim per evidenced source after an editor omits one", async () => {
    const store = Store.open(":memory:");
    try {
      seed(store, 3);
      const w = model((i) => {
        if (i.role === "read" && i.source.id === 3) return { quote: "", finding: "" };
        if (i.role !== "write") return answer(i);
        if (!i.validationError) return { points: [{ text: "First finding.", sources: [1] }] };
        const clean = (s: string) => s;
        expect(() =>
          validateTeamResult(i, { bySource: { 1: "First", 3: "Wrong ID" } }, clean),
        ).toThrow(/repair/);
        expect(() => validateTeamResult(i, { bySource: { 1: "First", 2: " " } }, clean)).toThrow();
        return { bySource: { 1: "First finding.", 2: "Second finding." } };
      });
      const team = createResearchTeam(store, [1, 2, 3], question, 2, w);
      const done = await runResearchTeam(store, team.id, { model: w });
      expect(teamStatus(done)).toBe("partial");
      expect(done.draft).toEqual([
        { text: "First finding.", sources: [1] },
        { text: "Second finding.", sources: [2] },
      ]);
      expect(done.steps.find((s) => s.role === "write")?.attempts).toBe(2);
    } finally {
      store.close();
    }
  });
  it("sends a failed reader its own validation error and accepts a corrected second attempt", async () => {
    const store = Store.open(":memory:");
    try {
      seed(store, 2);
      const hints: string[] = [];
      const worker = model((i) => {
        if (i.role === "read" && i.source.id === 1) {
          if (!i.validationError) return { quote: "not in source", finding: "unverified" };
          hints.push(i.validationError);
        }
        return answer(i);
      });
      const t = createResearchTeam(store, [1, 2], question, 2, worker);
      const done = await runResearchTeam(store, t.id, { model: worker });
      expect(teamStatus(done)).toBe("delivered");
      expect(hints).toHaveLength(1);
      expect(done.steps.map((s) => s.attempts)).toEqual([2, 1, 1, 1]);
      expect(done.steps[0]?.error).toBeUndefined();
    } finally {
      store.close();
    }
  });
  it("fences duplicate coordinators and obsolete saves; an expired claim is recoverable", async () => {
    const store = Store.open(":memory:");
    try {
      seed(store, 2);
      const t = createResearchTeam(store, [1, 2], question, 1);
      const db = store.researchTeams;
      const now = Date.now();
      expect(db.claim(t.id, "old", now, TEAM_LEASE_MS)).toBe(true);
      expect(db.claim(t.id, "new", now + 1, TEAM_LEASE_MS)).toBe(false);
      expect(db.forget(t.id, now + 1)).toBe(false);
      await expect(runResearchTeam(store, t.id)).rejects.toThrow(/lease/);
      expect(db.claim(t.id, "new", now + TEAM_LEASE_MS, TEAM_LEASE_MS)).toBe(true);
      expect(() => db.save(t, "old", now + TEAM_LEASE_MS + 1, TEAM_LEASE_MS)).toThrow(/expired/);
      db.release(t.id, "old");
      expect(db.forget(t.id, now + TEAM_LEASE_MS + 1)).toBe(false);
      db.release(t.id, "new");
      expect(db.forget(t.id, now + TEAM_LEASE_MS + 2)).toBe(true);
    } finally {
      store.close();
    }
  });
  it("distinguishes full, partial and empty evidence after a reviewer accepts", async () => {
    const store = Store.open(":memory:");
    try {
      seed(store, 2);
      const w = model((i) =>
        i.role === "read" && i.source.id === 1 ? { quote: "", finding: "" } : answer(i),
      );
      const t = createResearchTeam(store, [1, 2], question, 2, w);
      const partial = await runResearchTeam(store, t.id, { model: w });
      expect(teamStatus(partial)).toBe("partial");
      expect(renderResearchTeam(partial, "en")).toContain("1/2");
      const empty = createResearchTeam(store, [1, 2], "电磁波反射系数", 1);
      const r = await runResearchTeam(store, empty.id);
      expect(teamStatus(r)).toBe("insufficient evidence");
      expect((await runResearchTeam(store, empty.id)).events).toEqual(r.events);
    } finally {
      store.close();
    }
  });
  it("bounds an unresponsive reader and never gives a model private mail or duplicate originals", async () => {
    const store = Store.open(":memory:", { secrets: { API_TOKEN: "test-secret-value" } });
    try {
      seed(store, 2);
      const source = store.mailbox.sources()[0];
      assert(source);
      store.mailbox.addSource({ ...source, id: "mail", kind: "mail" });
      store.mailbox.addLetters(
        "mail",
        [{ id: "m", title: "mail", link: "https://mail.example/test" }],
        "2026-01-01",
      );
      expect(() => createResearchTeam(store, [1, 3], question, 2)).toThrow(/usable reading source/);
      store.mailbox.importReadingFeed(
        "https://copy.example/rss",
        [{ id: "mirror", title: "copy", link: "https://lab.example/1?utm_medium=mail" }],
        "2026-01-02",
      );
      expect(() => createResearchTeam(store, [1, 4], question, 2)).toThrow(/same original/);
      const silent = model((i) =>
        i.role === "read" && i.source.id === 1 ? new Promise(() => {}) : answer(i),
      );
      const t = createResearchTeam(store, [1, 2], `${question} test-secret-value`, 1, silent);
      const r = await runResearchTeam(store, t.id, { model: silent, timeoutMs: 10 });
      expect(teamStatus(r)).toBe("blocked");
      expect(r.cards).toHaveLength(1);
      expect(JSON.stringify(r)).not.toContain("test-secret-value");
      expect((await researchTeamCommand(store, `forget ${t.id}`, "en")).ok).toBe(true);
    } finally {
      store.close();
    }
  });
});
