// The device's copy of the workspace: server records plus queued local edits.
// What the app shows is the server copy with pending edits laid over it, so an
// edit appears at once and survives closing the app before it syncs.
import { ENTITIES, validateChange, type EntityName } from '../domain/schema';
import type { Fields, SyncResponse } from '../domain/sync';
import type { Area, Conflict, Project, Task, TaskEvent } from '../domain/tasks';
import type { BaseRecord, PosDatabase, QueueEntry } from './db';
import { uuidv7 } from './uuid';

export interface Op {
  entity: EntityName;
  id: string;
  changed: Fields;
}

export class ValidationError extends Error {
  constructor(public readonly errors: string[]) {
    super(errors.join('; '));
    this.name = 'ValidationError';
  }
}

export interface Snapshot {
  /** Every task, deleted ones included (views filter them). */
  tasks: Task[];
  /** Areas and projects that are not deleted, sorted for display. */
  areas: Area[];
  projects: Project[];
  events: TaskEvent[];
  /** Conflicts not yet resolved. */
  conflicts: Conflict[];
  /** Edits the server refused. Kept until the person dismisses them. */
  rejected: QueueEntry[];
  /** Edits waiting to sync. */
  pending: number;
}

export const EMPTY_SNAPSHOT: Snapshot = { tasks: [], areas: [], projects: [], events: [], conflicts: [], rejected: [], pending: 0 };

export interface LocalOptions {
  now?: () => string;
  newId?: () => string;
  /** BroadcastChannel name so other tabs reload after a change. null in tests. */
  channelName?: string | null;
}

interface Merged {
  entity: EntityName;
  id: string;
  data: Fields;
}

const key = (entity: string, id: string) => `${entity}|${id}`;

export class LocalStore {
  readonly now: () => string;
  readonly newId: () => string;
  deviceId = '';
  cursor = 0;
  private base = new Map<string, BaseRecord>();
  private queue: QueueEntry[] = [];
  private merged = new Map<string, Merged>();
  private listeners = new Set<() => void>();
  private snap: Snapshot = EMPTY_SNAPSHOT;
  private channel: BroadcastChannel | null = null;

  private constructor(
    private db: PosDatabase,
    opts: LocalOptions,
  ) {
    this.now = opts.now ?? (() => new Date().toISOString());
    this.newId = opts.newId ?? (() => uuidv7());
    if (opts.channelName && typeof BroadcastChannel !== 'undefined') {
      this.channel = new BroadcastChannel(opts.channelName);
      this.channel.onmessage = () => void this.reload();
    }
  }

  static async open(db: PosDatabase, opts: LocalOptions = {}): Promise<LocalStore> {
    const s = new LocalStore(db, opts);
    await s.reload();
    return s;
  }

  /** Reads everything from IndexedDB. Creates the device id on first run. */
  async reload(): Promise<void> {
    const tx = this.db.transaction(['records', 'queue', 'meta'], 'readwrite');
    const meta = tx.objectStore('meta');
    let deviceId = (await meta.get('deviceId')) as string | undefined;
    if (!deviceId) {
      deviceId = this.newId();
      await meta.put(deviceId, 'deviceId');
    }
    const cursor = Number((await meta.get('cursor')) ?? 0);
    const records = await tx.objectStore('records').getAll();
    const queue = await tx.objectStore('queue').getAll();
    await tx.done;
    this.deviceId = deviceId;
    this.cursor = cursor;
    this.base = new Map(records.map((r) => [key(r.entity, r.id), r]));
    this.queue = queue;
    this.rebuild();
    this.emit();
  }

  close(): void {
    this.channel?.close();
    this.db.close();
  }

