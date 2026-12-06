import { statSync } from "node:fs";
import { isAbsolute, resolve } from "node:path";
import type { Locale } from "@agentherd/protocol";
import { researchTeamCommand } from "./research-team-command.ts";
import type { Store } from "./store.ts";
import type { TeamModel } from "./team-model.ts";
import { proposeWork, type WorkRun, workStatus } from "./work-plan.ts";
import { recordOwnerDelivery, runWork, type WorkLaunch, type WorkRuntime } from "./work-team.ts";

export interface PersonalTeamOptions {
  model?: () => TeamModel | undefined;
  profiles?: string[];
  defaultProfile?: string;
  agent?: WorkRuntime["agent"];
  started?: (id: string) => void | Promise<void>;
  signal?: AbortSignal;
}
const helpEn =
  "Use /team plan GOAL to propose a team, /team do GOAL to plan and run, /team run ID [--width N] [--agent PROFILE] [--dir ABSOLUTE FOLDER], /team list, /team show ID, /team resume ID, /team retry ID STEP or /team forget ID. /team research is the optional reading workflow.";
const helpZh =
  "用 /team plan 目标 看分工，/team do 目标 直接规划并执行，/team run 任务ID [--width 并发数] [--agent 工作代理] [--dir 项目绝对路径] 启动。/team list、show、resume、retry 任务ID 步骤、forget 可查看、续跑、重试或删除。订阅材料比较可用 /team research。";
