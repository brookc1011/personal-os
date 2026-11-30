// IndexedDB layout on the device.
//   records: the last server copy of each record (entity, id, version, data)
//   queue:   local edits not yet confirmed by the server, in the order they were made
//   meta:    deviceId and the sync cursor
// Migration rule: add a new `if (oldVersion < N)` step; never edit an old one.
import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { EntityName } from '../domain/schema';
import type { Fields, Mutation } from '../domain/sync';

export interface BaseRecord {
  entity: EntityName;
  id: string;
  version: number;
  data: Fields;
}

export interface QueueEntry {
  /** Assigned by IndexedDB; gives the order edits were made in. */
  seq?: number;
  mutation: Mutation;
  /** pending: waiting to sync. rejected: the server refused it; kept so the person sees it. */
  state: 'pending' | 'rejected';
  errors?: string[];
  queuedAt: string;
}

interface PosSchema extends DBSchema {
  records: { key: [string, string]; value: BaseRecord };
  queue: { key: number; value: QueueEntry };
  meta: { key: string; value: unknown };
}

export type PosDatabase = IDBPDatabase<PosSchema>;

export const DB_NAME = 'personal-os';
export const DB_VERSION = 1;

export function openPosDb(name: string = DB_NAME, onBlocking?: () => void): Promise<PosDatabase> {
  return openDB<PosSchema>(name, DB_VERSION, {
    upgrade(db, oldVersion) {
      if (oldVersion < 1) {
        db.createObjectStore('records', { keyPath: ['entity', 'id'] });
        db.createObjectStore('queue', { keyPath: 'seq', autoIncrement: true });
        db.createObjectStore('meta');
      }
    },
    // A newer version of the app opened in another tab: step aside so its upgrade can run.
    blocking() {
      onBlocking?.();
    },
  });
}
