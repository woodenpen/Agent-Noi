import type { DatabaseSync } from "node:sqlite";
export type RunTable = "noi_research_teams" | "noi_work_teams";
export function runTableSql(table: RunTable): string {
  return `CREATE TABLE IF NOT EXISTS ${table} (id TEXT PRIMARY KEY, created_at TEXT NOT NULL, data_json TEXT NOT NULL, lease TEXT, lease_until INTEGER NOT NULL DEFAULT 0);`;
}
export class RunStore<T extends { id: string; createdAt: string }> {
  private readonly db: DatabaseSync;
  private readonly table: RunTable;
  constructor(db: DatabaseSync, table: RunTable) {
    this.db = db;
    this.table = table;
  }
  create(t: T): void {
    this.db
      .prepare(`INSERT INTO ${this.table}(id,created_at,data_json) VALUES (?,?,?)`)
      .run(t.id, t.createdAt, JSON.stringify(t));
  }
  get(id: string): T | undefined {
    const row = this.db.prepare(`SELECT data_json FROM ${this.table} WHERE id=?`).get(id);
    return row ? (JSON.parse(String(row.data_json)) as T) : undefined;
  }
  recent(): T[] {
    return this.db
      .prepare(`SELECT data_json FROM ${this.table} ORDER BY created_at DESC, rowid DESC LIMIT 20`)
      .all()
      .map((r) => JSON.parse(String(r.data_json)) as T);
  }
  claim(id: string, token: string, now: number, ttl: number): boolean {
    return (
      this.db
        .prepare(
          `UPDATE ${this.table} SET lease=?,lease_until=? WHERE id=? AND (lease IS NULL OR lease_until<=?)`,
        )
        .run(token, now + ttl, id, now).changes === 1
    );
  }
  save(t: T, token: string, now: number, ttl: number): void {
    const result = this.db
      .prepare(
        `UPDATE ${this.table} SET data_json=?,lease_until=? WHERE id=? AND lease=? AND lease_until>?`,
      )
      .run(JSON.stringify(t), now + ttl, t.id, token, now);
    if (result.changes !== 1) throw new Error("Team lease expired. Resume the saved run.");
  }
  release(id: string, token: string): void {
    this.db
      .prepare(`UPDATE ${this.table} SET lease=NULL,lease_until=0 WHERE id=? AND lease=?`)
      .run(id, token);
  }
  forget(id: string, now: number): boolean {
    return (
      this.db
        .prepare(`DELETE FROM ${this.table} WHERE id=? AND (lease IS NULL OR lease_until<=?)`)
        .run(id, now).changes === 1
    );
  }
}