const stateZh = {
  planned: "已规划",
  running: "进行中",
  blocked: "待处理",
  delivered: "已交付",
  pending: "待开始",
  done: "完成",
} as const;
const clip = (s: string, max: number) => (s.length > max ? `${s.slice(0, max)}…` : s);
export function describeWork(run: WorkRun, locale: Locale, key?: string): string {
  const zh = locale !== "en";
  const st = workStatus(run);
  const rows = [`${clip(run.goal, 600)}\n${zh ? stateZh[st] : st} · ${run.id}`];
  if (st === "delivered" && run.steps.every((s) => s.mode === "text"))
    rows.push(
      zh
        ? "交付类型：生成的文本。本次没有运行外部操作。"
        : "Delivery type: generated text. No external action ran.",
    );
  if (key && !run.steps.some((s) => s.key === key)) throw new Error("Unknown step.");
  const consumed = new Set(run.steps.flatMap((s) => s.needs));
  if (!key && st === "delivered") {
    for (const s of run.steps.filter((s) => !consumed.has(s.key)))
      rows.push(`\n${zh ? "交付结果" : "Result"} · ${s.key}\n${clip(s.output ?? "", 1000)}`);
  }
  if (run.context && !key && st === "planned")
    rows.push(`${zh ? "共享背景" : "Shared context"} · ${clip(run.context, 350)}`);
  for (const s of run.steps) {
    if (key && s.key !== key) continue;
    rows.push(
      `\n[${s.key}] ${key ? s.task : clip(s.task, 120)} · ${s.mode} · ${zh ? stateZh[s.state] : s.state}`,
      `${zh ? "交付" : "Deliverable"} · ${key ? s.deliverable : clip(s.deliverable, 120)}`,
    );
    if (s.needs.length) rows.push(`${zh ? "依赖" : "Needs"} · ${s.needs.join(", ")}`);
    if (s.child) rows.push(`ACP · ${s.child}`);
    for (const receipt of s.receipts ?? [])
      rows.push(`${zh ? "已核实文件" : "Verified file"} · ${receipt.path} (${receipt.bytes} B)`);
    if (s.completedByOwner)
      rows.push(zh ? "结果由主人核实并补录。" : "Result verified and supplied by the owner.");
    if (s.problem) rows.push(s.problem);
    if (s.output && (key || st !== "delivered")) rows.push(key ? s.output : clip(s.output, 160));
  }
  if (!key && run.steps.some((s) => s.output))
    rows.push(`\n/team show ${run.id} ${zh ? "步骤名" : "STEP"}`);
  if (st === "planned") rows.push(`\n/team run ${run.id}`);
  return rows.join("\n");
}
export function listWork(store: Store, locale: Locale): string {
  return (
    store.workTeams
      .recent()
      .map(
        (r) =>
          `${r.id} · ${locale === "en" ? workStatus(r) : stateZh[workStatus(r)]} · ${clip(r.goal, 140)}`,
      )
      .join("\n") || (locale === "en" ? "No saved task teams." : "还没有通用团队任务。")
  );
}
function optionsFrom(raw: string): WorkLaunch {
  const opts: WorkLaunch = {};
  let tail = raw.trim();
  while (tail) {
    const m = /^--(width|agent)\s+(\S+)(?:\s+|$)/.exec(tail);
    if (m) {
      if (m[1] === "width") opts.width = Number(m[2]);
      else opts.profile = m[2] ?? "";
      tail = tail.slice(m[0].length);
      continue;
    }
    const dir = /^--dir\s+([\s\S]+)$/
      .exec(tail)?.[1]
      ?.trim()
      .replace(/^(["'])([\s\S]+)\1$/, "$2");
    if (!dir || !isAbsolute(dir) || !statSync(dir).isDirectory())
      throw new Error("Use --dir followed by an existing absolute directory as the last option.");
    opts.dir = resolve(dir);
    break;
  }
  return opts;
}
export async function personalTeamCommand(
  store: Store,
  input: string,
  locale: Locale,
  opts: PersonalTeamOptions = {},
): Promise<{ ok: boolean; text: string }> {
  const en = locale === "en",
    raw = input.trim(),
    help = en ? helpEn : helpZh;
  const command = /^(\S+)(?:\s+([\s\S]*))?$/.exec(raw);
  const op = command?.[1] ?? "help",
    rest = command?.[2]?.trim() ?? "";
  const split = /^(\S+)(?:\s+([\s\S]*))?$/.exec(rest);
  const id = split?.[1] ?? "",
    args = split?.[2]?.trim() ?? "";
  if (
    op === "research" ||
    op === "start" ||
    (op === "plan" && /^\d+(,\d+){1,3}$/.test(id)) ||
    (["show", "resume", "forget"].includes(op) &&
      !store.workTeams.get(id) &&
      !!store.researchTeams.get(id))
  )
    return researchTeamCommand(store, op === "research" ? rest : raw, locale, opts);
  try {
    if (op === "help") return { ok: true, text: help };
    if (op === "list" && !rest) {
      const legacy = store.researchTeams.recent();
      return {
        ok: true,
        text: [
          listWork(store, locale),
          ...legacy.map((r) => `${r.id} · ${en ? "Reading" : "订阅比较"} · ${r.question}`),
        ].join("\n"),
      };
    }
    const rt: WorkRuntime = {
      ...(opts.profiles ? { profiles: opts.profiles } : {}),
      ...(opts.agent ? { agent: opts.agent } : {}),
    };
    if (op === "plan" || op === "do") {
      if (!rest) throw new Error(help);
      const fileGoal = /^--file\s+(.+?)\s+--\s+([\s\S]+)$/.exec(rest);
      const textGoal = /^--text\s+([\s\S]+)$/.exec(rest);
      if (rest.startsWith("--file ") && !fileGoal)
        throw new Error("/team plan --file relative/output.md -- GOAL");
      const model = opts.model?.();
      if (!model)
        throw new Error(
          en
            ? "Configure the Herder model to plan a goal, or import a plan in the CLI."
            : "请配置主管模型以自动拆解目标，也可通过 CLI 导入自己写的计划。",
        );
      const run = await proposeWork(
        store,
        fileGoal?.[2] ?? textGoal?.[1] ?? rest,
        model,
        opts.signal ?? new AbortController().signal,
        { agent: !!opts.agent, project: false },
        fileGoal?.[1],
        !!textGoal,
      );
      if (op === "plan") return { ok: true, text: describeWork(run, locale) };
      await opts.started?.(run.id);
      if (
        run.steps.some((s) => s.mode === "project" || (s.mode === "agent" && !opts.defaultProfile))
      )
        return { ok: true, text: `${describeWork(run, locale)}\n${help}` };
      const done = await runWork(
        store,
        run.id,
        { ...rt, model },
        {
          ...(opts.defaultProfile ? { profile: opts.defaultProfile } : {}),
          ...(opts.signal ? { signal: opts.signal } : {}),
        },
      );
      return { ok: workStatus(done) === "delivered", text: describeWork(done, locale) };
    }
    if (!["run", "resume", "retry", "resolve", "show", "forget"].includes(op) || !id)
      throw new Error(help);
    if (op === "resolve") {
      const pieces = /^(\S+)\s+([\s\S]+)$/.exec(args);
      if (!pieces?.[1] || !pieces[2]) throw new Error("/team resolve ID STEP verified result");
      return {
        ok: true,
        text: describeWork(recordOwnerDelivery(store, id, pieces[1], pieces[2]), locale),
      };
    }
    const run = store.workTeams.get(id);
    if (!run) throw new Error(en ? "No such team." : "找不到这项团队任务。");
    if (op === "show") return { ok: true, text: describeWork(run, locale, args || undefined) };
    if (op === "forget" && !args) {
      const ok = store.workTeams.forget(id, Date.now());
      return {
        ok,
        text: ok
          ? en
            ? "Team removed."
            : "已删除团队记录。"
          : en
            ? "Team is still running."
            : "团队还在运行。",
      };
    }
    if (op === "show" || op === "forget") throw new Error(help);
    const sep = op === "retry" ? /^(\S+)(?:\s+([\s\S]+))?$/.exec(args) : undefined;
    if (op === "retry" && !sep) throw new Error(help);
    const launch = optionsFrom(sep ? (sep[2] ?? "") : args);
    if (
      !run.settings &&
      !launch.profile &&
      opts.defaultProfile &&
      run.steps.some((s) => s.mode !== "text")
    )
      launch.profile = opts.defaultProfile;
    const model = run.steps.some((s) => s.mode === "text" && s.state !== "done")
      ? opts.model?.()
      : undefined;
    await opts.started?.(id);
    const result = await runWork(
      store,
      id,
      { ...rt, ...(model ? { model } : {}) },
      {
        ...launch,
        ...(sep?.[1] ? { retry: sep[1] } : {}),
        ...(opts.signal ? { signal: opts.signal } : {}),
      },
    );
    return { ok: workStatus(result) === "delivered", text: describeWork(result, locale) };
  } catch (e) {
    return {
      ok: false,
      text: store.memory.redact(e instanceof Error ? e.message : "Team failed."),
    };
  }
}
