// Device-side tests: IndexedDB (fake-indexeddb) + sync client talking to the real
// ServerStore in-process. Covers M1 acceptance items for offline capture, exactly-once
// sync, two-device conflicts, session expiry, complete/undo and refused edits.
import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import * as actions from '../src/data/actions';
import { openPosDb } from '../src/data/db';
import { LocalStore, ValidationError } from '../src/data/local';
import { SyncClient } from '../src/data/sync';
import { filterView } from '../src/domain/tasks';
import { ServerStore } from '../worker/store';
import { memorySql } from './helpers/sqlite';

const OWNER = 'owner@example.test';
let dbn = 0;

function server() {
  const store = new ServerStore(memorySql());
  store.migrate();
  return store;
}

type Mode = 'ok' | 'offline' | 'expired' | 'lose-reply';

/** A fetch that runs the request against the ServerStore. `mode` simulates network and session trouble. */
function wire(store: ServerStore) {
  const ctl = { mode: 'ok' as Mode, calls: 0 };
  const f = (async (_url: unknown, init?: RequestInit) => {
    ctl.calls++;
    if (ctl.mode === 'offline') throw new TypeError('Failed to fetch');
    if (ctl.mode === 'expired') return new Response(null, { status: 401 });
    const r = store.sync(OWNER, JSON.parse(String(init!.body)), new Date().toISOString());
    if (ctl.mode === 'lose-reply') throw new TypeError('connection reset'); // server applied it, client never heard
    return r.ok
      ? new Response(JSON.stringify(r.body), { status: 200 })
      : new Response(JSON.stringify({ error: r.error }), { status: r.status });
  }) as typeof fetch;
  return { ctl, fetch: f };
}

async function device(store: ServerStore, name = `dev-${++dbn}`) {
  const db = await openPosDb(name);
  const local = await LocalStore.open(db);
  const net = wire(store);
  const sync = new SyncClient(local, { fetch: net.fetch, setTimer: () => 0, clearTimer: () => {} });
  return { name, local, sync, net };
}

function serverTasks(store: ServerStore) {
  const r = store.exportAll(OWNER, new Date().toISOString());
  if (!r.ok) throw new Error(r.error);
  return r.body.task as { id: string; title: string; status: string }[];
}

describe('offline capture', () => {
  it('survives closing the app and syncs exactly once, even when a reply is lost', async () => {
    const srv = server();
    const a = await device(srv);
    a.net.ctl.mode = 'offline';
    const id = await actions.captureTask(a.local, 'Replace furnace filter\n16x25x1');
    await a.sync.sync();
    expect(a.sync.status.state).toBe('offline');
    expect(filterView(a.local.getSnapshot().tasks, 'inbox').map((t) => t.id)).toEqual([id]);

    // Close and reopen: the capture is still there and still queued.
    a.local.close();
    const reopened = await LocalStore.open(await openPosDb(a.name));
    expect(reopened.getSnapshot().pending).toBe(1);
    expect(reopened.get('task', id)?.rawCapture).toBe('Replace furnace filter\n16x25x1');

    // Back online, but the first reply is lost after the server applied it.
    const net = wire(srv);
    const sync = new SyncClient(reopened, { fetch: net.fetch, setTimer: () => 0, clearTimer: () => {} });
    net.ctl.mode = 'lose-reply';
    await sync.sync();
    expect(reopened.getSnapshot().pending).toBe(1);
    net.ctl.mode = 'ok';
    await sync.sync();
    expect(sync.status.state).toBe('idle');
    expect(reopened.getSnapshot().pending).toBe(0);
    expect(serverTasks(srv)).toHaveLength(1);
    expect(reopened.get('task', id)?.title).toBe('Replace furnace filter');
  });
});

describe('two devices', () => {
  it('different fields merge; the same field shows a conflict and nothing is lost', async () => {
    const srv = server();
    const a = await device(srv);
    const b = await device(srv);
    const id = await actions.captureTask(a.local, 'Paint fence');
    await a.sync.sync();
    await b.sync.sync();
    expect(b.local.get('task', id)?.title).toBe('Paint fence');

    await actions.updateTask(a.local, id, { title: 'Paint fence white', notes: 'two coats' });
    await actions.updateTask(b.local, id, { title: 'Paint fence green', dueDate: '2026-12-15' });
    await a.sync.sync();
    await b.sync.sync();

    const t = b.local.get('task', id)!;
    expect(t).toMatchObject({ title: 'Paint fence white', notes: 'two coats', dueDate: '2026-12-15' });
    const [c] = b.local.getSnapshot().conflicts;
    expect(c).toMatchObject({ field: 'title', serverValue: 'Paint fence white', clientValue: 'Paint fence green' });

    // B keeps its own value; A sees it after syncing and the conflict is closed everywhere.
    await actions.resolveConflict(b.local, c.id, 'mine');
    expect(b.local.getSnapshot().conflicts).toEqual([]);
    await b.sync.sync();
    await a.sync.sync();
    expect(a.local.get('task', id)?.title).toBe('Paint fence green');
    expect(a.local.getSnapshot().conflicts).toEqual([]);
    expect(b.local.getSnapshot().conflicts).toEqual([]);
  });
});