  subscribe = (fn: () => void): (() => void) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };

  getSnapshot = (): Snapshot => this.snap;

  /** Current merged value of one record, or undefined. */
  get(entity: EntityName, id: string): (Fields & { id: string }) | undefined {
    const m = this.merged.get(key(entity, id));
    return m ? { ...m.data, id } : undefined;
  }

  /** Queues edits atomically: all are saved on the device or none are. */
  async mutate(ops: Op[]): Promise<void> {
    const seen = new Set<string>();
    const entries: QueueEntry[] = [];
    for (const op of ops) {
      const k = key(op.entity, op.id);
      const creating = !this.merged.has(k) && !seen.has(k);
      const errors = validateChange(op.entity, op.changed, { creating, fromClient: true });
      if (errors.length) throw new ValidationError(errors);
      seen.add(k);
      entries.push({
        mutation: {
          mutationId: this.newId(),
          entity: op.entity,
          id: op.id,
          baseVersion: this.base.get(k)?.version ?? 0,
          changed: op.changed,
        },
        state: 'pending',
        queuedAt: this.now(),
      });
    }
    const tx = this.db.transaction('queue', 'readwrite');
    const keys = await Promise.all(entries.map((e) => tx.store.add(e)));
    await tx.done;
    entries.forEach((e, i) => (e.seq = keys[i]));
    this.queue.push(...entries);
    this.changed();
  }

  /** The oldest pending edits, for the next sync request. */
  pendingBatch(max: number): QueueEntry[] {
    return this.queue.filter((e) => e.state === 'pending').slice(0, max);
  }

  /** Applies a server reply in one IndexedDB transaction: confirmed edits leave the queue, refused ones stay visible. */
  async applySyncResponse(sent: QueueEntry[], res: SyncResponse): Promise<void> {
    const sentById = new Map(sent.map((e) => [e.mutation.mutationId, e]));
    const done: number[] = [];
    const rejected: QueueEntry[] = [];
    for (const r of res.results) {
      const e = sentById.get(r.mutationId);
      if (!e || e.seq === undefined) continue;
      if (r.status === 'rejected') {
        rejected.push({ ...e, state: 'rejected', errors: r.errors?.length ? r.errors : ['Not accepted by the server'] });
      } else {
        done.push(e.seq);
      }
    }
    const records: BaseRecord[] = res.changes.map((c) => ({ entity: c.entity, id: c.id, version: c.version, data: c.data }));

    const tx = this.db.transaction(['records', 'queue', 'meta'], 'readwrite');
    const q = tx.objectStore('queue');
    const rec = tx.objectStore('records');
    await Promise.all([
      ...done.map((s) => q.delete(s)),
      ...rejected.map((e) => q.put(e)),
      ...records.map((r) => rec.put(r)),
      tx.objectStore('meta').put(res.seq, 'cursor'),
    ]);
    await tx.done;

    const doneSet = new Set(done);
    const rejectedBySeq = new Map(rejected.map((e) => [e.seq!, e]));
    this.queue = this.queue.filter((e) => !doneSet.has(e.seq!)).map((e) => rejectedBySeq.get(e.seq!) ?? e);
    for (const r of records) this.base.set(key(r.entity, r.id), r);
    this.cursor = res.seq;
    this.changed();
  }

  /** Removes a refused edit from the list once the person has seen it. */
  async dismissRejected(seq: number): Promise<void> {
    const e = this.queue.find((x) => x.seq === seq);
    if (!e || e.state !== 'rejected') return;
    await this.db.delete('queue', seq);
    this.queue = this.queue.filter((x) => x.seq !== seq);
    this.changed();
  }

  /** Everything this device holds, unsynced edits included, as plain JSON. */
  exportData(): Record<string, unknown> {
    const byEntity: Record<string, unknown[]> = {};
    for (const e of ENTITIES) byEntity[e] = [];
    for (const m of this.merged.values()) byEntity[m.entity].push({ id: m.id, ...m.data });
    return {
      format: 'personal-os-device-export',
      exportedAt: this.now(),
      deviceId: this.deviceId,
      syncCursor: this.cursor,
      ...byEntity,
      unsyncedEdits: this.queue.map((e) => ({ state: e.state, errors: e.errors ?? [], queuedAt: e.queuedAt, ...e.mutation })),
    };
  }

  private changed(): void {
    this.rebuild();
    this.emit();
    this.channel?.postMessage('changed');
  }

  private emit(): void {
    for (const fn of this.listeners) fn();
  }

  private rebuild(): void {
    const merged = new Map<string, Merged>();
    for (const [k, r] of this.base) merged.set(k, { entity: r.entity, id: r.id, data: { ...r.data } });
    for (const e of this.queue) {
      if (e.state !== 'pending') continue;
      const m = e.mutation;
      const k = key(m.entity, m.id);
      let cur = merged.get(k);
      if (!cur) {
        cur = { entity: m.entity, id: m.id, data: {} };
        merged.set(k, cur);
      }
      Object.assign(cur.data, m.changed);
    }
    this.merged = merged;

    const tasks: Task[] = [];
    const areas: Area[] = [];
    const projects: Project[] = [];
    const events: TaskEvent[] = [];
    const conflicts: Conflict[] = [];
    for (const m of merged.values()) {
      const o = { ...m.data, id: m.id } as Record<string, unknown>;
      const deleted = Boolean(o.deletedAt);
      switch (m.entity) {
        case 'task':
          tasks.push(o as unknown as Task);
          break;
        case 'area':
          if (!deleted) areas.push(o as unknown as Area);
          break;
        case 'project':
          if (!deleted) projects.push(o as unknown as Project);
          break;
        case 'task_event':
          if (!deleted) events.push(o as unknown as TaskEvent);
          break;
        case 'conflict':
          if (!deleted && !o.resolvedAt) conflicts.push(o as unknown as Conflict);
          break;
      }
    }
    areas.sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0) || a.name.localeCompare(b.name));
    projects.sort((a, b) => a.title.localeCompare(b.title));
    this.snap = {
      tasks,
      areas,
      projects,
      events,
      conflicts,
      rejected: this.queue.filter((e) => e.state === 'rejected'),
      pending: this.queue.filter((e) => e.state === 'pending').length,
    };
  }
}
