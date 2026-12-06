import { randomUUID } from "node:crypto";
import { readingProse, readingUrl } from "./brief-ranking.ts";
import {
  type ResearchTeam,
  type TeamSource,
  type TeamStep,
  teamFinished,
} from "./research-team-store.ts";
import {
  executeTeamStep,
  type TeamModel,
  type TeamResult,
  teamInput,
} from "./research-team-workers.ts";
import type { Store } from "./store.ts";

export const TEAM_LEASE_MS = 90_000;
const MAX_TRIES = 2;
const REVIEW_EXHAUSTED = "Review still requests changes after one revision.";
const singleLine = (s: string) =>
  s
    .replace(/[\p{Cc}\p{Cf}]+/gu, " ")
    .replace(/\s+/gu, " ")
    .trim();

export function planResearchTeam(
  store: Store,
  ids: number[],
  question: string,
  width: 1 | 2,
  model?: TeamModel,
): ResearchTeam {
  const q = singleLine(store.redactBrief(question));
  if (!q || q.length > 360) throw new Error("Supply a question of 1–360 characters.");
  if (
    ids.length < 2 ||
    ids.length > 4 ||
    new Set(ids).size !== ids.length ||
    !ids.every((id) => Number.isSafeInteger(id) && id > 0)
  )
    throw new Error("Select 2–4 distinct reading letter IDs, separated by commas.");
  const letters = store.mailbox.readingLetters();
  const sources: TeamSource[] = ids.map((id) => {
    const letter = letters.find((l) => l.id === id);
    const link = readingUrl(letter?.link);
    if (!letter || !link || store.redactBrief(link) !== link || link.length > 1600)
      throw new Error(`No usable reading source for #${id}.`);
    return {
      id,
      link,
      title: singleLine(store.redactBrief(letter.title)).slice(0, 220),
      body: singleLine(readingProse(store.redactBrief(letter.body))).slice(0, 1600),
    };
  });
  if (new Set(sources.map((s) => s.link)).size !== sources.length)
    throw new Error("Two letters cite the same original. Select different sources.");
  const readers: TeamStep[] = sources.map((s) => ({
    key: `read-${s.id}`,
    source: s.id,
    role: "read",
    needs: [],
    state: "pending",
    attempts: 0,
  }));
  const steps: TeamStep[] = [
    ...readers,
    {
      key: "write",
      role: "write",
      needs: readers.map((r) => r.key),
      state: "pending",
      attempts: 0,
    },
    { key: "review", role: "review", needs: ["write"], state: "pending", attempts: 0 },
  ];
  const run: ResearchTeam = {
    id: randomUUID(),
    createdAt: new Date().toISOString(),
    question: q,
    width,
    mode: model ? "model" : "local",
    ...(model ? { modelRef: store.redactBrief(model.ref) } : {}),
    sources,
    steps,
    cards: [],
    draft: [],
    revision: 0,
    events: [],
  };
  return run;
}

export function createResearchTeam(
  store: Store,
  ids: number[],
  question: string,
  width: 1 | 2,
  model?: TeamModel,
): ResearchTeam {
  const run = planResearchTeam(store, ids, question, width, model);
  store.researchTeams.create(run);
  return run;
}

function record(t: ResearchTeam, step: string, change: string) {
  t.events.push({ step, change, at: Date.now() });
  if (t.events.length > 80) t.events.shift();
}

function accept(t: ResearchTeam, step: TeamStep, result: TeamResult) {
  step.state = "done";
  delete step.error;
  record(t, step.key, "done");
  if (result.role === "read") {
    t.cards = [...t.cards.filter((c) => c.source !== result.card.source), result.card];
  } else if (result.role === "write") {
    t.draft = result.draft;
  } else {
    t.review = result.review;
    if (result.review.accepted) return;
    if (t.revision === 1) {
      step.state = "failed";
      step.error = REVIEW_EXHAUSTED;
      record(t, step.key, "rejected");
      return;
    }
    t.revision = 1;
    for (const s of t.steps) if (s.role !== "read") s.state = "pending";
    record(t, "write", "revision requested");
  }
}

