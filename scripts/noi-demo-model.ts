import assert from "node:assert/strict";
import type { ModelSettings, SecretStore } from "../packages/core/src/models.ts";
import type { TeamModel } from "../packages/core/src/team-model.ts";

/** Open only the loopback service explicitly named on a demo command line. */
export async function localDemoModel(endpoint: string, alias: string): Promise<TeamModel> {
  const url = new URL(endpoint);
  assert(
    url.protocol === "http:" &&
      ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname) &&
      !url.username &&
      !url.password,
    "Supply a loopback HTTP endpoint.",
  );
  const {
    teamModel,
  }: { teamModel: (s: ModelSettings, keys: SecretStore) => TeamModel | undefined } = await import(
    new URL("../packages/herder/src/models.ts", import.meta.url).href
  );
  const model = teamModel(
    {
      services: [
        {
          id: "local-demo",
          name: "Loopback",
          kind: "openai-compatible",
          baseUrl: url.href.replace(/\/$/, ""),
          models: [alias],
        },
      ],
      roles: { herder: { serviceId: "local-demo", model: alias } },
    },
    { get: () => undefined, set() {}, delete() {} },
  );
  assert(model, "Local model could not be configured.");
  return model;
}
