import { deviceId, exportThisDevice, SERVER_EXPORT_URL, syncNow, type AppState } from '../api';

const STATE_TEXT: Record<AppState['sync']['state'], string> = {
  idle: 'Up to date',
  syncing: 'Syncing',
  offline: 'Offline',
  'signed-out': 'Signed out',
  forbidden: 'No access',
  error: 'Sync problem',
};

export function SyncPanel({ s }: { s: AppState }) {
  return (
    <section aria-labelledby="sync-h" className="fields sync-panel">
      <div className="page-heading"><p className="eyebrow">Across your devices</p><h1 id="sync-h">Sync & export</h1><p className="muted">Check your connection or keep a copy of your tasks.</p></div>
      <dl className="facts">
        <dt>Status</dt>
        <dd>{STATE_TEXT[s.sync.state]}</dd>
        <dt>Connection</dt>
        <dd>{s.online ? 'Online' : 'Offline'}</dd>
        <dt>Changes waiting to sync</dt>
        <dd>{s.data.pending}</dd>
        <dt>Last synced</dt>
        <dd>{s.sync.lastSyncedAt ? new Date(s.sync.lastSyncedAt).toLocaleString() : 'Not yet on this device'}</dd>
        {s.sync.error && (
          <>
            <dt>Detail</dt>
            <dd>{s.sync.error}</dd>
          </>
        )}
        <dt>This device</dt>
        <dd className="small">{deviceId()}</dd>
      </dl>
      <button type="button" className="primary" onClick={syncNow} disabled={s.sync.state === 'syncing'}>
        Sync now
      </button>

      <h3>Export</h3>
      <p className="muted">A JSON file with every area, project, task and history entry. Keep one as a backup.</p>
      <button type="button" onClick={exportThisDevice}>
        Export from this device (includes unsynced changes)
      </button>
      <a className="button" href={SERVER_EXPORT_URL} download>
        Download server export
      </a>
    </section>
  );
}
