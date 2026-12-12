// The desktop owns the conversation. QQ follows new deliveries and can be paused independently.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { QQChannel, type QQCredentials, type QQGateway, scanQQ } from "@agentherd/channel-qqbot";
import type { SecretStore } from "@agentherd/core";
import type { InboundSink, MessageRef, View } from "@agentherd/protocol";
import QRCode from "qrcode";
import { parse } from "yaml";
import type { QQBotAction, QQBotState } from "./api.ts";
import { type CliConfig, readConfig, writeConfig } from "./config.ts";

type Saved = NonNullable<CliConfig["qqBot"]>;
type Source = Saved["source"];

export interface QQOptions {
  home: string;
  userHome: string;
  secrets: SecretStore;
  changed: (state: QQBotState) => void;
  gateway?: (credentials: QQCredentials) => QQGateway;
  scan?: typeof scanQQ;
}

/** Read the single desktop plugin entry on explicit opt-in. Never propagate YAML parse excerpts. */
export function dshBot(userHome: string): QQCredentials | undefined {
  try {
    const file = join(userHome, ".dsh", "profiles", "desktop", "cordis.patch.yml");
    const rows: unknown = parse(readFileSync(file, "utf8"), { logLevel: "silent" });
    if (!Array.isArray(rows)) return;
    const matches = rows.filter((row) => row?.id === "im-qqbot");
    if (matches.length !== 1) return;
    const config = matches[0].config;
    const appId = typeof config?.appId === "number" ? String(config.appId) : config?.appId;
    const appSecret = config?.appSecret;
    if (typeof appId !== "string" || typeof appSecret !== "string") return;
    if ([appId, appSecret].every((value) => value.trim() && !value.trim().startsWith("${")))
      return { appId: appId.trim(), appSecret: appSecret.trim() };
  } catch {
    return;
  }
}

const idle: QQBotState = { phase: "idle", bound: false };

export class QQLink {
  private readonly opts: QQOptions;
  private state: QQBotState = idle;
  private sink: InboundSink | undefined;
  private run: AbortController | undefined;
  private channel: QQChannel | undefined;
  private readonly refs = new Map<string, MessageRef>();
  private pending = Promise.resolve();

  constructor(opts: QQOptions) {
    this.opts = opts;
  }

  /** Snapshot before waiting on another transport, so a new pairing cannot receive old work. */
  get session(): AbortSignal | undefined {
    return this.state.phase === "connected" ? this.run?.signal : undefined;
  }

  start(sink: InboundSink): void {
    this.sink = sink;
    const saved = readConfig(this.opts.home).qqBot;
    if (!saved) return;
    if (saved.paused) this.set({ ...this.summary(saved), phase: "paused" });
    else this.connect(saved.source, saved);
  }

  stop(): void {
    this.sink = undefined;
    this.close();
    this.set(idle);
  }

  private close(): void {
    this.run?.abort();
    this.run = undefined;
    void this.channel?.stop();
    this.channel = undefined;
    this.refs.clear();
    this.pending = Promise.resolve();
  }

  private set(state: QQBotState): void {
    this.state = state;
    this.opts.changed(state);
  }

  private summary(saved: Saved): QQBotState {
    return {
      phase: "connecting",
      bound: true,
      source: saved.source,
      appId: saved.binding.data.appId ?? "",
    };
  }

  control(action?: QQBotAction): QQBotState {
    if (!action) return this.state;
    const { qqBot: saved, ...config } = readConfig(this.opts.home);
    if (action === "disconnect") {
      this.close();
      writeConfig(this.opts.home, config);
      this.set(idle);
      if (saved?.source === "scan") this.opts.secrets.delete(`qqbot:${saved.binding.data.appId}`);
    } else if (action === "cancel" && !saved) {
      this.close();
      this.set(idle);
    } else if (action === "pause" && saved) {
      writeConfig(this.opts.home, { ...config, qqBot: { ...saved, paused: true } });
      this.close();
      this.set({ ...this.summary(saved), phase: "paused" });
    } else if (action === "resume" && saved && this.sink) {
      writeConfig(this.opts.home, { ...config, qqBot: { ...saved, paused: false } });
      this.connect(saved.source, saved);
    } else if ((action === "scan" || action === "dsh") && !saved && this.sink) {
      this.connect(action);
    }
    return this.state;
  }

