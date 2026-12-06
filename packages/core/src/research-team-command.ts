import type { Locale } from "@agentherd/protocol";
import { createResearchTeam, planResearchTeam, runResearchTeam } from "./research-team.ts";
import { type ResearchTeam, teamFinished, teamStatus } from "./research-team-store.ts";
import type { TeamModel } from "./research-team-workers.ts";
import type { Store } from "./store.ts";

const usage =
  "/team compare plan <ids> <question> | /team compare start [--model] [--serial] <id,id[,id,id]> <question> | /team list | /team show/resume/forget <run-id>";
export function previewTeamPlan(
  store: Store,
  ids: number[],
  question: string,
  locale: Locale,
): string {
  const plan = planResearchTeam(store, ids, question, 2);
  const zh = locale !== "en";
  const notes = plan.sources.map((s) => `[#${s.id}] ${s.title} · ${s.link}`);
  const args = `${ids.join(",")} ${plan.question}`;
  return [
    plan.question,
    ...notes,
    zh
      ? "每篇材料由一个阅读者提取证据，编辑汇总，审阅者验收。"
      : "One reader per source, then an editor and a reviewer.",
    `${zh ? "本地摘录" : "Local extracts"} · /team compare start ${args}`,
    `${zh ? "使用已配置模型" : "Use configured model"} · /team compare start --model ${args}`,
  ].join("\n");
}
const stateNames = {
  delivered: "已交付",
  partial: "部分有据",
  "insufficient evidence": "证据不足",
  blocked: "待处理",
  "in progress": "进行中",
} as const;
export function renderResearchTeam(t: ResearchTeam, locale: Locale): string {
  const zh = locale !== "en";
  const status = teamStatus(t);
  const lines = [
    `${zh ? "来源对照" : "Source comparison"} ${t.id} · ${zh ? stateNames[status] : status}`,
    t.question,
    `${t.modelRef ?? (zh ? "本地摘录" : "local extracts")} · ${zh ? "并发上限" : "concurrency"} ${t.width} · ${zh ? "返工" : "revisions"} ${t.revision}`,
    t.steps.map((s) => `${s.key} ${s.state} (${s.attempts})`).join(" | "),
  ];
  if (teamFinished(t)) {
    lines.push(
      `${zh ? "有引文的材料" : "Sources with evidence"} · ${t.cards.filter((c) => c.quote).length}/${t.sources.length}`,
    );
    lines.push("", zh ? "交付结果" : "Delivery");
    for (const point of t.draft)
      lines.push(`- ${point.text} ${point.sources.map((id) => `[#${id}]`).join(" ")}`);
    if (!t.draft.length)
      lines.push(
        zh
          ? "现有材料不足以回答这个问题。"
          : "The selected excerpts do not contain enough evidence.",
      );
  }
  for (const s of t.sources) {
    const card = t.cards.find((c) => c.source === s.id);
    if (!card) continue;
    lines.push(
      "",
      `[#${s.id}] ${s.title}`,
      card.quote
        ? `“${card.quote}”`
        : zh
          ? "这份材料缺少可用证据。"
          : "No supporting passage in this excerpt.",
      s.link,
    );
  }
  if (t.review) lines.push("", `${zh ? "审阅意见" : "Review"} · ${t.review.comment}`);
  for (const step of t.steps.filter((s) => s.error)) lines.push(`${step.key} · ${step.error}`);
  return lines.join("\n");
}

export interface TeamCommandOptions {
  model?: () => TeamModel | undefined;
  started?: (id: string) => void | Promise<void>;
  signal?: AbortSignal;
}
export function recallResearchTeam(store: Store, locale: Locale, id?: string): string {
  const zh = locale !== "en";
  if (id) {
    const saved = store.researchTeams.get(id);
    return saved
      ? renderResearchTeam(saved, locale)
      : zh
        ? "找不到该来源对照任务。"
        : "Unknown source comparison.";
  }
  const rows = store.researchTeams
    .recent()
    .map((t) => `${t.id} · ${zh ? stateNames[teamStatus(t)] : teamStatus(t)} · ${t.question}`);
  return rows.join("\n") || (zh ? "还没有保存的来源对照任务。" : "No saved source comparisons.");
}
export async function researchTeamCommand(
  store: Store,
  input: string,
  locale: Locale,
  options: TeamCommandOptions = {},
): Promise<{ ok: boolean; text: string }> {
  const [cmd, ...args] = input.trim().split(/\s+/);
  const zh = locale !== "en";
  const db = store.researchTeams;
  try {
    if (!cmd || cmd === "help") return { ok: true, text: usage };
    if (cmd === "list" && !args.length) {
      return { ok: true, text: recallResearchTeam(store, locale) };
    }
    if (cmd === "plan") {
      const ids = args.shift() ?? "";
      if (!/^\d+(,\d+){1,3}$/.test(ids)) return { ok: false, text: usage };
      return {
        ok: true,
        text: previewTeamPlan(store, ids.split(",").map(Number), args.join(" "), locale),
      };
    }
    if (cmd === "start") {
      let useModel = false;
      let width: 1 | 2 = 2;
      while (args[0]?.startsWith("--")) {
        const flag = args.shift();
        if (flag === "--model") useModel = true;
        else if (flag === "--serial") width = 1;
        else return { ok: false, text: usage };
      }
      const rawIds = args.shift() ?? "";
      if (!/^\d+(,\d+){1,3}$/.test(rawIds)) return { ok: false, text: usage };
      const model = useModel ? options.model?.() : undefined;
      if (useModel && !model)
        return {
          ok: false,
          text: zh ? "请先配置主管模型。" : "Configure a Herder model before using --model.",
        };
      const t = createResearchTeam(
        store,
        rawIds.split(",").map(Number),
        args.join(" "),
        width,
        model,
      );
      await options.started?.(t.id);
      const finished = await runResearchTeam(store, t.id, {
        ...(model ? { model } : {}),
        ...(options.signal ? { signal: options.signal } : {}),
      });
      return {
        ok: teamFinished(finished),
        text: renderResearchTeam(finished, locale),
      };
    }
    const [id] = args;
    if (!id || args.length !== 1 || !["show", "resume", "forget"].includes(cmd))
      return { ok: false, text: usage };
    const t = db.get(id);
    if (!t)
      return { ok: false, text: zh ? "找不到该来源对照任务。" : "Unknown source comparison." };
    if (cmd === "show") return { ok: true, text: renderResearchTeam(t, locale) };
    if (cmd === "forget") {
      const ok = db.forget(id, Date.now());
      return {
        ok,
        text: ok
          ? zh
            ? "已删除来源对照任务及其证据卡。"
            : "Source comparison and its evidence cards removed."
          : zh
            ? "团队正在工作，请稍后再删除。"
            : "A coordinator is still working.",
      };
    }
    const model = t.mode === "model" ? options.model?.() : undefined;
    const finished = await runResearchTeam(store, id, {
      ...(model ? { model } : {}),
      ...(options.signal ? { signal: options.signal } : {}),
    });
    return { ok: teamFinished(finished), text: renderResearchTeam(finished, locale) };
  } catch (e) {
    return {
      ok: false,
      text: store.redactBrief(e instanceof Error ? e.message : "Source comparison failed."),
    };
  }
}
