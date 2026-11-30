// Node's built-in SQLite behind the same Sql interface the Durable Object uses.
// Used only by tests; production runs on ctx.storage.sql (see worker/workspace.ts).
import { createRequire } from 'node:module';
import type { DatabaseSync as DatabaseSyncType } from 'node:sqlite';
import type { Row, Sql } from '../../worker/store';

// Vite 5 does not list node:sqlite as a built-in, so load it through require.
const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite') as typeof import('node:sqlite');

export function memorySql(): Sql & { db: DatabaseSyncType } {
  const db = new DatabaseSync(':memory:');
  let depth = 0;
  return {
    db,
    exec(query, ...params) {
      return db.prepare(query).all(...(params as (string | number | null)[])) as Row[];
    },
    transaction(fn) {
      if (depth > 0) throw new Error('nested transaction');
      depth++;
      db.exec('BEGIN');
      try {
        const out = fn();
        db.exec('COMMIT');
        return out;
      } catch (e) {
        db.exec('ROLLBACK');
        throw e;
      } finally {
        depth--;
      }
    },
  };
}
