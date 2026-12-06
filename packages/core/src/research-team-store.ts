import type { DatabaseSync } from "node:sqlite";

export interface TeamSource {
  id: number;
  title: string;
  link: string;
  body: string;
}
export interface EvidenceCard {
  source: number;
  quote: string;
  finding: string;
}
export interface CitedPoint {
  text: string;
  sources: number[];
}
export interface TeamReview {
  accepted: boolean;
  comment: string;
}
export interface TeamStep {
  key: string;
  needs: string[];
  role: "read" | "write" | "review";
  source?: number;
  state: "pending" | "running" | "done" | "failed";
  attempts: number;
  error?: string;
}
export interface ResearchTeam {
  id: string;
  question: string;
  createdAt: string;
  mode: "local" | "model";
  modelRef?: string;
  width: 1 | 2;
  sources: TeamSource[];
  steps: TeamStep[];
  cards: EvidenceCard[];
  draft: CitedPoint[];
  review?: TeamReview;
  revision: number;
  events: { step: string; change: string; at: number }[];
}
export function teamFinished(t: ResearchTeam): boolean {
  return t.steps.every((n) => n.state === "done") && t.review?.accepted === true;
}
export function teamStatus(
  t: ResearchTeam,
): "delivered" | "partial" | "insufficient evidence" | "blocked" | "in progress" {
  if (teamFinished(t)) {
    const supported = t.cards.filter((c) => c.quote).length;
    if (supported === t.sources.length) return "delivered";
    return supported ? "partial" : "insufficient evidence";
  }
  return t.steps.some((n) => n.state === "failed") ? "blocked" : "in progress";
}

export const TEAM_TABLE_SQL = `CREATE TABLE IF NOT EXISTS noi_research_teams(
  id TEXT PRIMARY KEY, created_at TEXT NOT NULL, data_json TEXT NOT NULL,
  lease TEXT, lease_until INTEGER NOT NULL DEFAULT 0
);`;

/** One snapshot per owner-created research question. A new lease fences out the old runner. */
export class ResearchTeamStore {
  private readonly db: DatabaseSync;
  constructor(db: DatabaseSync) {
    this.db = db;
  }

  create(t: ResearchTeam): void {
    this.db
      .prepare("INSERT INTO noi_research_teams(id,created_at,data_json) VALUES (?,?,?)")
      .run(t.id, t.createdAt, JSON.stringify(t));
  }
  get(id: string): ResearchTeam | undefined {
    const row = this.db.prepare("SELECT data_json FROM noi_research_teams WHERE id=?").get(id);
    return row ? (JSON.parse(String(row.data_json)) as ResearchTeam) : undefined;
  }
  recent(): ResearchTeam[] {
    return this.db
      .prepare(
        "SELECT data_json FROM noi_research_teams ORDER BY created_at DESC, rowid DESC LIMIT 20",
      )
      .all()
      .map((r) => JSON.parse(String(r.data_json)) as ResearchTeam);
  }
  claim(id: string, token: string, now: number, ttl: number): boolean {
    return (
      this.db
        .prepare(
          "UPDATE noi_research_teams SET lease=?,lease_until=? WHERE id=? AND (lease IS NULL OR lease_until<=?)",
        )
        .run(token, now + ttl, id, now).changes === 1
    );
  }
  save(t: ResearchTeam, token: string, now: number, ttl: number): void {
    const result = this.db
      .prepare(
        "UPDATE noi_research_teams SET data_json=?,lease_until=? WHERE id=? AND lease=? AND lease_until>?",
      )
      .run(JSON.stringify(t), now + ttl, t.id, token, now);
    if (result.changes !== 1) throw new Error("Research team lease expired. Resume the saved run.");
  }
  release(id: string, token: string): void {
    this.db
      .prepare("UPDATE noi_research_teams SET lease=NULL,lease_until=0 WHERE id=? AND lease=?")
      .run(id, token);
  }
  forget(id: string, now: number): boolean {
    return (
      this.db
        .prepare("DELETE FROM noi_research_teams WHERE id=? AND (lease IS NULL OR lease_until<=?)")
        .run(id, now).changes === 1
    );
  }
}
