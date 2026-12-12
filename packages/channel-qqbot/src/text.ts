import type { ItemOption, View } from "@agentherd/protocol";
import { herdUiChoices, herdUiPlain } from "@agentherd/protocol/herd-ui";

export interface QQChoice {
  target: string;
  action: string;
}

/** QQ basic bots have text replies. Include the exact card version in each answer. */
export function renderQQ(view: View, code: string): { text: string; choices: QQChoice[] } {
  const lines: (string | undefined)[] = [];
  const choices: QQChoice[] = [];
  function options(target: string, items: ItemOption[]) {
    for (const item of items) {
      const index = choices.push({ target, action: item.action });
      lines.push(`${index}. ${item.label}`);
    }
  }
  switch (view.kind) {
    case "text":
      lines.push(view.taskLabel, view.title, herdUiPlain(view.text), view.chosen);
      if (view.target && view.chosen === undefined)
        options(view.target, view.options?.length ? view.options : herdUiChoices(view.text));
      break;
    case "ask":
      lines.push(view.text, view.final);
      if (!view.final) options(view.askId, view.options);
      break;
    case "item":
      lines.push(view.taskLabel, view.title, view.body, view.reason, view.final);
      if (!view.final) {
        for (const item of view.lines ?? []) {
          lines.push(item.taskLabel, item.title, item.body, item.reason, item.final);
          if (!item.final) options(item.itemId, item.options);
        }
        options(view.itemId, view.options);
      }
      break;
    case "report":
      lines.push(
        `${view.title} · ${view.result}`,
        view.subtitle,
        view.body,
        ...view.automaticDecisions,
      );
      break;
    case "relay":
      lines.push(`${view.active ? "开始接管" : "结束接管"} · ${view.taskLabel}`);
      break;
    case "board":
      lines.push(...view.rows.map((row) => `${row.task} · ${row.stage}`));
      if (lines.length === 0) lines.push("当前没有任务。");
      break;
  }
  if (choices.length) lines.push(`回复「选 ${code} 序号」，例如「选 ${code} 1」。`);
  return { text: lines.filter(Boolean).join("\n"), choices };
}

/** Bound each plain-text request and preserve surrogate pairs. */
export function* qqParts(text: string): Generator<string> {
  let offset = 0;
  while (offset < text.length) {
    let end = Math.min(offset + 1800, text.length);
    if (end < text.length && /[\uD800-\uDBFF]/.test(text.charAt(end - 1))) end--;
    yield text.slice(offset, end);
    offset = end;
  }
}
