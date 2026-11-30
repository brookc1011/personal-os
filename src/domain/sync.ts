// Sync contract shared by the client and the worker (D-005), plus the pure
// field-level merge the server runs. No storage or network code here.
import type { EntityName } from './schema';

export type Fields = Record<string, unknown>;

/** For each field: the record version and the device at which it last changed. */
export type FieldVersions = Record<string, { v: number; d: string }>;

/** One client edit. Deleting is setting deletedAt; restoring is setting it to null. */
export interface Mutation {
  mutationId: string;
  entity: EntityName;
  id: string;
  /** The record version the client last saw from the server; 0 when the client created it. */
  baseVersion: number;
  changed: Fields;
}

export interface SyncRequest {
  deviceId: string;
  /** Last server sequence the client has. 0 on first sync. */
  since: number;
  mutations: Mutation[];
}

export interface ServerRecord {
  entity: EntityName;
  id: string;
  version: number;
  seq: number;
  data: Fields;
}

export type MutationStatus = 'applied' | 'duplicate' | 'rejected';

export interface MutationResult {
  mutationId: string;
  status: MutationStatus;
  /** Fields kept at the server value because another device changed them too. */
  conflicts?: string[];
  errors?: string[];
}

export interface SyncResponse {
  results: MutationResult[];
  changes: ServerRecord[];
  /** New cursor: pass back as `since`. */
  seq: number;
  /** More changes wait on the server; sync again straight away. */
  hasMore: boolean;
}

export const MAX_MUTATIONS_PER_SYNC = 200;
export const MAX_CHANGES_PER_SYNC = 500;

export interface StoredRecord {
  version: number;
  fieldVersions: FieldVersions;
  data: Fields;
}

export interface FieldConflict {
  field: string;
  serverValue: unknown;
  clientValue: unknown;
}

export interface MergeResult {
  /** The record to store, or null when nothing changed. */
  next: StoredRecord | null;
  conflicts: FieldConflict[];
}

export function sameValue(a: unknown, b: unknown): boolean {
  return JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
}

/**
 * Applies one mutation to the current server copy of a record.
 * A field conflicts when another device changed it after the client's baseVersion
 * and the values differ: the server value stands and the conflict is reported.
 * Edits from the same device apply in order, so a device never conflicts with itself.
 */
export function mergeMutation(current: StoredRecord | null, m: Mutation, deviceId: string): MergeResult {
  const base = current ?? { version: 0, fieldVersions: {}, data: {} };
  const version = base.version + 1;
  const data: Fields = { ...base.data };
  const fieldVersions: FieldVersions = { ...base.fieldVersions };
  const conflicts: FieldConflict[] = [];
  let changedAny = current === null;

  for (const [field, value] of Object.entries(m.changed)) {
    if (current && sameValue(base.data[field], value)) continue;
    const fv = base.fieldVersions[field];
    if (fv && fv.v > m.baseVersion && fv.d !== deviceId) {
      conflicts.push({ field, serverValue: base.data[field] ?? null, clientValue: value });
      continue;
    }
    data[field] = value;
    fieldVersions[field] = { v: version, d: deviceId };
    changedAny = true;
  }
  return { next: changedAny ? { version, fieldVersions, data } : null, conflicts };
}
