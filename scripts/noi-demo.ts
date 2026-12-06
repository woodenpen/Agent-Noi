import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { arrivals } from "./noi-corpus.ts";

const sandbox = mkdtempSync(join(tmpdir(), "noi-reading-demo-"));
const cli = fileURLToPath(new URL("../packages/cli/bin/agentherd.ts", import.meta.url));
const execute = promisify(execFile);
const escapeXml = (s: string) =>
  s
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
async function run(args: string[], visible = true) {
  const result = await execute(process.execPath, [cli, "brief", ...args], {
    env: { ...process.env, AGENTHERD_HOME: sandbox },
    encoding: "utf8",
    windowsHide: true,
  });
  const output = result.stdout.trimEnd();
  if (visible)
    console.log(
      "\n> brief " +
        args.map((x) => (x.startsWith(sandbox) ? "<snapshot.xml>" : x)).join(" ") +
        "\n" +
        output,
    );
  return output;
}
try {
  console.log("Subscription brief • synthetic notices and example URLs");
  for (const source of new Set(arrivals.map((letter) => letter.sourceId))) {
    const entries = arrivals
      .filter((l) => l.sourceId === source)
      .toReversed()
      .map(
        (l) =>
          "<entry><id>demo-" +
          l.id +
          "</id><title>" +
          escapeXml(l.title) +
          "</title><summary>" +
          escapeXml(l.body) +
          '</summary><link href="' +
          escapeXml(l.link ?? "") +
          '"/></entry>',
      );
    const xml = join(sandbox, `${source}.xml`);
    writeFileSync(xml, `<feed>${entries.join("")}</feed>`);
    const args = ["import", `https://${source}.example.org/feed`, xml];
    await run(args);
    assert.match(await run(args, false), /Imported 0 /);
  }
  await run(["focus", "accessible entrance"]);
  const brief = await run([]);
  const id = /\[#(\d+)\]/.exec(brief)?.[1];
  assert(id, "demo must return a citable letter");
  await run(["show", id]);
  await run(["handoff", id, "Where is the accessible entrance?"]);
  await run(["vote", id, "up"]);
  await run(["settings"]);
  assert(!(await run([])).includes(`[#${id}]`), "voted resource must leave the unread list");
  console.log("\nA fresh CLI connection reopened the same SQLite database on each step.");
} finally {
  rmSync(sandbox, { recursive: true, force: true });
}
