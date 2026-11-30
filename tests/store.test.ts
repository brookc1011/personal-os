import { beforeEach, describe, expect, it } from 'vitest';
import { ENTITY_FIELDS, ENTITIES } from '../src/domain/schema';
import type { Mutation, SyncResponse } from '../src/domain/sync';
import { MAX_CHANGES_PER_SYNC } from '../src/domain/sync';
import { LATEST_VERSION } from '../worker/migrations';
import { ServerStore } from '../worker/store';
import { memorySql } from './helpers/sqlite';

const NOW = '2026-11-30T12:00:00.000Z';
const OWNER = 'owner@example.test';
let n = 0;
const uid = () => `01938f3a-0000-7000-8000-${String(++n).padStart(12, '0')}`;

function setup() {
  const sql = memorySql();
  const store = new ServerStore(sql, uid);
  store.migrate();
  return { sql, store };
}

function sync(store: ServerStore, deviceId: string, since: number, mutations: Mutation[], email = OWNER): SyncResponse {
  const r = store.sync(email, { deviceId, since, mutations }, NOW);
  if (!r.ok) throw new Error(r.error);
  return r.body;
}

const mut = (entity: Mutation['entity'], id: string, changed: Record<string, unknown>, baseVersion = 0): Mutation => ({
  mutationId: uid(),
  entity,
  id,
  baseVersion,
  changed,
});

describe('migrations', () => {
  it('up, down, up leaves a working schema', () => {
    const { sql, store } = setup();
    expect(store.schemaVersion()).toBe(LATEST_VERSION);
    store.migrate(0);
    expect(store.schemaVersion()).toBe(0);
    const tables = sql.exec(`SELECT name FROM sqlite_master WHERE type = 'table' AND name != 'schema_version'`);
    expect(tables).toEqual([]);
    store.migrate();
    expect(sync(store, 'A', 0, [mut('task', uid(), { title: 't' })]).results[0].status).toBe('applied');
  });

  it('every schema field has a column', () => {
    const { sql } = setup();
    for (const entity of ENTITIES) {
      const cols = sql.exec(`PRAGMA table_info(${entity})`).map((r) => r.name);
      for (const field of Object.keys(ENTITY_FIELDS[entity])) {
        expect(cols, `${entity}.${field}`).toContain(field.replace(/[A-Z]/g, (c) => '_' + c.toLowerCase()));
      }
    }
  });
});

