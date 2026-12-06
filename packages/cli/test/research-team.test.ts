import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { modelKeyAccount } from "@agentherd/core";
import { secretFile, writeConfig } from "@agentherd/host";
import { expect, it, vi } from "vitest";
import { main } from "../src/main.ts";

it("uses the configured chat-completions endpoint, fresh contexts and one editorial correction from the real CLI", async () => {
  const dir = mkdtempSync(join(tmpdir(), "noi-team-cli-"));
  const roles: string[] = [];
  const histories: number[] = [];
  let sawTools = false;
  let hadCorrection = false;
  let refuseSchema = false;
  let refused = 0;
  let portable = 0;
  const server = createServer(async (req, res) => {
    try {
      let body = "";
      for await (const b of req) body += b.toString();
      const call = JSON.parse(body);
      const last = call.messages.at(-1).content;
      const i = JSON.parse(typeof last === "string" ? last : last[0].text);
      if (refuseSchema && call.response_format) {
        refused++;
        res.writeHead(400, { "content-type": "application/json" });
        res.end(
          JSON.stringify({
            error: { message: "response_format is not supported", type: "invalid_request_error" },
          }),
        );
        return;
      }
      roles.push(i.role);
      histories.push(call.messages.length);
      sawTools ||= Boolean(call.tools?.length);
      assert.equal(req.url, "/v1/chat/completions");
      assert.equal(call.model, "notice-test");
      assert.equal(call.max_tokens ?? call.max_completion_tokens, 1024);
      if (refuseSchema) {
        assert(!call.response_format);
        portable++;
      } else {
        assert.equal(call.response_format?.json_schema?.name, `noi_${i.role}`);
        if (i.role === "read")
          assert(
            call.response_format.json_schema.schema.properties.quote.enum.includes(i.source.body),
          );
      }
      let reply: unknown;
      if (i.role === "read") reply = { quote: i.source.body, finding: i.source.body };
      else if (i.role === "write") {
        hadCorrection ||= Boolean(i.correction && i.previous);
        reply = {
          points: i.cards.map((c: { finding: string; source: number }) => ({
            text: c.finding,
            sources: [c.source],
          })),
        };
      } else {
        const accepted = roles.filter((r) => r === "review").length > 1;
        reply = {
          accepted,
          comment: accepted ? "Quotes match." : "Explain the evidence for each source.",
        };
      }
      const frame = (delta: object, finish: string | null) =>
        "data: " +
        JSON.stringify({
          id: "chatcmpl-noi",
          object: "chat.completion.chunk",
          created: 1,
          model: call.model,
          choices: [{ index: 0, delta, finish_reason: finish }],
        }) +
        "\n\n";
      res.writeHead(200, { "content-type": "text/event-stream" });
      res.end(
        frame({ role: "assistant", content: JSON.stringify(reply) }, null) +
          frame({}, "stop") +
          "data: [DONE]\n\n",
      );
    } catch {
      res.writeHead(400);
      res.end("invalid loopback request");
    }
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  try {
    vi.stubEnv("AGENTHERD_HOME", dir);
    const addr = server.address();
    assert(addr && typeof addr === "object");
    writeConfig(dir, {
      locale: "en",
      models: {
        services: [
          {
            id: "loopback",
            name: "Loopback",
            kind: "openai-compatible",
            baseUrl: `http://127.0.0.1:${addr.port}/v1`,
            models: ["notice-test"],
          },
        ],
        roles: { herder: { serviceId: "loopback", model: "notice-test" } },
      },
    });
    secretFile(dir).set(modelKeyAccount("loopback"), "fixture-only");
    const file = join(dir, "sources.xml");
    writeFileSync(
      file,
      "<rss><channel><item><guid>a</guid><title>A</title><description>The north entrance opens at eight.</description><link>https://example.org/a</link></item><item><guid>b</guid><title>B</title><description>The south entrance opens at ten.</description><link>https://example.org/b</link></item></channel></rss>",
    );
    const output: string[] = [];
    const out = (s: string) => output.push(s);
    expect(await main(["brief", "import", "https://example.org/rss", file], out)).toBe(0);
    expect(await main(["team", "start", "--model", "1,2", "Compare entrance hours"], out)).toBe(0);
    expect(output.at(-1)).toContain("Delivery");
    expect(output.at(-1)).toContain("loopback/notice-test");
    expect(roles).toEqual(["read", "read", "write", "review", "write", "review"]);
    expect(histories.every((n) => n === 2)).toBe(true);
    expect(sawTools).toBe(false);
    expect(hadCorrection).toBe(true);
    const id = output
      .find((s) => s.startsWith("/team show "))
      ?.split(" ")
      .at(-1);
    assert(id);
    expect(await main(["team", "resume", id], out)).toBe(0);
    expect(roles).toHaveLength(6);
    expect(await main(["team", "list"], out)).toBe(0);
    expect(output.at(-1)).toContain("Source comparison · Compare entrance hours");
    expect(output.at(-1)).not.toContain("No saved task teams");
    refuseSchema = true;
    expect(await main(["team", "start", "--model", "1,2", "Compare entrance hours"], out)).toBe(0);
    expect(refused).toBeGreaterThan(0);
    expect(portable).toBe(4);
  } finally {
    vi.unstubAllEnvs();
    await new Promise<void>((r) => server.close(() => r()));
    rmSync(dir, { recursive: true, force: true });
  }
});
