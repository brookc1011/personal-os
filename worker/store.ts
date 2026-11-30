// Workspace store: migrations, sync and export over a small SQL interface.
// The Durable Object passes ctx.storage.sql; tests pass Node's built-in SQLite.
// No Cloudflare imports here, so this file runs anywhere.
import { ENTITY_FIELDS, ENTITIES, isEntity, isId, validateChange, type EntityName, type FieldSpec } from '../src/domain/schema';
import {
  mergeMutation,
  MAX_CHANGES_PER_SYNC,
  MAX_MUTATIONS_PER_SYNC,
  type FieldVersions,
  type Fields,
  type Mutation,
  type MutationResult,
  type ServerRecord,
  type StoredRecord,
  type SyncResponse,
} from '../src/domain/sync';
import { LATEST_VERSION, MIGRATIONS } from './migrations';

export type Row = Record<string, unknown>;

export interface Sql {
  exec(query: string, ...params: unknown[]): Row[];
  /** Runs fn atomically: all writes land or none do. */
  transaction<T>(fn: () => T): T;
}

export type StoreResult<T> = { ok: true; body: T } | { ok: false; status: 400 | 403; error: string };

function column(field: string): string {
  return field.replace(/[A-Z]/g, (c) => '_' + c.toLowerCase());
}

function encode(spec: FieldSpec, value: unknown): unknown {
  if (value === null || value === undefined) return null;
  if (spec.kind === 'bool') return value ? 1 : 0;
  if (spec.kind === 'json') return JSON.stringify(value);
  return value;
}

function decode(spec: FieldSpec, value: unknown): unknown {
  if (value === null || value === undefined) return null;
  if (spec.kind === 'bool') return value === 1 || value === true;
  if (spec.kind === 'json') return JSON.parse(String(value));
  if (spec.kind === 'int') return Number(value);
  return value;
}

const VERSION_TABLE = `CREATE TABLE IF NOT EXISTS schema_version (version INTEGER NOT NULL)`;

export class ServerStore {
  constructor(private sql: Sql, private newId: () => string = () => crypto.randomUUID()) {}

  // ---- migrations ----

  schemaVersion(): number {
    this.sql.exec(VERSION_TABLE);
    const rows = this.sql.exec(`SELECT version FROM schema_version`);
    return rows.length ? Number(rows[0].version) : 0;
  }

  /** Moves the schema to `target` (default: latest), up or down, in one transaction. */
  migrate(target: number = LATEST_VERSION): void {
    this.sql.transaction(() => {
      let current = this.schemaVersion();
      while (current < target) {
        const m = MIGRATIONS.find((x) => x.version === current + 1);
        if (!m) throw new Error(`No migration to version ${current + 1}`);
        for (const s of m.up) this.sql.exec(s);
        current = m.version;
      }
      while (current > target) {
        const m = MIGRATIONS.find((x) => x.version === current);
        if (!m) throw new Error(`No migration for version ${current}`);
        for (const s of m.down) this.sql.exec(s);
        current = m.version - 1;
      }
      this.sql.exec(`DELETE FROM schema_version`);
      this.sql.exec(`INSERT INTO schema_version (version) VALUES (?)`, current);
    });
  }

  // ---- membership ----

  /** M1: the first person to reach a workspace owns it; nobody else is let in. */
  private authorize(email: string, now: string): boolean {
    const normalized = email.trim().toLowerCase();
    if (!normalized) return false;
    const members = this.sql.exec(`SELECT email FROM membership`);
    if (members.length === 0) {
      this.sql.exec(`INSERT INTO membership (email, role, created_at) VALUES (?, 'owner', ?)`, normalized, now);
      return true;
    }
    return members.some((r) => r.email === normalized);
  }

  // ---- records ----

