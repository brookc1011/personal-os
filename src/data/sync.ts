// Sync client: pushes queued edits and pulls server changes through POST /api/sync.
// Nothing here ever drops a queued edit. Offline, signed out or server errors all
// leave the queue as it is and retry later.
import { MAX_MUTATIONS_PER_SYNC, type SyncResponse } from '../domain/sync';
import type { LocalStore } from './local';

export type SyncState = 'idle' | 'syncing' | 'offline' | 'signed-out' | 'forbidden' | 'error';

export interface SyncStatus {
  state: SyncState;
  lastSyncedAt: string | null;
  error: string | null;
}

export interface SyncOptions {
  fetch?: typeof fetch;
  url?: string;
  isOnline?: () => boolean;
  /** Runs one sync cycle at a time across tabs (navigator.locks in the browser). */
  lock?: (fn: () => Promise<void>) => Promise<void>;
  onStatus?: () => void;
  /** Retry delays; tests pass zero-length timers. */
  setTimer?: (fn: () => void, ms: number) => unknown;
  clearTimer?: (t: unknown) => void;
}

const MAX_PAGES_PER_RUN = 50;
const MAX_BACKOFF_MS = 5 * 60 * 1000;

function looksLikeSyncResponse(x: unknown): x is SyncResponse {
  const r = x as SyncResponse;
  return !!r && Array.isArray(r.results) && Array.isArray(r.changes) && typeof r.seq === 'number' && typeof r.hasMore === 'boolean';
}

export class SyncClient {
  status: SyncStatus = { state: 'idle', lastSyncedAt: null, error: null };
  private running: Promise<void> | null = null;
  private again = false;
  private failures = 0;
  private retryTimer: unknown = null;
  private readonly doFetch: typeof fetch;
  private readonly url: string;

  constructor(
    private store: LocalStore,
    private opts: SyncOptions = {},
  ) {
    this.doFetch = opts.fetch ?? ((input, init) => fetch(input, init));
    this.url = opts.url ?? '/api/sync';
  }

  /** Starts a sync, or marks one to follow the sync already running. */
  sync(): Promise<void> {
    if (this.running) {
      this.again = true;
      return this.running;
    }
    this.running = (async () => {
      try {
        do {
          this.again = false;
          const cycle = () => this.cycle();
          await (this.opts.lock ? this.opts.lock(cycle) : cycle());
        } while (this.again && this.status.state === 'idle');
      } finally {
        this.running = null;
      }
    })();
    return this.running;
  }

  stop(): void {
    if (this.retryTimer !== null) (this.opts.clearTimer ?? clearTimeout)(this.retryTimer as ReturnType<typeof setTimeout>);
    this.retryTimer = null;
  }

  private set(state: SyncState, error: string | null = null): void {
    this.status = { ...this.status, state, error };
    if (state === 'idle') this.status.lastSyncedAt = this.store.now();
    this.opts.onStatus?.();
  }

  private fail(state: SyncState, error: string): void {
    this.failures++;
    this.set(state, error);
    const delay = Math.min(1000 * 2 ** this.failures, MAX_BACKOFF_MS);
    this.stop();
    this.retryTimer = (this.opts.setTimer ?? setTimeout)(() => {
      this.retryTimer = null;
      void this.sync();
    }, delay);
  }

  private async cycle(): Promise<void> {
    if (this.opts.isOnline && !this.opts.isOnline()) {
      this.set('offline', 'No connection. Changes are saved on this device.');
      return;
    }
    this.set('syncing');
    for (let page = 0; page < MAX_PAGES_PER_RUN; page++) {
      const batch = this.store.pendingBatch(MAX_MUTATIONS_PER_SYNC);
      let res: Response;
      try {
        res = await this.doFetch(this.url, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ deviceId: this.store.deviceId, since: this.store.cursor, mutations: batch.map((e) => e.mutation) }),
          // Cloudflare Access answers an expired session with a redirect to its login page.
          // Do not follow it: treat it as signed out and keep the queue.
          redirect: 'manual',
          credentials: 'same-origin',
          cache: 'no-store',
        });
      } catch {
        this.fail('offline', 'Could not reach the server. Changes are saved on this device.');
        return;
      }
      if (res.type === 'opaqueredirect' || res.status === 401 || (res.status >= 300 && res.status < 400)) {
        // No timed retry: sign-in needs the person. Sync resumes on focus, reconnect or sign-in.
        this.set('signed-out', 'Your sign-in has expired. Changes are saved on this device.');
        return;
      }
      if (res.status === 403) {
        this.set('forbidden', 'This account does not have access to this workspace.');
        return;
      }
      if (!res.ok) {
        this.fail('error', `The server returned an error (${res.status}). Changes are saved on this device.`);
        return;
      }
      let body: unknown;
      try {
        body = await res.json();
      } catch {
        body = null;
      }
      if (!looksLikeSyncResponse(body)) {
        this.fail('error', 'The server sent an unexpected reply. Changes are saved on this device.');
        return;
      }
      await this.store.applySyncResponse(batch, body);
      if (!body.hasMore && this.store.pendingBatch(1).length === 0) break;
    }
    this.failures = 0;
    this.stop();
    this.set('idle');
  }
}
