/** Offline ACP fixture. It can only summarize the marked demo folder and refuses to overwrite. */
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { Readable, Writable } from "node:stream";
import { agent, methods, ndJsonStream, PROTOCOL_VERSION } from "@agentclientprotocol/sdk";

const folders = new Map<string, string>();
const app = agent({ name: "Expense fixture" })
  .onRequest(methods.agent.initialize, () => ({
    protocolVersion: PROTOCOL_VERSION,
    agentCapabilities: {},
    authMethods: [],
  }))
  .onRequest(methods.agent.session.new, ({ params }) => {
    const sessionId = String(folders.size + 1);
    folders.set(sessionId, params.cwd);
    return { sessionId };
  })
  .onRequest(methods.agent.session.prompt, async ({ params, client }) => {
    const dir = folders.get(params.sessionId);
    if (!dir || readFileSync(join(dir, "noi-demo-fixture.marker"), "utf8") !== "synthetic receipts")
      throw new Error("Expected the marked demo directory.");
    const lines = readFileSync(join(dir, "expenses.csv"), "utf8").trim().split(/\r?\n/).slice(1);
    const rows = lines.map((s) => {
      const [name, value] = s.split(",");
      const amount = Number(value);
      if (!name || !Number.isInteger(amount)) throw new Error("Bad expense");
      return { name, amount };
    });
    const total = rows.reduce((sum, r) => sum + r.amount, 0);
    const report = [
      "# Expenses",
      "",
      ...rows.map((r) => `- ${r.name}: ${r.amount}`),
      `Total: ${total}`,
    ].join("\n");
    writeFileSync(join(dir, "expenses.md"), report, { flag: "wx" });
    await client.notify(methods.client.session.update, {
      sessionId: params.sessionId,
      update: {
        sessionUpdate: "agent_message_chunk",
        content: {
          type: "text",
          text: `Created expenses.md. ${rows.length} items. Total: ${total}.`,
        },
      },
    });
    return { stopReason: "end_turn" };
  });
const c = app.connect(
  ndJsonStream(
    Writable.toWeb(process.stdout) as WritableStream<Uint8Array>,
    Readable.toWeb(process.stdin) as ReadableStream<Uint8Array>,
  ),
);
await c.closed;
