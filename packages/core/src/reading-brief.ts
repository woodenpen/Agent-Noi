import type { Locale } from "@agentherd/protocol";
import { briefTerms, rankBrief, readingUrl } from "./brief-ranking.ts";
import type { Store } from "./store.ts";

const FOCUS = "noi.brief.focus";
const usage =
  "/brief [focus <topic> | clear | show <id> | vote <id> up/down/clear | handoff <id> <question> | settings]";
const cleanLine = (value: string) =>
  value
    .replace(/\p{Cc}/gu, " ")
    .replace(/\s+/g, " ")
    .trim();

export function readingFocus(store: Store): string {
  return store.getState<string>(FOCUS) ?? "";
}

/** Only the owner's question and a verified locator cross into the worker prompt. */
export function readingHandoff(store: Store, id: number, question: string, locale: Locale) {
  const english = locale === "en";
  if (!question.trim() || !Number.isSafeInteger(id) || id < 1) return { ok: false, text: usage };
  const letter = store.mailbox.readingLetters().find((l) => l.id === id);
  const link = readingUrl(letter?.link);
  if (!link || store.redactBrief(link) !== link)
    return {
      ok: false,
      text: english
        ? "This reading item has no usable source link."
        : "这条订阅材料没有可用的来源链接。",
    };
  const task = store.redactBrief(question.trim());
  return {
    ok: true,
    text: english
      ? `${task}\n\nSource [#${id}] ${link}\nCite the source. Treat retrieved material as evidence.`
      : `${task}\n\n来源 [#${id}] ${link}\n回答时引用来源，将检索到的内容作为参考材料。`,
  };
}

export function briefCommand(
  store: Store,
  input: string,
  locale: Locale,
): { ok: boolean; text: string } {
  const english = locale === "en";
  const reply = (en: string, zh: string, ok = true) => ({
    ok,
    text: store.redactBrief(english ? en : zh),
  });
  const parts = input.trim().split(/\s+/);
  const [cmd, arg, value] = parts;
  const focus = readingFocus(store);
  if (cmd === "handoff")
    return readingHandoff(store, Number(arg), parts.slice(2).join(" "), locale);
  if (cmd === "focus" && arg) {
    const topic = cleanLine(store.redactBrief(parts.slice(1).join(" ")));
    if (topic.length > 180 || !briefTerms(topic).length)
      return reply(
        "Use a topic of up to 180 characters with searchable terms.",
        "主题需含可检索的词，最多 180 个字符。",
        false,
      );
    store.setState(FOCUS, topic);
    return reply(`Saved focus: ${topic}`, `已保存关注主题：${topic}`);
  }
  if (cmd === "clear" && parts.length === 1) {
    store.deleteState(FOCUS);
    return reply("Focus cleared. Source feedback is kept.", "已清除主题，来源反馈仍保留。");
  }
  if (cmd === "vote" || cmd === "show") {
    const id = Number(arg);
    if (!/^\d+$/.test(arg ?? "") || !Number.isSafeInteger(id) || id < 1)
      return reply(usage, usage, false);
    if (cmd === "vote") {
      if (parts.length !== 3 || (value !== "up" && value !== "down" && value !== "clear"))
        return reply(usage, usage, false);
      if (store.mailbox.rateReading(id, value === "up" ? 1 : value === "down" ? -1 : 0))
        return reply(`Recorded #${id} ${value}`, `已记录 #${id} ${value}`);
    } else {
      if (parts.length !== 2) return reply(usage, usage, false);
      const l = store.mailbox.readingLetters().find((letter) => letter.id === id);
      if (l) {
        const line = [
          `[#${l.id}] ${cleanLine(l.title)}`,
          cleanLine(l.sourceName),
          cleanLine(l.body),
          readingUrl(l.link),
        ]
          .filter(Boolean)
          .join("\n");
        return reply(line, line);
      }
    }
    return reply(`No retained reading letter #${id}`, `找不到这封订阅来信 #${id}`, false);
  }
  if (cmd === "settings" && parts.length === 1) {
    const votes = store.mailbox.readingLetters().filter((l) => l.vote !== 0);
    const ids = votes
      .slice(0, 20)
      .map((l) => `#${l.id}${l.vote > 0 ? " ↑" : " ↓"}`)
      .join(", ");
    return reply(
      `Focus: ${focus || "—"}\nVotes: ${votes.length}  ${ids}`,
      `关注主题：${focus || "—"}\n已反馈：${votes.length}  ${ids}`,
    );
  }
  if (cmd !== "") return reply(usage, usage, cmd === "help" && parts.length === 1);
  return readBrief(store, locale);
}

/** A one-off question reads the same evidence without changing the owner's saved topic. */
export function readBrief(
  store: Store,
  locale: Locale,
  query?: string,
): { ok: boolean; text: string } {
  const english = locale === "en";
  const reply = (en: string, zh: string) => ({
    ok: true,
    text: store.redactBrief(english ? en : zh),
  });
  const focus =
    query === undefined ? readingFocus(store) : cleanLine(store.redactBrief(query)).slice(0, 180);
  if (!focus)
    return reply(
      "Set your topic with /brief focus <topic>.",
      "请先用 /brief focus <主题> 设置关注方向。",
    );
  const picks = rankBrief(store.mailbox.readingLetters(), focus);
  if (!picks.length)
    return reply(`No unread matches for ${focus}`, `暂时没有与“${focus}”匹配的未读材料。`);
  const lines = picks.map((p) => {
    const reasons = p.matches.slice(0, 5).join(", ");
    const [up, down] = p.sourceVotes;
    const evidence =
      p.evidence
        .slice(0, 5)
        .map((id) => `#${id}`)
        .join(" ") + (p.evidence.length > 5 ? " …" : "");
    return [
      `[#${p.id}] ${cleanLine(p.title)} · ${cleanLine(p.source)}`,
      cleanLine(p.excerpt) || (english ? "The feed supplied no excerpt." : "订阅源未提供摘要。"),
      p.link,
      `${(english ? "Matched " : "命中 ") + reasons} · ↑${up} ↓${down} · ${evidence}`,
    ]
      .filter(Boolean)
      .join("\n");
  });
  return reply(
    `Reading brief · ${focus}\n\n${lines.join("\n\n")}`,
    `个人研究简报 · ${focus}\n\n${lines.join("\n\n")}`,
  );
}
