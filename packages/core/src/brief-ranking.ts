/** Personal reading briefs. The local ranker returns extracts with their supporting letter IDs. */
export interface ReadingLetter {
  id: number;
  sourceId: string;
  sourceName: string;
  title: string;
  body: string;
  link?: string;
  vote: number;
}

export interface BriefPick {
  id: number;
  source: string;
  title: string;
  excerpt: string;
  link?: string;
  matches: string[];
  sourceVotes: [number, number];
  evidence: number[];
  score: number;
}

export type BriefVariant = "recent" | "lexical" | "grouped" | "personal";
export const BRIEF_LIMIT = 3;
const stop = new Set("a an and are as at by for from in is of on or the to with".split(" "));

/** Han bigrams support unsegmented queries; NFKC also folds full-width English and numbers. */
export function briefTerms(text: string): string[] {
  const terms: string[] = [];
  for (const run of text
    .normalize("NFKC")
    .toLowerCase()
    .match(/\p{Script=Han}+|[\p{Script=Latin}\p{N}]+/gu) ?? []) {
    if (/^\p{Script=Han}/u.test(run)) {
      const chars = Array.from(run);
      if (chars.length === 1) terms.push(run);
      for (let i = 1; i < chars.length; i++) terms.push(chars.slice(i - 1, i + 1).join(""));
    } else if (!stop.has(run)) terms.push(run);
  }
  return terms;
}

/** Preserve resource-identifying query values. An issue number or a release version matters. */
export function readingUrl(raw: string | undefined): string | undefined {
  if (!raw) return undefined;
  try {
    const url = new URL(raw);
    if (!["https:", "http:"].includes(url.protocol) || url.username || url.password)
      return undefined;
    for (const key of Array.from(url.searchParams.keys())) {
      if (
        /(?:^|[-_])(?:token|password|passwd|secret|signature|credential|authorization|auth|sig|session|key)(?:$|[-_])|^(?:apiKey|accessToken|refreshToken|sessionId)$/i.test(
          key,
        )
      )
        return undefined;
      if (/^utm_|^(fbclid|gclid)$/i.test(key)) url.searchParams.delete(key);
    }
    url.searchParams.sort();
    url.hash = "";
    return url.href;
  } catch {
    return undefined;
  }
}

const identity = (l: ReadingLetter) => readingUrl(l.link) ?? `letter:${l.id}`;
const oneLine = (s: string) => s.replace(/\s+/gu, " ").trim();

/** HN RSS sometimes supplies only two links and counters. They contain no article excerpt. */
export function readingProse(body: string): string {
  const line = oneLine(body);
  if (
    /^Article URL:\s*https?:\/\/\S+\s+Comments URL:\s*https?:\/\/\S+(?:\s+Points:\s*\d+)?(?:\s+#?\s*Comments:\s*\d+)?$/i.test(
      line,
    )
  )
    return "";
  return line;
}

function excerpt(text: string, query: Set<string>): string {
  const sentences = readingProse(text).split(/(?<=[。！？])\s*|(?<=[.!?])\s+/u);
  const found = sentences.find((s) => briefTerms(s).some((t) => query.has(t)));
  const line = found ?? sentences[0] ?? "";
  return line.length > 150 ? `${line.slice(0, 149)}…` : line;
}

/**
 * BM25 with title occurrences counted twice. Feedback is bounded and cannot introduce a
 * zero-overlap result. Read items stay out, including copies with the same normalized URL.
 */
export function rankBrief(
  letters: readonly ReadingLetter[],
  focus: string,
  options: { variant?: BriefVariant; limit?: number; eligible?: ReadonlySet<number> } = {},
): BriefPick[] {
  const variant = options.variant ?? "personal";
  const query = new Set(briefTerms(focus));
  const limit = options.limit ?? BRIEF_LIMIT;
  if (!query.size || limit <= 0) return [];
  const votes = new Map<string, [number, number]>();
  const read = new Set<string>();
  for (const l of letters) {
    if (!l.vote) continue;
    read.add(identity(l));
    const pair = votes.get(l.sourceId) ?? [0, 0];
    pair[l.vote > 0 ? 0 : 1]++;
    votes.set(l.sourceId, pair);
  }
  const candidates = letters.filter(
    (l) => !read.has(identity(l)) && (!options.eligible || options.eligible.has(l.id)),
  );
  const df = new Map<string, number>();
  let totalLength = 0;
  const docs = candidates.map((l) => {
    const title = briefTerms(l.title);
    const tokens = [...title, ...title, ...briefTerms(readingProse(l.body))];
    const freq = new Map<string, number>();
    for (const term of tokens) if (query.has(term)) freq.set(term, (freq.get(term) ?? 0) + 1);
    for (const term of freq.keys()) df.set(term, (df.get(term) ?? 0) + 1);
    totalLength += tokens.length;
    return { l, freq, length: tokens.length };
  });
  const avg = totalLength / docs.length || 1;
  const scored: {
    letter: ReadingLetter;
    score: number;
    matches: string[];
    pair: [number, number];
  }[] = [];
  for (const { l, freq, length } of docs) {
    if (!freq.size && variant !== "recent") continue;
    let score = 0;
    for (const [term, tf] of freq) {
      const n = df.get(term) ?? 0;
      const idf = Math.log1p((docs.length - n + 0.5) / (n + 0.5));
      score += (idf * (tf * 2.2)) / (tf + 1.2 * (0.25 + (0.75 * length) / avg));
    }
    const pair = votes.get(l.sourceId) ?? [0, 0];
    if (variant === "personal") score *= 1 + (0.6 * (pair[0] - pair[1])) / (2 + pair[0] + pair[1]);
    scored.push({
      letter: l,
      score: variant === "recent" ? l.id : score,
      matches: [...freq.keys()],
      pair,
    });
  }
  scored.sort((a, b) => b.score - a.score || b.letter.id - a.letter.id);
  const grouped = variant === "personal" || variant === "grouped";
  const picks = new Map<string, BriefPick>();
  for (const { letter: l, score, matches, pair } of scored) {
    const key = grouped ? identity(l) : `letter:${l.id}`;
    const existing = picks.get(key);
    if (existing) {
      existing.evidence.push(l.id);
      continue;
    }
    if (picks.size >= limit) continue;
    const link = readingUrl(l.link);
    picks.set(key, {
      id: l.id,
      source: l.sourceName,
      title: l.title,
      excerpt: excerpt(l.body, query),
      ...(link ? { link } : {}),
      matches,
      sourceVotes: pair,
      evidence: [l.id],
      score,
    });
  }
  return [...picks.values()];
}