describe('sync', () => {
  let store: ServerStore;
  beforeEach(() => ({ store } = setup()));

  it('applies a create and returns it in the pull', () => {
    const id = uid();
    const r = sync(store, 'A', 0, [mut('task', id, { title: 'Buy filters', status: 'captured' })]);
    expect(r.results[0].status).toBe('applied');
    expect(r.changes).toHaveLength(1);
    expect(r.changes[0]).toMatchObject({ entity: 'task', id, version: 1, data: { title: 'Buy filters', status: 'captured' } });
    expect(r.seq).toBe(1);
  });

  it('a retried mutation applies exactly once', () => {
    const m = mut('task', uid(), { title: 'once' });
    sync(store, 'A', 0, [m]);
    const again = sync(store, 'A', 0, [m]);
    expect(again.results[0].status).toBe('duplicate');
    expect(again.changes).toHaveLength(1);
    expect(again.changes[0].version).toBe(1);
  });

  it('rejects invalid changes with reasons and stores nothing', () => {
    const r = sync(store, 'A', 0, [mut('task', uid(), { notes: 'no title' })]);
    expect(r.results[0]).toMatchObject({ status: 'rejected', errors: ['title: is required'] });
    expect(r.changes).toEqual([]);
  });

  it('reports malformed mutations instead of dropping them', () => {
    const r = store.sync(OWNER, { deviceId: 'A', since: 0, mutations: [{ mutationId: uid(), entity: 'nope' }] }, NOW);
    expect(r.ok && r.body.results[0].status).toBe('rejected');
  });

  it('rejects a bad request shape', () => {
    expect(store.sync(OWNER, { deviceId: 'server', since: 0, mutations: [] }, NOW)).toMatchObject({ ok: false, status: 400 });
    expect(store.sync(OWNER, { deviceId: 'A', since: -1, mutations: [] }, NOW)).toMatchObject({ ok: false, status: 400 });
  });

  it('same-field edits on two devices create a visible conflict; nothing is lost', () => {
    const id = uid();
    sync(store, 'A', 0, [mut('task', id, { title: 'Paint fence' })]);
    sync(store, 'B', 0, [mut('task', id, { title: 'Paint fence white' }, 1)]);
    const r = sync(store, 'A', 0, [mut('task', id, { title: 'Paint fence green', notes: 'two coats' }, 1)]);
    expect(r.results[0]).toMatchObject({ status: 'applied', conflicts: ['title'] });
    const task = r.changes.find((c) => c.entity === 'task')!;
    expect(task.data).toMatchObject({ title: 'Paint fence white', notes: 'two coats' });
    const conflict = r.changes.find((c) => c.entity === 'conflict')!;
    expect(conflict.data).toMatchObject({
      entity: 'task',
      recordId: id,
      field: 'title',
      serverValue: 'Paint fence white',
      clientValue: 'Paint fence green',
      resolvedAt: null,
    });
  });

  it('a second clash on the same field refreshes the open conflict instead of adding another', () => {
    const id = uid();
    sync(store, 'A', 0, [mut('task', id, { title: 'v1' })]);
    sync(store, 'B', 0, [mut('task', id, { title: 'B' }, 1)]);
    sync(store, 'A', 0, [mut('task', id, { title: 'A1' }, 1)]);
    const r = sync(store, 'A', 0, [mut('task', id, { title: 'A2' }, 1)]);
    const conflicts = r.changes.filter((c) => c.entity === 'conflict');
    expect(conflicts).toHaveLength(1);
    expect(conflicts[0].data.clientValue).toBe('A2');
  });

  it('the app can resolve a conflict but not create or rewrite one', () => {
    const id = uid();
    sync(store, 'A', 0, [mut('task', id, { title: 'v1' })]);
    sync(store, 'B', 0, [mut('task', id, { title: 'B' }, 1)]);
    const r = sync(store, 'A', 0, [mut('task', id, { title: 'A' }, 1)]);
    const c = r.changes.find((x) => x.entity === 'conflict')!;
    const resolve = sync(store, 'A', r.seq, [mut('conflict', c.id, { resolvedAt: NOW }, c.version)]);
    expect(resolve.results[0].status).toBe('applied');
    expect(resolve.changes.find((x) => x.entity === 'conflict')!.data.resolvedAt).toBe(NOW);
    expect(sync(store, 'A', 0, [mut('conflict', uid(), { resolvedAt: NOW })]).results[0].status).toBe('rejected');
    expect(sync(store, 'A', 0, [mut('conflict', c.id, { serverValue: 'x' }, c.version)]).results[0].status).toBe('rejected');
  });

  it('deletes are tombstones that sync like any change, and can be restored', () => {
    const id = uid();
    const a = sync(store, 'A', 0, [mut('task', id, { title: 'temp' })]);
    const b = sync(store, 'B', 0, []);
    const del = sync(store, 'A', a.seq, [mut('task', id, { deletedAt: NOW }, 1)]);
    expect(del.changes[0].data.deletedAt).toBe(NOW);
    const seenByB = sync(store, 'B', b.seq, []);
    expect(seenByB.changes[0]).toMatchObject({ id, data: { deletedAt: NOW, title: 'temp' } });
    const restore = sync(store, 'B', seenByB.seq, [mut('task', id, { deletedAt: null }, 2)]);
    expect(restore.changes[0].data.deletedAt).toBeNull();
  });

  it('complete and undo in one sync land together with their history', () => {
    const id = uid();
    sync(store, 'A', 0, [mut('task', id, { title: 'Mow', status: 'ready' })]);
    const r = sync(store, 'A', 1, [
      mut('task', id, { status: 'completed', completedAt: NOW }, 1),
      mut('task_event', uid(), { taskId: id, kind: 'completed', fromStatus: 'ready', toStatus: 'completed', at: NOW }),
      mut('task', id, { status: 'ready', completedAt: null }, 1),
      mut('task_event', uid(), { taskId: id, kind: 'reopened', fromStatus: 'completed', toStatus: 'ready', at: NOW, reason: 'undo' }),
    ]);
    expect(r.results.map((x) => x.status)).toEqual(['applied', 'applied', 'applied', 'applied']);
    const task = r.changes.find((c) => c.entity === 'task')!;
    expect(task.data).toMatchObject({ status: 'ready', completedAt: null });
    expect(r.changes.filter((c) => c.entity === 'task_event')).toHaveLength(2);
  });

  it('a failure part-way through rolls the whole sync back', () => {
    const { sql, store: s } = setup();
    const id = uid();
    const realExec = sql.exec;
    let calls = 0;
    sql.exec = (q, ...p) => {
      if (q.startsWith('INSERT INTO applied_mutation') && ++calls === 2) throw new Error('disk full');
      return realExec(q, ...p);
    };
    expect(() =>
      s.sync(OWNER, { deviceId: 'A', since: 0, mutations: [mut('task', id, { title: 'a' }), mut('task', uid(), { title: 'b' })] }, NOW),
    ).toThrow('disk full');
    sql.exec = realExec;
    expect(sql.exec(`SELECT * FROM task`)).toEqual([]);
  });

  it('pages large pulls without skipping records', () => {
    const total = MAX_CHANGES_PER_SYNC + 20;
    const ids = Array.from({ length: total }, () => uid());
    for (let i = 0; i < ids.length; i += 200) {
      sync(store, 'A', 0, ids.slice(i, i + 200).map((id) => mut('task', id, { title: id })));
    }
    const seen = new Set<string>();
    let since = 0;
    for (let pages = 0; pages < 5; pages++) {
      const r = sync(store, 'B', since, []);
      r.changes.forEach((c) => seen.add(c.id));
      since = r.seq;
      if (!r.hasMore) break;
    }
    expect(seen.size).toBe(total);
  });
});