  private connect(source: Source, saved?: Saved): void {
    this.close();
    const run = new AbortController();
    this.run = run;
    let base: QQBotState = saved
      ? this.summary(saved)
      : { phase: "connecting", source, bound: false };
    this.set(base);
    const fail = (message: string) => {
      if (run.signal.aborted) return;
      this.close();
      this.set({ ...base, phase: "failed", message });
    };
    const open = async () => {
      const account = await this.credentials(source, run.signal, saved);
      if (run.signal.aborted) return;
      if (!account || (saved && saved.binding.data.appId !== account.appId)) {
        fail(
          source === "dsh"
            ? "未找到匹配的 DSH 桌面机器人。请检查 DSH 配置，或改用扫码绑定。"
            : "找不到本机的机器人凭据，请解除绑定后重新扫码。",
        );
        return;
      }
      this.set({ ...base, appId: account.appId });
      const channel = new QQChannel(
        account,
        (state) => {
          if (run.signal.aborted) return;
          if (state === "failed") {
            fail("QQ 连接中断，请检查网络和机器人凭据后重试。");
            return;
          }
          this.set({ ...base, phase: state === "online" ? "connected" : "connecting" });
        },
        this.opts.gateway?.(account),
      );
      this.channel = channel;
      let binding = saved?.binding;
      if (!binding) {
        binding = await channel.setup({
          showQrCode: () => {},
          showStatus: (code) => {
            if (!run.signal.aborted)
              this.set({ ...base, phase: "pairing", appId: account.appId, code });
          },
        });
        if (run.signal.aborted) return;
        const paired = { binding, source };
        if (source === "scan") this.opts.secrets.set(`qqbot:${account.appId}`, account.appSecret);
        try {
          writeConfig(this.opts.home, { ...readConfig(this.opts.home), qqBot: paired });
        } catch (error) {
          if (source === "scan") this.opts.secrets.delete(`qqbot:${account.appId}`);
          throw error;
        }
        base = this.summary(paired);
      }
      const owner = binding.ownerId;
      await channel.start(binding, (input) => {
        if (run.signal.aborted || input.from !== owner) return;
        return this.sink?.(input);
      });
    };
    void open().catch(() =>
      fail(
        this.state.phase === "pairing"
          ? "配对已过期或中断，请重新连接并发送新的配对码。"
          : "无法连接 QQ，请检查网络和机器人配置后重试。",
      ),
    );
  }

  private async credentials(
    source: Source,
    signal: AbortSignal,
    saved?: Saved,
  ): Promise<QQCredentials | undefined> {
    if (source === "dsh") return dshBot(this.opts.userHome);
    if (saved) {
      const appId = saved.binding.data.appId;
      const appSecret = this.opts.secrets.get(`qqbot:${appId}`);
      return appId && appSecret ? { appId, appSecret } : undefined;
    }
    const scanning: QQBotState = { phase: "scanning", bound: false, source };
    this.set(scanning);
    let version = 0;
    const show = (url: string | undefined) => {
      if (signal.aborted) return;
      const id = ++version;
      this.set(scanning);
      if (!url) return;
      void QRCode.toDataURL(url, { width: 320, margin: 2 })
        .then((qrDataUrl) => {
          if (!signal.aborted && id === version && this.state.phase === "scanning")
            this.set({ ...scanning, qrDataUrl });
        })
        .catch(() => {});
    };
    return (this.opts.scan ?? scanQQ)(show, signal);
  }

  /** Copy new views in order. A failed phone delivery cannot stall the local inbox. */
  deliver(ref: MessageRef, view: View, update = false): void {
    const channel = this.channel;
    if (!channel || this.state.phase !== "connected" || (update && view.kind === "board")) return;
    const key = `${ref.channelId}:${ref.id}`;
    this.pending = this.pending
      .then(async () => {
        if (channel !== this.channel) return;
        if (update) {
          const delivered = this.refs.get(key);
          if (!delivered) return;
          await channel.update(delivered, view);
        } else {
          const sent = await channel.send(view);
          if (channel !== this.channel) return;
          this.refs.set(key, sent);
          if (this.refs.size > 512) this.refs.delete(this.refs.keys().next().value ?? "");
        }
        if (channel === this.channel && this.state.message) {
          const { message, ...ok } = this.state;
          this.set(ok);
        }
      })
      .catch(() => {
        if (channel === this.channel && this.state.phase === "connected")
          this.set({
            ...this.state,
            message: "有消息未送达 QQ。可回到桌面查看完整结果，或在私聊中查询进度。",
          });
      });
  }
}
