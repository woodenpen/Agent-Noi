import type { DatabaseSync } from "node:sqlite";
import { RunStore, runTableSql } from "./run-store.ts";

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

export const TEAM_TABLE_SQL = runTableSql("noi_research_teams");
export class ResearchTeamStore extends RunStore<ResearchTeam> {
  constructor(db: DatabaseSync) {
    super(db, "noi_research_teams");
  }
}