async function boundedWork(
  t: ResearchTeam,
  n: TeamStep,
  model: TeamModel | undefined,
  clean: (s: string) => string,
  ownerSignal: AbortSignal,
  timeoutMs: number,
) {
  const signal = AbortSignal.any([ownerSignal, AbortSignal.timeout(timeoutMs)]);
  signal.throwIfAborted();
  let rejectAbort!: () => void;
  const deadline = new Promise<never>((_, reject) => {
    rejectAbort = () => reject(new Error("Worker interrupted or timed out."));
  });
  signal.addEventListener("abort", rejectAbort, { once: true });
  try {
    const input = teamInput(t, n);
    const packet = n.error ? { ...input, validationError: n.error } : input;
    return await Promise.race([executeTeamStep(packet, model, signal, clean), deadline]);
  } finally {
    signal.removeEventListener("abort", rejectAbort);
  }
}

type Settlement = { step: TeamStep; result: TeamResult } | { step: TeamStep; error: string };

/** List scheduling over a bounded DAG. Only the coordinator commits worker output. */
export async function runResearchTeam(
  store: Store,
  id: string,
  options: { model?: TeamModel; signal?: AbortSignal; timeoutMs?: number } = {},
): Promise<ResearchTeam> {
  const db = store.researchTeams;
  const token = randomUUID();
  if (!db.claim(id, token, Date.now(), TEAM_LEASE_MS))
    throw new Error("Unknown team or another coordinator holds its lease.");
  const stop = new AbortController();
  const signal = options.signal ? AbortSignal.any([stop.signal, options.signal]) : stop.signal;
  const active = new Map<string, Promise<Settlement>>();
  try {
    const t = db.get(id);
    if (!t) throw new Error("Source comparison missing.");
    if (teamFinished(t) || t.steps.some((s) => s.error === REVIEW_EXHAUSTED)) return t;
    if (
      t.mode === "model" &&
      (!options.model || store.redactBrief(options.model.ref) !== t.modelRef)
    )
      throw new Error("Restore the originally configured Herder model to resume this run.");
    const model = t.mode === "model" ? options.model : undefined;
    const persist = () => db.save(t, token, Date.now(), TEAM_LEASE_MS);
    for (const step of t.steps)
      if (step.state === "running" || step.state === "failed") {
        step.state = "pending";
        delete step.error;
      }
    const tries = new Map<string, number>();
    while (!signal.aborted) {
      const done = new Set(t.steps.filter((s) => s.state === "done").map((s) => s.key));
      for (const step of t.steps) {
        if (active.size >= t.width) break;
        if (step.state !== "pending" || !step.needs.every((k) => done.has(k))) continue;
        step.state = "running";
        step.attempts++;
        tries.set(step.key, (tries.get(step.key) ?? 0) + 1);
        record(t, step.key, "start");
        persist();
        const pending = boundedWork(
          t,
          step,
          model,
          (s) => store.redactBrief(s),
          signal,
          Math.min(options.timeoutMs ?? 35_000, 45_000),
        ).then(
          (result): Settlement => ({ step, result }),
          (e: unknown): Settlement => ({
            step,
            error: e instanceof Error ? e.message : "Worker failed.",
          }),
        );
        active.set(step.key, pending);
      }
      if (!active.size) break;
      const settled = await Promise.race(active.values());
      const step = settled.step;
      active.delete(step.key);
      if ("result" in settled) {
        accept(t, step, settled.result);
        if (step.role === "review" && step.state === "pending") {
          tries.delete("write");
          tries.delete("review");
        }
      } else {
        step.error = singleLine(store.redactBrief(settled.error)).slice(0, 180);
        step.state =
          !signal.aborted && (tries.get(step.key) ?? 0) < MAX_TRIES ? "pending" : "failed";
        record(t, step.key, step.state === "pending" ? "retry" : "failed");
      }
      persist();
    }
    if (signal.aborted) {
      for (const step of t.steps)
        if (step.state === "running") {
          step.state = "pending";
          record(t, step.key, "interrupted");
        }
      persist();
    }
    return t;
  } finally {
    stop.abort();
    await Promise.allSettled(active.values());
    db.release(id, token);
  }
}
