import { QQBot, type QQBotInboundMessage } from "@tencent-connect/qqbot-nodejs";

export interface QQCredentials {
  appId: string;
  appSecret: string;
  userOpenid?: string;
}

export type QQMessage = Pick<
  QQBotInboundMessage,
  "kind" | "senderId" | "messageId" | "content" | "attachments"
>;

/** The SDK's start promise lasts until shutdown. Only ready/resumed mean we can deliver. */
export interface QQGateway {
  run(events: {
    online: (ready: boolean) => void;
    message: (message: QQMessage) => Promise<void>;
  }): Promise<void>;
  stop(): void;
  send(owner: string, text: string, replyTo?: string): Promise<string>;
}

export function qqGateway(credentials: QQCredentials): QQGateway {
  const bot = new QQBot({
    appId: credentials.appId,
    appSecret: credentials.appSecret,
    intents: 1 << 25, // QQ combines C2C and group messages into one intent.
    reconnect: { maxAttempts: 10 },
  });
  return {
    run({ online, message }) {
      bot.on("ready", () => online(true));
      bot.on("resumed", () => online(true));
      bot.on("disconnected", () => online(false));
      bot.on("message", (_, event) => {
        // Let the gateway keep receiving while the assistant is busy.
        void message(event).catch(() => {});
      });
      return bot.start();
    },
    stop: () => bot.stop(),
    async send(targetId, text, msgId) {
      const result = await bot.sendText(
        { scope: "c2c", targetId, ...(msgId ? { msgId } : {}) },
        text,
      );
      if (!result.id) throw new Error("QQ returned no message receipt");
      return result.id;
    },
  };
}

/** Load the QR connector only after the owner asks to pair. Never print a QR or credentials. */
export async function scanQQ(
  display: (url: string | undefined) => void,
  signal: AbortSignal,
): Promise<QQCredentials> {
  const { startQrConnect } = await import("@tencent-connect/qqbot-connector");
  signal.throwIfAborted();
  return new Promise((resolve, reject) => {
    const failed = () => reject(new Error("QQ scan did not complete"));
    startQrConnect(
      {
        onQrDisplayed: display,
        onQrExpired: () => display(undefined),
        onFailure: failed,
        onSuccess: (accounts) => {
          const account = accounts[0];
          if (accounts.length !== 1 || !account?.appId || !account.appSecret) return failed();
          resolve(account);
        },
      },
      { displayQrCodeToConsole: false, signal },
    );
  });
}
