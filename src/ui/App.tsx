// M1 shell. All data operations stay behind the public API.
import { useCallback, useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import {
  capture,
  completeTask,
  deleteTask,
  dismissRejected,
  errorMessage,
  filterView,
  reopenTask,
  resolveConflict,
  restoreTask,
  signIn,
  syncNow,
  undoComplete,
  useAppState,
  type AppState,
  type Task,
  type TaskView,
} from '../api';
import { Organize } from './Organize';
import { SyncPanel } from './SyncPanel';
import { TaskDetail } from './TaskDetail';
import { Icon } from './Icon';
import { energyLabel, fieldLabel, statusLabel } from './Status';

type Tab = TaskView | 'organize' | 'sync';

const TABS: { id: Tab; label: string }[] = [
  { id: 'inbox', label: 'Inbox' },
  { id: 'open', label: 'All open' },
  { id: 'completed', label: 'Completed' },
  { id: 'organize', label: 'Areas & projects' },
  { id: 'sync', label: 'Sync & export' },
];

const EMPTY: Record<TaskView, string> = {
  inbox: 'Inbox is empty. Anything you capture lands here first.',
  open: 'No open tasks.',
  completed: 'Nothing completed yet.',
};

export interface Toast {
  message: string;
  undo?: () => Promise<unknown>;
}

type Section = 'tasks' | 'organize' | 'sync';
const sectionOf = (tab: Tab): Section => (tab === 'organize' || tab === 'sync' ? tab : 'tasks');

// Where the person is in the app. Stored in history.state so Android Back and
// browser Back move within the app (no router package).
interface Place {
  tab: Tab;
  openId: string | null;
}
interface HistoryEntry {
  pos: Place;
  // True when this entry was pushed by opening a task from the list, so closing
  // the detail can go back one entry instead of adding another.
  fromList?: boolean;
}
const HOME: Place = { tab: 'inbox', openId: null };
const TAB_IDS: Tab[] = ['inbox', 'open', 'completed', 'organize', 'sync'];

function readEntry(state: unknown): HistoryEntry | null {
  const pos = (state as { pos?: Partial<Place> } | null)?.pos;
  if (!pos || !TAB_IDS.includes(pos.tab as Tab)) return null;
  return {
    pos: { tab: pos.tab as Tab, openId: typeof pos.openId === 'string' ? pos.openId : null },
    fromList: (state as HistoryEntry).fromList === true,
  };
}

export function App() {
  const s = useAppState();
  const [place, setPlace] = useState<Place>(() => readEntry(window.history.state)?.pos ?? HOME);
  const { tab, openId } = place;
  const [toast, setToast] = useState<Toast | null>(null);
  const [error, setError] = useState<string | null>(null);
  const dirty = useRef(false);
  const renameDirty = useRef(false);
  const listHeading = useRef<HTMLHeadingElement>(null);
  const placeRef = useRef(place);
  placeRef.current = place;
  const entryRef = useRef<HistoryEntry>({ pos: place });
  const skipConfirm = useRef(false);
  const focusRow = useRef<string | null>(null);

  const leave = () => {
    if (dirty.current && !window.confirm('Discard unsaved task edits?')) return false;
    if (renameDirty.current && !window.confirm('Discard unsaved rename?')) return false;
    dirty.current = false;
    renameDirty.current = false;
    return true;
  };
  const go = (next: Place, mode: 'push' | 'replace', fromList = false) => {
    const entry: HistoryEntry = { pos: next, fromList };
    if (mode === 'push') window.history.pushState(entry, '');
    else window.history.replaceState(entry, '');
    entryRef.current = entry;
    setPlace(next);
  };
  // Leave the detail without asking (already confirmed, or the task is gone).
  const dropDetail = (returnFocus: boolean) => {
    const id = placeRef.current.openId;
    if (!id) return;
    if (returnFocus) focusRow.current = id;
    if (entryRef.current.fromList && entryRef.current.pos.openId === id) {
      skipConfirm.current = true;
      window.history.back();
    } else {
      go({ ...placeRef.current, openId: null }, 'replace');
    }
  };

  // Record the starting place so the first Back after a navigation lands here.
  useEffect(() => {
    const existing = readEntry(window.history.state);
    const entry = existing ?? { pos: placeRef.current };
    window.history.replaceState(entry, '');
    entryRef.current = entry;
  }, []);

  useEffect(() => {
    const onPop = (e: PopStateEvent) => {
      const entry = readEntry(e.state) ?? { pos: HOME };
      const current = placeRef.current;
      if (!skipConfirm.current && !leave()) {
        // Stay put: put back the entry Back just left.
        window.history.pushState(entryRef.current, '');
        return;
      }
      skipConfirm.current = false;
      entryRef.current = entry;
      const next = entry.pos;
      if (current.openId && current.openId !== next.openId) focusRow.current = current.openId;
      if (sectionOf(current.tab) !== sectionOf(next.tab)) window.scrollTo(0, 0);
      setPlace(next);
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  // After the detail closes, put focus back on the row that opened it.
  useEffect(() => {
    const id = focusRow.current;
    if (!id || place.openId === id) return;
    focusRow.current = null;
    const button = document.getElementById(`task-${id}`);
    (button ?? listHeading.current)?.focus();
  }, [place]);

  const navigate = (next: Tab) => {
    if (next === tab && !openId) {
      window.scrollTo(0, 0);
      return;
    }
    if (!leave()) return;
    // Switching section (Tasks / Organize / More) adds a history entry; switching
    // between Inbox, All open and Completed replaces the current one.
    const mode = sectionOf(next) !== sectionOf(tab) ? 'push' : 'replace';
    go({ tab: next, openId: null }, mode);
    window.scrollTo(0, 0);
  };
  const openTask = (id: string) => {
    if (id === openId || !leave()) return;
    // From the list: push, so Back returns to the list. From another open task
    // (side by side on wide screens): replace, so Back still returns to the list.
    if (openId) go({ tab, openId: id }, 'replace', entryRef.current.fromList);
    else go({ tab, openId: id }, 'push', true);
  };
  const closeDetail = () => {
    if (!leave()) return;
    dropDetail(true);
  };
  const onRenameDirty = useCallback((value: boolean) => { renameDirty.current = value; }, []);
  const onTaskDirty = useCallback((value: boolean) => { dirty.current = value; }, []);

  const run = useCallback(async (fn: () => Promise<unknown>, done?: Toast) => {
    try {
      await fn();
      setError(null);
      if (done) setToast(done);
    } catch (e) {
      setError(errorMessage(e));
    }
  }, []);
  const closeToast = useCallback(() => setToast(null), []);

  if (s.phase === 'loading') {
    return (
      <main className="center" aria-busy="true">
        <p>Opening Personal OS…</p>
      </main>
    );
  }
  if (s.phase === 'failed') {
    return (
      <main className="center" role="alert">
        <h1>Personal OS can't open</h1>
        <p>{s.error}</p>
        <button type="button" className="primary" onClick={() => window.location.reload()}>
          Reload
        </button>
      </main>
    );
  }

  const open = openId ? s.data.tasks.find((t) => t.id === openId && !t.deletedAt) : undefined;

  return (
    <div className={`app${open ? ' has-detail' : ''}${toast ? ' has-toast' : ''}`}>
      <a className="skip-link" href="#content">Skip to content</a>
      <header className="bar">
        <span className="brand">Personal OS<span className="brand-dot" aria-hidden="true">.</span></span>
        <SyncBadge s={s} onClick={() => navigate('sync')} />
      </header>

      <div className="notices">
      <Banners s={s} run={run} />
      {error && (
        <div className="banner error banner-action" role="alert">
          <p>{error}</p>
          <button type="button" onClick={() => setError(null)}>
            Dismiss
          </button>
        </div>
      )}
      </div>

      <nav className="primary-nav" aria-label="Main navigation">
        <button type="button" aria-current={tab !== 'organize' && tab !== 'sync' ? 'page' : undefined} onClick={() => navigate('inbox')}><Icon name="tasks" />Tasks</button>
        <button type="button" aria-current={tab === 'organize' ? 'page' : undefined} onClick={() => navigate('organize')}><Icon name="organize" />Organize</button>
        <button type="button" aria-current={tab === 'sync' ? 'page' : undefined} onClick={() => navigate('sync')}><Icon name="more" />More</button>
      </nav>

      <main id="content" className={open ? 'workspace split' : 'workspace'} tabIndex={-1}>
        <div className="overview">
        {tab === 'organize' ? (
          <Organize data={s.data} run={run} onDirtyChange={onRenameDirty} />
        ) : tab === 'sync' ? (
          <SyncPanel s={s} />
        ) : (
          <>
            <div className="page-heading"><p className="eyebrow">A little less to remember</p><h1 ref={listHeading} tabIndex={-1}>Tasks</h1></div>
            <nav className="tabs" aria-label="Task views">
              {TABS.filter((t) => t.id !== 'organize' && t.id !== 'sync').map((t) => (
                <button key={t.id} type="button" aria-current={tab === t.id ? 'page' : undefined} onClick={() => navigate(t.id)}>
                  {t.label}{t.id === 'inbox' && <span className="count">{filterView(s.data.tasks, 'inbox').length}</span>}
                </button>
              ))}
            </nav>
            <TaskList view={tab} s={s} run={run} onOpen={openTask} />
          </>
        )}
        </div>
        {open && (
          <TaskDetail
            key={open.id}
            task={open}
            data={s.data}
            run={run}
            onClose={closeDetail}
            onDirtyChange={onTaskDirty}
            onDeleted={(title) => {
              dirty.current = false;
              dropDetail(false);
              setToast({ message: `Deleted "${title}"`, undo: () => restoreTask(open.id) });
            }}
          />
        )}
      </main>
      <Capture run={run} />

      {toast && <ToastBar toast={toast} onClose={closeToast} run={run} />}
    </div>
  );
}

function SyncBadge({ s, onClick }: { s: AppState; onClick: () => void }) {
  const pending = s.data.pending;
  let text: string;
  switch (s.sync.state) {
    case 'syncing':
      text = 'Syncing…';
      break;
    case 'offline':
      text = pending ? `Offline · ${pending} to sync` : 'Offline';
      break;
    case 'signed-out':
      text = pending ? `Signed out · ${pending} to sync` : 'Signed out';
      break;
    case 'forbidden':
      text = pending ? `No access · ${pending} to sync` : 'No access';
      break;
    case 'error':
      text = pending ? `Sync problem · ${pending} to sync` : 'Sync problem';
      break;
    default:
      text = !s.online ? (pending ? `Offline · ${pending} to sync` : 'Offline') : pending ? `${pending} to sync` : 'Synced';
  }
  return (
    <button type="button" className="badge" onClick={onClick} aria-label={`Sync status: ${text}. Open sync details`}>
      {text}
    </button>
  );
}

function Banners({ s, run }: { s: AppState; run: (fn: () => Promise<unknown>, done?: Toast) => Promise<void> }) {
  const { state, error } = s.sync;
  return (
    <>
      {state === 'signed-out' && (
        <div className="banner warn banner-action" role="alert">
          <p>{error}</p>
          <button type="button" className="primary" onClick={signIn}>
            Sign in
          </button>
        </div>
      )}
      {state === 'forbidden' && (
        <p className="banner error" role="alert">
          {error}
        </p>
      )}
      {(state === 'offline' || (!s.online && state === 'idle')) && (
        <p className="banner" role="status">
          Offline. You can keep working; changes sync when you reconnect.
        </p>
      )}
      {state === 'error' && (
        <div className="banner error banner-action" role="alert">
          <p>{error}</p>
          <button type="button" onClick={syncNow}>
            Retry now
          </button>
        </div>
      )}
      {s.data.conflicts.map((c) => {
        const shown = (v: unknown) => showValue(c.field, v, s);
        return (
          <div key={c.id} className="banner warn" role="group" aria-label="Edit conflict">
            <p>
              <strong>Edited on two devices:</strong> {recordName(c.entity, c.recordId, s) ?? 'a record'}, {fieldLabel(c.field)}.
            </p>
            <p>
              Saved: <q>{shown(c.serverValue)}</q>
              <br />
              This device: <q>{shown(c.clientValue)}</q>
            </p>
            <div className="row">
              <button type="button" onClick={() => run(() => resolveConflict(c.id, 'saved'))}>
                Keep saved
              </button>
              <button type="button" onClick={() => run(() => resolveConflict(c.id, 'mine'))}>
                Use this device's
              </button>
            </div>
          </div>
        );
      })}
      {s.data.rejected.map((r) => (
        <div key={r.seq} className="banner error" role="alert">
          <p>
            <strong>A change was not saved</strong> ({r.mutation.entity}): {(r.errors ?? []).join('; ')}
          </p>
          <button type="button" onClick={() => run(() => dismissRejected(r.seq!))}>
            Dismiss
          </button>
        </div>
      ))}
    </>
  );
}

function recordName(entity: string, id: string, s: AppState): string | null {
  if (entity === 'task') {
    const t = s.data.tasks.find((x) => x.id === id);
    return t ? `"${t.title}"` : null;
  }
  if (entity === 'area') {
    const a = s.data.areas.find((x) => x.id === id);
    return a ? `area "${a.name}"` : null;
  }
  if (entity === 'project') {
    const p = s.data.projects.find((x) => x.id === id);
    return p ? `project "${p.title}"` : null;
  }
  return null;
}

// Conflict values in the words the person sees elsewhere in the app.
function showValue(field: string, v: unknown, s: AppState): string {
  if (typeof v === 'string' && v !== '') {
    if (field === 'status') return statusLabel(v);
    if (field === 'energy') return energyLabel(v);
    if (field === 'areaId') return s.data.areas.find((a) => a.id === v)?.name ?? show(v);
    if (field === 'projectId') return s.data.projects.find((p) => p.id === v)?.title ?? show(v);
  }
  return show(v);
}

function show(v: unknown): string {
  if (v === null || v === undefined || v === '') return '(empty)';
  return typeof v === 'string' ? v : JSON.stringify(v);
}

function Capture({ run }: { run: (fn: () => Promise<unknown>, done?: Toast) => Promise<void> }) {
  const [text, setText] = useState('');
  const [saving, setSaving] = useState(false);
  const submitting = useRef(false);
  const ref = useRef<HTMLTextAreaElement>(null);

  const submit = async (e?: FormEvent) => {
    e?.preventDefault();
    if (!text.trim() || submitting.current) return;
    submitting.current = true;
    setSaving(true);
    const raw = text;
    let id = '';
    await run(
      async () => {
        id = await capture(raw);
        setText('');
      },
      { message: 'Added to Inbox', undo: () => deleteTask(id) },
    );
    submitting.current = false;
    setSaving(false);
    ref.current?.focus();
  };

  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      void submit();
    }
  };

  return (
    <form className="capture" onSubmit={submit}>
      <label htmlFor="capture">Get it out of your head</label>
      <div className="row">
        <textarea
          id="capture"
          ref={ref}
          rows={1}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={onKey}
          placeholder="What needs doing?"
          aria-describedby="capture-hint"
          readOnly={saving}
          autoComplete="off"
        />
        <button type="submit" className="primary" disabled={!text.trim() || saving}>
          <Icon name="plus" />{saving ? 'Adding…' : 'Add'}
        </button>
      </div>
      <span id="capture-hint" className="capture-hint">Enter to add · Shift+Enter for a new line</span>
    </form>
  );
}

function TaskList({
  view,
  s,
  run,
  onOpen,
}: {
  view: TaskView;
  s: AppState;
  run: (fn: () => Promise<unknown>, done?: Toast) => Promise<void>;
  onOpen: (id: string) => void;
}) {
  const tasks = filterView(s.data.tasks, view);
  if (!tasks.length) return <p className="empty">{EMPTY[view]}</p>;
  return (
    <ul className="tasks" aria-label={TABS.find((t) => t.id === view)?.label}>
      {tasks.map((t) => (
        <TaskRow key={t.id} t={t} s={s} run={run} onOpen={onOpen} />
      ))}
    </ul>
  );
}

function TaskRow({
  t,
  s,
  run,
  onOpen,
}: {
  t: Task;
  s: AppState;
  run: (fn: () => Promise<unknown>, done?: Toast) => Promise<void>;
  onOpen: (id: string) => void;
}) {
  const done = t.status === 'completed';
  const area = s.data.areas.find((a) => a.id === t.areaId)?.name;
  const project = s.data.projects.find((p) => p.id === t.projectId)?.title;
  const meta = [statusLabel(t.status), area, project, t.dueDate && `Due ${t.dueDate}`].filter(Boolean).join(' · ');
  return (
    <li className="task">
      {done ? (
        <button type="button" className="check done" aria-label={`Reopen "${t.title}"`} onClick={() => run(() => reopenTask(t.id))}>
          ✓
        </button>
      ) : (
        <button
          type="button"
          className="check"
          aria-label={`Complete "${t.title}"`}
          onClick={() => run(() => completeTask(t.id), { message: `Completed "${t.title}"`, undo: () => undoComplete(t.id) })}
        >
          ○
        </button>
      )}
      <button id={`task-${t.id}`} type="button" className="title" onClick={() => onOpen(t.id)}>
        <span className={done ? 'struck' : undefined}>{t.title}</span>
        <span className="muted small">{meta}</span>
      </button>
    </li>
  );
}

const TOAST_MS = 6000;

function ToastBar({
  toast,
  onClose,
  run,
}: {
  toast: Toast;
  onClose: () => void;
  run: (fn: () => Promise<unknown>, done?: Toast) => Promise<void>;
}) {
  useEffect(() => {
    const t = setTimeout(onClose, TOAST_MS);
    return () => clearTimeout(t);
  }, [toast, onClose]);
  return (
    <div className="toast" role="status">
      <span>{toast.message}</span>
      {toast.undo && (
        <button
          type="button"
          onClick={() => {
            const undo = toast.undo!;
            onClose();
            void run(undo);
          }}
        >
          Undo
        </button>
      )}
      <button type="button" aria-label="Close message" onClick={onClose}>
        ✕
      </button>
    </div>
  );
}