  private nextSeq(): number {
    const rows = this.sql.exec(`SELECT value FROM workspace_meta WHERE key = 'seq'`);
    const next = (rows.length ? Number(rows[0].value) : 0) + 1;
    this.sql.exec(
      `INSERT INTO workspace_meta (key, value) VALUES ('seq', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
      String(next),
    );
    return next;
  }

  private currentSeq(): number {
    const rows = this.sql.exec(`SELECT value FROM workspace_meta WHERE key = 'seq'`);
    return rows.length ? Number(rows[0].value) : 0;
  }

  private toRecord(entity: EntityName, row: Row): ServerRecord & { fieldVersions: FieldVersions } {
    const data: Fields = {};
    for (const [field, spec] of Object.entries(ENTITY_FIELDS[entity])) data[field] = decode(spec, row[column(field)]);
    return {
      entity,
      id: String(row.id),
      version: Number(row.version),
      seq: Number(row.seq),
      data,
      fieldVersions: JSON.parse(String(row.field_versions)) as FieldVersions,
    };
  }

  private load(entity: EntityName, id: string): StoredRecord | null {
    const rows = this.sql.exec(`SELECT * FROM ${entity} WHERE id = ?`, id);
    if (!rows.length) return null;
    const r = this.toRecord(entity, rows[0]);
    return { version: r.version, fieldVersions: r.fieldVersions, data: r.data };
  }

  private save(entity: EntityName, id: string, rec: StoredRecord): void {
    const specs = Object.entries(ENTITY_FIELDS[entity]);
    const cols = ['id', ...specs.map(([f]) => column(f)), 'version', 'field_versions', 'seq'];
    const values = [
      id,
      ...specs.map(([f, spec]) => encode(spec, rec.data[f])),
      rec.version,
      JSON.stringify(rec.fieldVersions),
      this.nextSeq(),
    ];
    const updates = cols.filter((c) => c !== 'id').map((c) => `${c} = excluded.${c}`);
    this.sql.exec(
      `INSERT INTO ${entity} (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})
       ON CONFLICT(id) DO UPDATE SET ${updates.join(', ')}`,
      ...values,
    );
  }

  /** Records a same-field conflict, or refreshes the open one for that field. */
  private recordConflict(entity: EntityName, recordId: string, field: string, serverValue: unknown, clientValue: unknown, now: string): void {
    const open = this.sql.exec(
      `SELECT id FROM conflict WHERE entity = ? AND record_id = ? AND field = ? AND resolved_at IS NULL AND deleted_at IS NULL`,
      entity,
      recordId,
      field,
    );
    const id = open.length ? String(open[0].id) : this.newId();
    const current = this.load('conflict', id);
    const data: Fields = {
      ...(current?.data ?? {}),
      entity,
      recordId,
      field,
      serverValue,
      clientValue,
      createdAt: (current?.data.createdAt as string | undefined) ?? now,
      resolvedAt: null,
      deletedAt: null,
    };
    const version = (current?.version ?? 0) + 1;
    const fieldVersions: FieldVersions = { ...(current?.fieldVersions ?? {}) };
    for (const f of Object.keys(data)) fieldVersions[f] = { v: version, d: 'server' };
    this.save('conflict', id, { version, fieldVersions, data });
  }

  // ---- sync ----

  private applyOne(m: Mutation, deviceId: string, now: string): MutationResult {
    const prior = this.sql.exec(`SELECT result FROM applied_mutation WHERE mutation_id = ?`, m.mutationId);
    if (prior.length) {
      const original = JSON.parse(String(prior[0].result)) as MutationResult;
      return { ...original, status: original.status === 'rejected' ? 'rejected' : 'duplicate' };
    }
    const current = this.load(m.entity, m.id);
    let result: MutationResult;
    const errors = validateChange(m.entity, m.changed, { creating: current === null, fromClient: true });
    if (m.entity === 'conflict' && current === null) errors.push('conflict: the app cannot create conflicts');
    if (errors.length) {
      result = { mutationId: m.mutationId, status: 'rejected', errors };
    } else {
      const merged = mergeMutation(current, m, deviceId);
      if (merged.next) this.save(m.entity, m.id, merged.next);
      for (const c of merged.conflicts) this.recordConflict(m.entity, m.id, c.field, c.serverValue, c.clientValue, now);
      result = { mutationId: m.mutationId, status: 'applied' };
      if (merged.conflicts.length) result.conflicts = merged.conflicts.map((c) => c.field);
    }
    this.sql.exec(
      `INSERT INTO applied_mutation (mutation_id, result, applied_at) VALUES (?, ?, ?)`,
      m.mutationId,
      JSON.stringify(result),
      now,
    );
    return result;
  }

  private pull(since: number): { changes: ServerRecord[]; seq: number; hasMore: boolean } {
    const all: ServerRecord[] = [];
    for (const entity of ENTITIES) {
      const rows = this.sql.exec(
        `SELECT * FROM ${entity} WHERE seq > ? ORDER BY seq LIMIT ?`,
        since,
        MAX_CHANGES_PER_SYNC + 1,
      );
      for (const row of rows) {
        const { fieldVersions: _fv, ...rec } = this.toRecord(entity, row);
        all.push(rec);
      }
    }
    all.sort((a, b) => a.seq - b.seq);
    const hasMore = all.length > MAX_CHANGES_PER_SYNC;
    const changes = all.slice(0, MAX_CHANGES_PER_SYNC);
    const seq = hasMore ? changes[changes.length - 1].seq : this.currentSeq();
    return { changes, seq, hasMore };
  }

  sync(email: string, body: unknown, now: string): StoreResult<SyncResponse> {
    const req = parseSyncRequest(body);
    if (typeof req === 'string') return { ok: false, status: 400, error: req };
    return this.sql.transaction((): StoreResult<SyncResponse> => {
      if (!this.authorize(email, now)) return { ok: false, status: 403, error: 'forbidden' };
      const results = req.mutations.map((m) =>
        typeof m === 'string'
          ? { mutationId: m, status: 'rejected' as const, errors: ['mutation is malformed'] }
          : this.applyOne(m, req.deviceId, now),
      );
      return { ok: true, body: { results, ...this.pull(req.since) } };
    });
  }

  /** Every record with its relationships (ids), tombstones included, for backup. */
  exportAll(email: string, now: string): StoreResult<Record<string, unknown>> {
    return this.sql.transaction((): StoreResult<Record<string, unknown>> => {
      if (!this.authorize(email, now)) return { ok: false, status: 403, error: 'forbidden' };
      const out: Record<string, unknown> = { format: 'personal-os-export', schemaVersion: this.schemaVersion(), exportedAt: now };
      for (const entity of ENTITIES) {
        out[entity] = this.sql
          .exec(`SELECT * FROM ${entity} ORDER BY seq`)
          .map((row) => {
            const r = this.toRecord(entity, row);
            return { id: r.id, version: r.version, ...r.data };
          });
      }
      return { ok: true, body: out };
    });
  }
}

/** Shape-checks a sync request. Malformed mutations become their id (or '?') so they are reported, not dropped. */
export function parseSyncRequest(
  body: unknown,
): string | { deviceId: string; since: number; mutations: (Mutation | string)[] } {
  if (!body || typeof body !== 'object') return 'body must be an object';
  const b = body as Record<string, unknown>;
  if (typeof b.deviceId !== 'string' || !b.deviceId || b.deviceId.length > 100 || b.deviceId === 'server')
    return 'deviceId is invalid';
  if (typeof b.since !== 'number' || !Number.isInteger(b.since) || b.since < 0) return 'since is invalid';
  if (!Array.isArray(b.mutations)) return 'mutations must be a list';
  if (b.mutations.length > MAX_MUTATIONS_PER_SYNC) return `at most ${MAX_MUTATIONS_PER_SYNC} mutations per sync`;
  const mutations = b.mutations.map((raw): Mutation | string => {
    const m = (raw ?? {}) as Record<string, unknown>;
    const id = isId(m.mutationId) ? m.mutationId : '?';
    if (id === '?') return id;
    if (!isEntity(m.entity) || !isId(m.id)) return id;
    if (typeof m.baseVersion !== 'number' || !Number.isInteger(m.baseVersion) || m.baseVersion < 0) return id;
    if (!m.changed || typeof m.changed !== 'object' || Array.isArray(m.changed)) return id;
    return { mutationId: id, entity: m.entity, id: m.id, baseVersion: m.baseVersion, changed: m.changed as Fields };
  });
  return { deviceId: b.deviceId, since: b.since, mutations };
}
