import { createHash } from "node:crypto";
import { readFileSync, statSync } from "node:fs";
import { readingUrl, type Store } from "@agentherd/core";
import { feedLetters, MAILBOX_FETCH_MAX } from "@agentherd/host";

/** The URL identifies the feed. Import reads only the explicit local snapshot. */
export function importReadingFile(store: Store, args: string[]): { ok: boolean; text: string } {
  const [feed, file] = args;
  const url = readingUrl(feed);
  const fail = (text: string) => ({ ok: false, text });
  if (!url || !file || args.length !== 2 || store.redactBrief(url) !== url)
    return fail("Usage: brief import <public-feed-url> <local-rss-or-atom-file>");
  try {
    const stat = statSync(file);
    if (!stat.isFile() || stat.size > MAILBOX_FETCH_MAX)
      return fail("Choose a feed file of at most 2 MB.");
    const xml = readFileSync(file, "utf8");
    if (!/<(?:rss|feed|rdf:RDF)\b/i.test(xml)) return fail("Expected an RSS or Atom document.");
    const parsed = feedLetters(xml);
    if (!parsed.length) return fail("The snapshot contains no readable entries.");
    if (parsed.length > 200) return fail("Import at most 200 entries per snapshot.");
    const letters = parsed.map((l) => {
      const link = readingUrl(l.link);
      const rawId = l.id;
      const sensitive =
        store.redactBrief(rawId) !== rawId || (/^https?:\/\//i.test(rawId) && !readingUrl(rawId));
      const id = sensitive ? `noi-guid-${createHash("sha256").update(rawId).digest("hex")}` : rawId;
      return {
        id,
        title: store.redactBrief(l.title),
        body: store.redactBrief(l.body ?? ""),
        ...(link && store.redactBrief(link) === link ? { link } : {}),
      };
    });
    const n = store.mailbox.importReadingFeed(url, letters, new Date().toISOString());
    return {
      ok: true,
      text: `Imported ${n} new letter(s) from ${url} (${parsed.length} entries).`,
    };
  } catch (error) {
    return fail(store.redactBrief(error instanceof Error ? error.message : String(error)));
  }
}
