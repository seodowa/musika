declare module 'node:sqlite' {
  type Value = string | number | bigint | null | Uint8Array;

  interface StatementSync {
    get(...params: Value[]): Record<string, unknown> | undefined;
    all(...params: Value[]): Record<string, unknown>[];
    run(...params: Value[]): { changes: number | bigint; lastInsertRowid: number | bigint };
  }

  export class DatabaseSync {
    constructor(path: string);
    exec(sql: string): void;
    prepare(sql: string): StatementSync;
    close(): void;
  }
}