describe('workspace access', () => {
  it('the first person owns the workspace; anyone else gets 403', () => {
    const { store } = setup();
    sync(store, 'A', 0, []);
    expect(store.sync('intruder@example.test', { deviceId: 'X', since: 0, mutations: [] }, NOW)).toMatchObject({
      ok: false,
      status: 403,
    });
    expect(store.exportAll('intruder@example.test', NOW)).toMatchObject({ ok: false, status: 403 });
  });
});

describe('export', () => {
  it('contains every record and relationship, tombstones included', () => {
    const { store } = setup();
    const area = uid();
    const project = uid();
    const task = uid();
    sync(store, 'A', 0, [
      mut('area', area, { name: 'House' }),
      mut('project', project, { title: 'Garage', areaId: area }),
      mut('task', task, { title: 'Shelves', projectId: project, areaId: area }),
      mut('task_event', uid(), { taskId: task, kind: 'completed', at: NOW }),
      mut('task', uid(), { title: 'gone', deletedAt: NOW }),
    ]);
    const r = store.exportAll(OWNER, NOW);
    if (!r.ok) throw new Error(r.error);
    expect(r.body).toMatchObject({ format: 'personal-os-export', schemaVersion: LATEST_VERSION });
    expect(r.body.area).toHaveLength(1);
    expect(r.body.task).toHaveLength(2);
    expect((r.body.task as { id: string; projectId: string }[]).find((t) => t.id === task)!.projectId).toBe(project);
    expect((r.body.project as { areaId: string }[])[0].areaId).toBe(area);
    expect(r.body.task_event).toHaveLength(1);
  });
});
