// The only module the UI imports. Everything below it (domain rules, storage, sync)
// can change without touching the UI, and the UI can be restyled without touching it.
import { useSyncExternalStore } from 'react';
import * as A from './data/actions';
import { openPosDb } from './data/db';
import { EMPTY_SNAPSHOT, LocalStore, ValidationError, type Snapshot } from './data/local';
import { SyncClient, type SyncStatus } from './data/sync';
import type { Fields } from './domain/sync';

export type { QueueEntry } from './data/db';
export type { Snapshot } from './data/local';
export type { SyncState, SyncStatus } from './data/sync';
export type { Area, Conflict, Project, Task, TaskEvent, TaskView } from './domain/tasks';
export { ENERGY, TASK_STATUSES, type TaskStatus } from './domain/schema';
export { filterView, isOpen } from './domain/tasks';

export interface AppState {
  phase: 'loading' | 'ready' | 'failed';
  error: string | null;
  data: Snapshot;
  sync: SyncStatus;
  online: boolean;
}

const SYNC_DEBOUNCE_MS = 400;
const SYNC_INTERVAL_MS = 60_000;

let store: LocalStore | null = null;
let client: SyncClient | null = null;
let phase: AppState['phase'] = 'loading';
let failure: string | null = null;
let state: AppState = build();
const listeners = new Set<() => void>();
let debounce: ReturnType<typeof setTimeout> | null = null;

function online(): boolean {
  return typeof navigator === 'undefined' ? true : navigator.onLine;
}

function build(): AppState {
  return {
    phase,
    error: failure,
    data: store?.getSnapshot() ?? EMPTY_SNAPSHOT,
    sync: client?.status ?? { state: 'idle', lastSyncedAt: null, error: null },
    online: online(),
  };
}

function notify(): void {
  state = build();
  for (const fn of listeners) fn();
}

function fail(message: string): void {
  phase = 'failed';
  failure = message;
  notify();
}

/** Opens the device database and starts syncing. Call once at startup. */
export async function start(): Promise<void> {
  if (store) return;
  try {
    const db = await openPosDb(undefined, () => {
      store?.close();
      fail('A newer version of Personal OS was opened in another tab. Reload this page to continue.');
    });
    store = await LocalStore.open(db, { channelName: 'personal-os' });
  } catch (e) {
    fail(
      `This device's storage could not be opened, so Personal OS can't run here. ` +
        `Private browsing or blocked site data can cause this. (${e instanceof Error ? e.message : String(e)})`,
    );
    return;
  }
  const locks = typeof navigator !== 'undefined' ? navigator.locks : undefined;
  client = new SyncClient(store, {
    isOnline: online,
    onStatus: notify,
    lock: locks ? (fn) => locks.request('personal-os-sync', fn) : undefined,
  });
  store.subscribe(notify);
  phase = 'ready';
  notify();

  window.addEventListener('online', () => {
    notify();
    syncNow();
  });
  window.addEventListener('offline', notify);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') syncNow();
  });
  setInterval(() => {
    if (document.visibilityState === 'visible') syncNow();
  }, SYNC_INTERVAL_MS);
  syncNow();
}

function subscribe(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function useAppState(): AppState {
  return useSyncExternalStore(subscribe, () => state);
}

export function syncNow(): void {
  void client?.sync();
}

function syncSoon(): void {
  if (debounce) clearTimeout(debounce);
  debounce = setTimeout(syncNow, SYNC_DEBOUNCE_MS);
}

function s(): LocalStore {
  if (!store) throw new Error('Personal OS has not started yet');
  return store;
}

async function act<T>(fn: (st: LocalStore) => Promise<T>): Promise<T> {
  const out = await fn(s());
  syncSoon();
  return out;
}

/** Plain-language message for an error thrown by an action. */
export function errorMessage(e: unknown): string {
  if (e instanceof ValidationError) return `Not saved: ${e.errors.join('; ')}`;
  return e instanceof Error ? e.message : String(e);
}

// ---- actions ----
export const capture = (raw: string) => act((st) => A.captureTask(st, raw));
export const updateTask = (id: string, changed: Fields) => act((st) => A.updateTask(st, id, changed));
export const completeTask = (id: string) => act((st) => A.completeTask(st, id));
export const undoComplete = (id: string) => act((st) => A.reopenTask(st, id, 'undo'));
export const reopenTask = (id: string) => act((st) => A.reopenTask(st, id, 'reopen'));
export const deleteTask = (id: string) => act((st) => A.deleteTask(st, id));
export const restoreTask = (id: string) => act((st) => A.restoreTask(st, id));
export const createArea = (name: string) => act((st) => A.createArea(st, name));
export const updateArea = (id: string, changed: Fields) => act((st) => A.updateArea(st, id, changed));
export const deleteArea = (id: string) => act((st) => A.updateArea(st, id, { deletedAt: st.now() }));
export const createProject = (title: string, areaId: string | null) => act((st) => A.createProject(st, title, areaId));
export const updateProject = (id: string, changed: Fields) => act((st) => A.updateProject(st, id, changed));
export const deleteProject = (id: string) => act((st) => A.updateProject(st, id, { deletedAt: st.now() }));
export const resolveConflict = (id: string, keep: 'saved' | 'mine') => act((st) => A.resolveConflict(st, id, keep));
export const dismissRejected = (seq: number) => s().dismissRejected(seq);

/** Sends the person to sign in again. /api/* bypasses the service worker, so Access can show its login. */
export function signIn(): void {
  window.location.assign('/api/signin');
}

export function deviceId(): string {
  return store?.deviceId ?? '';
}

/** Downloads everything on this device, unsynced edits included, as a JSON file. */
export function exportThisDevice(): void {
  const data = s().exportData();
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `personal-os-device-${new Date().toISOString().slice(0, 10)}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** The server's full export of the workspace (requires being signed in). */
export const SERVER_EXPORT_URL = '/api/export';
