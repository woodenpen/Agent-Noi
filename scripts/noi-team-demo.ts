import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { arrivals } from "./noi-corpus.ts";

const home = mkdtempSync(join(tmpdir(), "noi-team-demo-"));
const cli = fileURLToPath(new URL("../packages/cli/bin/agentherd.ts", import.meta.url));
const xml = (v: string) =>
  v.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
const run = (args: string[]) =>
  execFileSync(process.execPath, [cli, ...args], {
    env: { ...process.env, AGENTHERD_HOME: home },
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
    windowsHide: true,
  }).trim();
try {
  const studies = [11, 17, 10].map((id) => {
    const l = arrivals.find((s) => s.id === id);
    assert(l);
    return l;
  });
  const entries = studies
    .toReversed()
    .map(
      (s) =>
        `<item><guid>${s.id}</guid><title>${xml(s.title)}</title><description>${xml(s.body)}</description><link>${xml(s.link ?? "")}</link></item>`,
    );
  const file = join(home, "feed.xml");
  writeFileSync(file, `<rss><channel>${entries.join("")}</channel></rss>`);
  console.log("Offline demonstration • three authored feed descriptions with public paper links.");
  console.log(run(["brief", "import", "https://demo.example/feed", file]));
  const question = "Which preference signals guide video generation?";
  const started = run(["team", "start", "1,2,3", question]);
  console.log(started);
  const id = /\/team show ([\da-f-]{36})/.exec(started)?.[1];
  assert(id);
  const reopened = run(["team", "show", id]);
  assert(reopened.includes("Delivery") && reopened.includes("No supporting passage"));
  console.log(`\nSaved teams after reopening the CLI:\n${run(["team", "list"])}`);
  assert(run(["team", "resume", id]) === reopened, "completed nodes must not run again");
} finally {
  rmSync(home, { recursive: true, force: true });
}