describe('session expiry', () => {
  it('keeps the queue and syncs after sign-in', async () => {
    const srv = server();
    const a = await device(srv);
    a.net.ctl.mode = 'expired';
    await actions.captureTask(a.local, 'Call plumber');
    await a.sync.sync();
    expect(a.sync.status.state).toBe('signed-out');
    expect(a.local.getSnapshot().pending).toBe(1);
    a.net.ctl.mode = 'ok';
    await a.sync.sync();
    expect(a.sync.status.state).toBe('idle');
    expect(serverTasks(srv).map((t) => t.title)).toEqual(['Call plumber']);
  });
});

describe('complete and undo', () => {
  it('undo restores the earlier status and keeps both history events on the server', async () => {
    const srv = server();
    const a = await device(srv);
    const id = await actions.captureTask(a.local, 'Mow lawn');
    await actions.updateTask(a.local, id, { status: 'planned' });
    await actions.completeTask(a.local, id);
    expect(filterView(a.local.getSnapshot().tasks, 'completed').map((t) => t.id)).toEqual([id]);
    await actions.reopenTask(a.local, id, 'undo');
    expect(a.local.get('task', id)).toMatchObject({ status: 'planned', completedAt: null });
    await a.sync.sync();
    const r = srv.exportAll(OWNER, new Date().toISOString());
    if (!r.ok) throw new Error(r.error);
    expect((r.body.task as { status: string }[])[0].status).toBe('planned');
    expect((r.body.task_event as { kind: string }[]).map((e) => e.kind).sort()).toEqual(['completed', 'reopened']);
  });
});

describe('validation and refused edits', () => {
  it('stops bad edits before they are queued', async () => {
    const a = await device(server());
    await expect(actions.captureTask(a.local, '   ')).rejects.toThrow();
    const id = await actions.captureTask(a.local, 'x');
    await expect(actions.updateTask(a.local, id, { dueDate: '12/15/2026' })).rejects.toBeInstanceOf(ValidationError);
    expect(a.local.getSnapshot().pending).toBe(1);
  });

  it('keeps an edit the server refused visible until dismissed, and does not apply it', async () => {
    const a = await device(server());
    const id = await actions.captureTask(a.local, 'Gutters');
    const refuse = (async (_u: unknown, init?: RequestInit) => {
      const body = JSON.parse(String(init!.body));
      return new Response(
        JSON.stringify({
          results: body.mutations.map((m: { mutationId: string }) => ({ mutationId: m.mutationId, status: 'rejected', errors: ['title: is required'] })),
          changes: [],
          seq: 0,
          hasMore: false,
        }),
        { status: 200 },
      );
    }) as typeof fetch;
    const sync = new SyncClient(a.local, { fetch: refuse, setTimer: () => 0, clearTimer: () => {} });
    await sync.sync();
    const snap = a.local.getSnapshot();
    expect(snap.pending).toBe(0);
    expect(snap.rejected).toHaveLength(1);
    expect(snap.rejected[0].errors).toEqual(['title: is required']);
    expect(a.local.get('task', id)).toBeUndefined();
    await a.local.dismissRejected(snap.rejected[0].seq!);
    expect(a.local.getSnapshot().rejected).toEqual([]);
  });
});

describe('device export', () => {
  it('includes synced records and unsynced edits', async () => {
    const srv = server();
    const a = await device(srv);
    const area = await actions.createArea(a.local, 'House');
    await actions.createProject(a.local, 'Garage', area);
    await a.sync.sync();
    await actions.captureTask(a.local, 'Not synced yet');
    const out = a.local.exportData();
    expect(out).toMatchObject({ format: 'personal-os-device-export' });
    expect(out.area).toHaveLength(1);
    expect((out.project as { areaId: string }[])[0].areaId).toBe(area);
    expect(out.task).toHaveLength(1);
    expect(out.unsyncedEdits).toHaveLength(1);
  });
});
