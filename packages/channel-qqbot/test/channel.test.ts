import type { ChannelBinding, Inbound } from "@agentherd/protocol";
import { describe, expect, it, vi } from "vitest";
import { channelContract } from "../../core/test/channel-contract.ts";
import { QQ_PAIR_MS, QQChannel, type QQGateway } from "../src/index.ts";

const credentials = { appId: "demo", appSecret: "fixture" };
const binding: ChannelBinding = { channelId: "qqbot", ownerId: "owner", data: { appId: "demo" } };

function create() {
  const sent: { text: string; owner: string; replyTo: string | undefined }[] = [];
  let callbacks: Parameters<QQGateway["run"]>[0];
  let nextId = 0;
  const gateway: QQGateway = {
    run(events) {
      callbacks = events;
      events.online(true);
      return new Promise(() => {});
    },
    stop: vi.fn(),
    async send(owner, text, replyTo) {
      sent.push({ text, owner, replyTo });
      return String(sent.length);
    },
  };
  const state = vi.fn();
  const channel = new QQChannel(credentials, state, gateway);
  return {
    sent,
    gateway,
    channel,
    state,
    online: (ready: boolean) => callbacks.online(ready),
    voice: (content: string, messageId: string) =>
      callbacks.message({
        kind: "c2c",
        senderId: "owner",
        content,
        messageId,
        attachments: [{ content_type: "audio/silk", url: "https://example.test/voice" }],
      }),
    say: (content: string, senderId = "owner", messageId = String(++nextId), group = false) =>
      callbacks.message({ kind: group ? "group" : "c2c", senderId, content, messageId }),
  };
}

function codeOf(text: string) {
  const code = /选 ([A-F0-9]{8}) 1/.exec(text)?.[1];
  if (!code) throw new Error("Expected a choice code");
  return code;
}

channelContract("QQ private text", async () => {
  const t = create();
  return {
    channel: t.channel,
    binding,
    filtersNonOwners: true,
    say: t.say,
    async tap(ref, _target, action, from) {
      const text = t.sent[Number(ref.id) - 1]?.text ?? "";
      await t.say(`选 ${codeOf(text)} ${action === "allow" ? 1 : 2}`, from, `tap-${ref.id}`);
    },
    sentCount: () => t.sent.length,
    shown: () => t.sent.at(-1)?.text ?? "",
  };
});

describe("QQ owner binding and delivery", () => {
  it("requires the desktop proof in private, drops strangers and consumes each message once", async () => {
    const t = create();
    let code = "";
    const pairing = t.channel.setup({
      showQrCode() {},
      showStatus: (text) => {
        code = text;
      },
    });
    expect(code).toMatch(/^NOI \d{10}$/);
    await t.say(code, "other", "in-group", true);
    await t.say("wrong", "other");
    await t.voice(code, "voice-proof");
    await t.say(code, "owner", "proof");
    expect(await pairing).toEqual(binding);
    const received: Inbound[] = [];
    await t.channel.start(binding, async (input) => {
      received.push(input);
      await t.channel.send({ kind: "text", text: "ok" });
    });
    await t.say(code);
    await t.voice("start a task", "voice-command");
    await t.say("in group", "owner", "g", true);
    await t.say("wrong person", "other");
    await t.say("hello", "owner", "new");
    t.online(false);
    await t.say("offline");
    t.online(true);
    await t.say("duplicate", "owner", "new");
    expect(received).toEqual([
      { kind: "message", text: "hello", from: "owner", ref: { channelId: "qqbot", id: "new" } },
    ]);
    expect(t.sent.map((s) => s.replyTo)).toEqual(["proof", "new"]);
    expect(t.state.mock.calls).toEqual([["online"], ["reconnecting"], ["online"]]);
    await t.channel.stop();
    await t.say("after stop");
    expect(received).toHaveLength(1);
  });

  it("expires an unused proof and closes the gateway", async () => {
    vi.useFakeTimers();
    try {
      const t = create();
      const pairing = t.channel.setup({ showQrCode() {}, showStatus() {} });
      const done = expect(pairing).rejects.toThrow(/expired/);
      await vi.advanceTimersByTimeAsync(QQ_PAIR_MS);
      await done;
      expect(t.gateway.stop).toHaveBeenCalledOnce();
    } finally {
      vi.useRealTimers();
    }
  });

  it("invalidates the previous choices on revision, including when the owner replies late", async () => {
    const t = create();
    const sink = vi.fn();
    await t.channel.start(binding, sink);
    const ask = {
      kind: "ask" as const,
      text: "Continue?",
      askId: "q",
      options: [{ label: "yes", action: "yes" }],
    };
    const ref = await t.channel.send(ask);
    const old = codeOf(t.sent[0]?.text ?? "");
    await t.channel.update(ref, { ...ask, text: "Continue tomorrow?" });
    const next = codeOf(t.sent[1]?.text ?? "");
    await t.say(`选 ${old} 1`);
    await t.say(`选 ${next} 1`);
    await t.say(`选 ${next} 1`);
    expect(sink).toHaveBeenCalledOnce();
    expect(sink).toHaveBeenCalledWith({
      kind: "action",
      target: "q",
      action: "yes",
      from: "owner",
    });
    await t.channel.stop();
  });

  it("preserves long replies, and never accepts a delivery reserved for another channel", async () => {
    const t = create();
    await t.channel.start(binding, () => {});
    const text = `${"a".repeat(1799)}😀${"字".repeat(1930)}`;
    await t.channel.send({ kind: "text", text });
    expect(t.sent.map((s) => s.text).join("")).toBe(text);
    expect(t.sent).toHaveLength(3);
    expect(t.sent.every((s) => s.owner === "owner" && s.text.length <= 1800)).toBe(true);
    await expect(t.channel.send({ kind: "text", text }, "paired-owner")).rejects.toThrow();
    expect(t.sent).toHaveLength(3);
    await t.channel.stop();
  });
});
