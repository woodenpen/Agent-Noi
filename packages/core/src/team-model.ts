export interface TeamModel {
  ref: string;
  complete(
    system: string,
    user: string,
    signal: AbortSignal,
    format?: TeamReplyFormat,
  ): Promise<string>;
}
export interface TeamReplyFormat {
  name: string;
  schema: Record<string, unknown>;
}
