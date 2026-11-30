// Functional M1 UI. Deliberately plain: ChatGPT owns the visual design later.
// Imports only from ../api.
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

export function App() {
  const s = useAppState();
  const [tab, setTab] = useState<Tab>('inbox');
  const [openId, setOpenId] = useState<string | null>(null);
  const [toast, setToast] = useState<Toast | null>(null);
  const [error, setError] = useState<string | null>(null);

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
    <div className="app">
      <header className="bar">
        <h1>Personal OS</h1>
        <SyncBadge s={s} onClick={() => setTab('sync')} />
      </header>

      <Banners s={s} run={run} />
      {error && (
        <p className="banner error" role="alert">
          {error}{' '}
          <button type="button" onClick={() => setError(null)}>
            Dismiss
          </button>
        </p>
      )}

      <Capture run={run} />

      <nav className="tabs" aria-label="Views">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            aria-current={tab === t.id ? 'page' : undefined}
            onClick={() => {
              setTab(t.id);
              setOpenId(null);
            }}
          >
            {t.label}
            {t.id === 'inbox' && ` (${filterView(s.data.tasks, 'inbox').length})`}
          </button>
        ))}
      </nav>

      <main>
        {open ? (
          <TaskDetail
            key={open.id}
            task={open}
            data={s.data}
            run={run}
            onClose={() => setOpenId(null)}
            onDeleted={(title) => {
              setOpenId(null);
              setToast({ message: `Deleted "${title}"`, undo: () => restoreTask(open.id) });
            }}
          />
        ) : tab === 'organize' ? (
          <Organize data={s.data} run={run} />
        ) : tab === 'sync' ? (
          <SyncPanel s={s} />
        ) : (
          <TaskList view={tab} s={s} run={run} onOpen={setOpenId} />
        )}
      </main>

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
      text = 'Signed out';
      break;
    case 'forbidden':
      text = 'No access';
      break;
    case 'error':
      text = 'Sync problem';
      break;
    default:
      text = !s.online ? 'Offline' : pending ? `${pending} to sync` : 'Synced';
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
        <p className="banner warn" role="alert">
          {error}{' '}
          <button type="button" className="primary" onClick={signIn}>
            Sign in
          </button>
        </p>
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
        <p className="banner error" role="alert">
          {error}{' '}
          <button type="button" onClick={syncNow}>
            Retry now
          </button>
        </p>
      )}
      {s.data.conflicts.map((c) => {
        const task = s.data.tasks.find((t) => t.id === c.recordId);
        return (
          <div key={c.id} className="banner warn" role="group" aria-label="Edit conflict">
            <p>
              <strong>Edited on two devices:</strong> {task ? `"${task.title}"` : 'a record'}, field <em>{c.field}</em>.
            </p>
            <p>
              Saved: <q>{show(c.serverValue)}</q>
              <br />
              This device: <q>{show(c.clientValue)}</q>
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

function show(v: unknown): string {
  if (v === null || v === undefined || v === '') return '(empty)';
  return typeof v === 'string' ? v : JSON.stringify(v);
}

function Capture({ run }: { run: (fn: () => Promise<unknown>, done?: Toast) => Promise<void> }) {
  const [text, setText] = useState('');
  const ref = useRef<HTMLTextAreaElement>(null);

  const submit = async (e?: FormEvent) => {
    e?.preventDefault();
    if (!text.trim()) return;
    const raw = text;
    let id = '';
    await run(
      async () => {
        id = await capture(raw);
        setText('');
      },
      { message: 'Added to Inbox', undo: () => deleteTask(id) },
    );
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
      <label htmlFor="capture">Capture</label>
      <div className="row">
        <textarea
          id="capture"
          ref={ref}
          rows={2}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={onKey}
          placeholder="What needs doing? (Enter to add, Shift+Enter for a new line)"
          autoComplete="off"
        />
        <button type="submit" className="primary" disabled={!text.trim()}>
          Add
        </button>
      </div>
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
  const meta = [t.status.replace('_', ' '), area, project, t.dueDate && `due ${t.dueDate}`].filter(Boolean).join(' · ');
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
      <button type="button" className="title" onClick={() => onOpen(t.id)}>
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
