import type { DatabaseSync, SQLOutputValue } from "node:sqlite";
import type { MessageRef } from "@agentherd/protocol";
export const GOAL_WATCH_SQL = `
CREATE TABLE IF NOT EXISTS noi_goal_watches(
 team_id TEXT NOT NULL REFERENCES noi_work_teams(id) ON DELETE CASCADE,
 source_id TEXT NOT NULL REFERENCES mailbox_sources(id) ON DELETE CASCADE,
 cursor INTEGER NOT NULL, muted INTEGER NOT NULL DEFAULT 0, retry_after INTEGER NOT NULL DEFAULT 0,
 PRIMARY KEY(team_id,source_id));
CREATE TABLE IF NOT EXISTS noi_goal_offers(
 id INTEGER PRIMARY KEY AUTOINCREMENT, team_id TEXT NOT NULL, source_id TEXT NOT NULL, letter_id INTEGER NOT NULL,
 signature TEXT NOT NULL, step TEXT NOT NULL, revision INTEGER NOT NULL, evidence TEXT NOT NULL, basis TEXT NOT NULL, why TEXT NOT NULL,
 state TEXT NOT NULL DEFAULT 'open', expires INTEGER NOT NULL, ref_json TEXT, needs_close INTEGER NOT NULL DEFAULT 0,
 UNIQUE(team_id,signature));
CREATE UNIQUE INDEX IF NOT EXISTS noi_one_active_offer ON noi_goal_offers(team_id) WHERE state='open';
CREATE INDEX IF NOT EXISTS noi_new_goal_letters ON mailbox_letters(source_id,id) WHERE noi_live=1;
CREATE TRIGGER IF NOT EXISTS noi_close_removed_watch AFTER DELETE ON noi_goal_watches BEGIN
 DELETE FROM noi_goal_offers WHERE team_id=OLD.team_id AND source_id=OLD.source_id AND state!='open' AND needs_close=0;
 UPDATE noi_goal_offers SET state='stale', needs_close=1, basis='', evidence='', why=''
 WHERE team_id=OLD.team_id AND source_id=OLD.source_id;
END;
`;
export interface GoalMatch {
  step: string;
  basis: string;
  evidence: string;
  why: string;
}
export interface WatchCandidate {
  team: string;
  source: string;
  cursor: number;
  letter: number;
}
export type OfferState = "open" | "applied" | "skipped" | "muted" | "expired" | "stale";
export interface GoalOffer extends GoalMatch {
  id: number;
  team: string;
  source: string;
  letter: number;
  revision: number;
  state: OfferState;
  expires: number;
  ref?: MessageRef;
}
type Row = Record<string, SQLOutputValue>;
function decode(r: Row): GoalOffer {
  return {
    id: Number(r.id),
    team: String(r.team_id),
    source: String(r.source_id),
    letter: Number(r.letter_id),
    revision: Number(r.revision),
    step: String(r.step),
    evidence: String(r.evidence),
    basis: String(r.basis),
    why: String(r.why),
    state: r.state as OfferState,
    expires: Number(r.expires),
    ...(r.ref_json ? { ref: JSON.parse(String(r.ref_json)) as MessageRef } : {}),
  };
}
export class GoalWatchStore {
  private readonly db: DatabaseSync;
  constructor(db: DatabaseSync) {
    this.db = db;
  }
  private atomic<T>(fn: () => T): T {
    this.db.exec("BEGIN IMMEDIATE");
    try {
      const result = fn();
      this.db.exec("COMMIT");
      return result;
    } catch (e) {
      this.db.exec("ROLLBACK");
      throw e;
    }
  }
  follow(team: string, source: string) {
    this.db
      .prepare(`INSERT INTO noi_goal_watches(team_id,source_id,cursor)
     VALUES(?,?,(SELECT COALESCE(MAX(id),0) FROM mailbox_letters WHERE source_id=?))
     ON CONFLICT(team_id,source_id) DO UPDATE SET cursor=CASE WHEN muted=1 THEN excluded.cursor ELSE cursor END, muted=0, retry_after=0`)
      .run(team, source, source);
  }
  mute(team: string, source: string) {
    return this.atomic(() => {
      const changed = this.db
        .prepare("UPDATE noi_goal_watches SET muted=1 WHERE team_id=? AND source_id=?")
        .run(team, source).changes;
      this.db
        .prepare(
          "UPDATE noi_goal_offers SET state='muted',needs_close=1 WHERE team_id=? AND source_id=? AND state='open'",
        )
        .run(team, source);
      return Boolean(changed);
    });
  }
  watches(team: string) {
    return this.db
      .prepare(
        "SELECT w.source_id AS id,s.name,w.muted FROM noi_goal_watches w JOIN mailbox_sources s ON s.id=w.source_id WHERE w.team_id=? ORDER BY s.name",
      )
      .all(team)
      .map((r) => ({ id: String(r.id), name: String(r.name), muted: Boolean(r.muted) }));
  }
  next(now: number): WatchCandidate[] {
    return this.db
      .prepare(`SELECT w.team_id,w.source_id,w.cursor,l.id FROM noi_goal_watches w
      JOIN mailbox_sources s ON s.id=w.source_id AND s.paused=0 AND s.act='sort'
      JOIN noi_work_teams t ON t.id=w.team_id
      JOIN mailbox_letters l ON l.id=(SELECT MIN(b.id) FROM mailbox_letters b WHERE b.source_id=w.source_id AND b.noi_live=1 AND b.id>w.cursor)
      WHERE w.muted=0 AND w.retry_after<=? AND NOT EXISTS(SELECT 1 FROM noi_goal_offers o WHERE o.team_id=w.team_id AND o.state='open')
      AND EXISTS(SELECT 1 FROM json_each(t.data_json,'$.steps') step WHERE json_extract(step.value,'$.state')!='done')
      ORDER BY l.id,w.team_id LIMIT 6`)
      .all(now)
      .map((r) => ({
        team: String(r.team_id),
        source: String(r.source_id),
        cursor: Number(r.cursor),
        letter: Number(r.id),
      }));
  }
  retry(c: WatchCandidate, after: number) {
    this.db
      .prepare(
        "UPDATE noi_goal_watches SET retry_after=? WHERE team_id=? AND source_id=? AND cursor=?",
      )
      .run(after, c.team, c.source, c.cursor);
  }
  advance(
    c: WatchCandidate,
    revision: number,
    candidate?: { match: GoalMatch; signature: string; expires: number },
  ): GoalOffer | undefined {
    return this.atomic(() => {
      const take = this.db
        .prepare(`UPDATE noi_goal_watches SET cursor=?,retry_after=0 WHERE team_id=? AND source_id=? AND cursor=? AND muted=0
        AND EXISTS(SELECT 1 FROM mailbox_sources WHERE id=? AND paused=0 AND act='sort')
        AND EXISTS(SELECT 1 FROM noi_work_teams WHERE id=? AND coalesce(json_extract(data_json,'$.revision'),0)=?
         AND EXISTS(SELECT 1 FROM json_each(data_json,'$.steps') j WHERE json_extract(j.value,'$.state')!='done'))
        AND NOT EXISTS(SELECT 1 FROM noi_goal_offers WHERE team_id=? AND state='open')`)
        .run(c.letter, c.team, c.source, c.cursor, c.source, c.team, revision, c.team);
      if (!take.changes || !candidate) return;
      const { match: m, signature, expires } = candidate;
      const row = this.db
        .prepare(`INSERT INTO noi_goal_offers(team_id,source_id,letter_id,signature,step,revision,evidence,basis,why,expires)
        VALUES(?,?,?,?,?,?,?,?,?,?) ON CONFLICT(team_id,signature) DO NOTHING RETURNING *`)
        .get(
          c.team,
          c.source,
          c.letter,
          signature,
          m.step,
          revision,
          m.evidence,
          m.basis,
          m.why,
          expires,
        );
      if (row) return decode(row);
    });
  }
  get(id: number) {
    const r = this.db.prepare("SELECT * FROM noi_goal_offers WHERE id=?").get(id);
    return r ? decode(r) : undefined;
  }
  history(team: string) {
    return this.db
      .prepare("SELECT * FROM noi_goal_offers WHERE team_id=? ORDER BY id DESC LIMIT 15")
      .all(team)
      .map(decode);
  }
  open() {
    return this.db
      .prepare("SELECT * FROM noi_goal_offers WHERE state='open' ORDER BY id")
      .all()
      .map(decode);
  }
  closing() {
    return this.db.prepare("SELECT * FROM noi_goal_offers WHERE needs_close=1").all().map(decode);
  }
  recordRef(id: number, ref: MessageRef) {
    this.db
      .prepare(
        "UPDATE noi_goal_offers SET ref_json=?,needs_close=CASE WHEN state='open' THEN 0 ELSE 1 END WHERE id=?",
      )
      .run(JSON.stringify(ref), id);
  }
  closedCard(id: number) {
    this.atomic(() => {
      this.db.prepare("UPDATE noi_goal_offers SET needs_close=0 WHERE id=?").run(id);
      this.db
        .prepare(`DELETE FROM noi_goal_offers WHERE id=? AND NOT EXISTS
        (SELECT 1 FROM noi_goal_watches w WHERE w.team_id=noi_goal_offers.team_id AND w.source_id=noi_goal_offers.source_id)`)
        .run(id);
    });
  }
  decide(id: number, decide: (offer: GoalOffer) => Exclude<OfferState, "open">) {
    return this.atomic(() => {
      const offer = this.get(id);
      if (offer?.state !== "open") return;
      const state = decide(offer);
      this.db.prepare("UPDATE noi_goal_offers SET state=?,needs_close=1 WHERE id=?").run(state, id);
      if (state === "muted")
        this.db
          .prepare("UPDATE noi_goal_watches SET muted=1 WHERE team_id=? AND source_id=?")
          .run(offer.team, offer.source);
      return { ...offer, state };
    });
  }
}
