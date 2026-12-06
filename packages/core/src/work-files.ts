import { realpathSync, statSync } from "node:fs";
import { isAbsolute, relative, resolve, sep } from "node:path";
export interface FileReceipt {
  path: string;
  bytes: number;
}
export function declaredFiles(v: unknown): string[] {
  if (v === undefined) return [];
  if (
    !Array.isArray(v) ||
    v.length > 8 ||
    !v.every(
      (s) =>
        typeof s === "string" &&
        s.length > 0 &&
        s.length <= 240 &&
        !/[\p{Cc}:\\]/u.test(s) &&
        !s.split("/").some((p) => p === "" || p === "." || p === ".."),
    ) ||
    new Set(v).size !== v.length
  )
    throw new Error("Expected distinct project-relative filenames with forward slashes.");
  return v;
}
export function observeFiles(dir: string, names: string[]): FileReceipt[] {
  const root = realpathSync(dir);
  return names.map((path) => {
    try {
      const actual = realpathSync(resolve(root, path)),
        rel = relative(root, actual);
      if (!rel || rel === ".." || rel.startsWith(`..${sep}`) || isAbsolute(rel)) throw new Error();
      const st = statSync(actual);
      if (!st.isFile()) throw new Error();
      return { path, bytes: st.size };
    } catch {
      throw new Error(`Could not verify the expected file in the project: ${path}`);
    }
  });
}
