import { useEffect, useRef, useState, type FormEvent } from 'react';
import { completeTask, undoComplete, deleteTask, ENERGY, reopenTask, TASK_STATUSES, updateTask, type Snapshot, type Task } from '../api';
import type { Toast } from './App';
import { energyLabel, statusLabel } from './Status';

type Run = (fn: () => Promise<unknown>, done?: Toast) => Promise<void>;

// Completing goes through the complete button so history is recorded.
const EDITABLE_STATUSES = TASK_STATUSES.filter((s) => s !== 'completed');

interface Form {
  title: string;
  notes: string;
  status: string;
  areaId: string;
  projectId: string;
  energy: string;
  estimatedMinutes: string;
  dueDate: string;
  plannedDate: string;
}

function toForm(t: Task): Form {
  return {
    title: t.title,
    notes: t.notes ?? '',
    status: t.status,
    areaId: t.areaId ?? '',
    projectId: t.projectId ?? '',
    energy: t.energy ?? '',
    estimatedMinutes: t.estimatedMinutes == null ? '' : String(t.estimatedMinutes),
    dueDate: t.dueDate ?? '',
    plannedDate: t.plannedDate ?? '',
  };
}

const orNull = (v: string) => (v.trim() === '' ? null : v);

export function TaskDetail({
  task,
  data,
  run,
  onClose,
  onDeleted,
  onDirtyChange,
}: {
  task: Task;
  data: Snapshot;
  run: Run;
  onClose: () => void;
  onDeleted: (title: string) => void;
  onDirtyChange: (dirty: boolean) => void;
}) {
  const [f, setF] = useState<Form>(() => toForm(task));
  const [saved, setSaved] = useState(false);
  const [baseline, setBaseline] = useState(() => JSON.stringify(toForm(task)));
  const isDirty = JSON.stringify(f) !== baseline;
  useEffect(() => {
    onDirtyChange(isDirty);
  }, [isDirty, onDirtyChange]);
  useEffect(() => {
    if (!isDirty) return;
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [isDirty]);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);
  useEffect(() => {
    setF((current) => ({ ...current, status: task.status }));
    setBaseline((current) => JSON.stringify({ ...JSON.parse(current), status: task.status }));
  }, [task.status]);

  const set = (k: keyof Form) => (e: { target: { value: string } }) => {
    setSaved(false);
    setF({ ...f, [k]: e.target.value });
  };

  const save = async (e: FormEvent) => {
    e.preventDefault();
    const est = f.estimatedMinutes.trim();
    const changed: Record<string, unknown> = {
      title: f.title.trim(),
      notes: orNull(f.notes),
      areaId: orNull(f.areaId),
      projectId: orNull(f.projectId),
      energy: orNull(f.energy),
      estimatedMinutes: est === '' ? null : Number(est),
      dueDate: orNull(f.dueDate),
      plannedDate: orNull(f.plannedDate),
    };
    if (task.status !== 'completed') changed.status = f.status;
    await run(async () => {
      await updateTask(task.id, changed);
      setBaseline(JSON.stringify(f));
      setSaved(true);
    });
  };

  const projects = data.projects.filter((p) => !f.areaId || !p.areaId || p.areaId === f.areaId);
  const history = data.events.filter((e) => e.taskId === task.id).sort((a, b) => b.at.localeCompare(a.at));

  return (
    <section className="detail" aria-labelledby="detail-h">
      <div className="detail-heading row between">
        <h2 id="detail-h" ref={heading} tabIndex={-1}>
          Task details
        </h2>
        <button type="button" onClick={onClose}>
          Back
        </button>
        <button type="submit" form="task-edit" className="primary">Save</button>
      </div>
      <p role="status" className="edit-feedback muted">{saved ? 'Saved' : isDirty ? 'Unsaved edits' : ''}</p>

      {task.status !== 'completed' && (
        <button type="button" className="complete-action" onClick={() => {
          void run(() => completeTask(task.id), { message: `Completed "${task.title}"`, undo: () => undoComplete(task.id) });
        }}>✓ Complete task</button>
      )}

      <form id="task-edit" onSubmit={save} className="fields detail-fields">
        <label>
          Title
          <input value={f.title} onChange={set('title')} required maxLength={500} />
        </label>
        <div className="status-field">
          <label htmlFor="task-status">Status</label>
          {task.status === 'completed' ? (
            <span className="row">
              <span>Completed {task.completedAt ? new Date(task.completedAt).toLocaleString() : ''}</span>
              <button type="button" aria-label="Reopen task" onClick={() => run(() => reopenTask(task.id))}>
                Reopen
              </button>
            </span>
          ) : (
            <select id="task-status" value={f.status} onChange={set('status')}>
              {EDITABLE_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {statusLabel(s)}
                </option>
              ))}
            </select>
          )}
        </div>
        <fieldset className="field-group"><legend>Organization</legend>
        <label>
          Area
          <select value={f.areaId} onChange={set('areaId')}>
            <option value="">None</option>
            {data.areas.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Project
          <select value={f.projectId} onChange={set('projectId')}>
            <option value="">None</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.title}
              </option>
            ))}
          </select>
        </label>
        </fieldset>
        <fieldset className="field-group"><legend>Dates & effort</legend>
        <label>
          Due date
          <input type="date" value={f.dueDate} onChange={set('dueDate')} />
        </label>
        <label>
          Planned date
          <input type="date" value={f.plannedDate} onChange={set('plannedDate')} />
        </label>
        <label>
          Energy
          <select value={f.energy} onChange={set('energy')}>
            <option value="">Not set</option>
            {ENERGY.map((x) => (
              <option key={x} value={x}>
                {energyLabel(x)}
              </option>
            ))}
          </select>
        </label>
        <label>
          Estimate (minutes)
          <input type="number" inputMode="numeric" min={0} step={1} value={f.estimatedMinutes} onChange={set('estimatedMinutes')} />
        </label>
        </fieldset>
        <label>
          Notes
          <textarea rows={4} value={f.notes} onChange={set('notes')} />
        </label>
        {task.rawCapture && task.rawCapture.trim() !== task.title && (
          <div>
            <span className="muted small">Captured as</span>
            <pre className="raw">{task.rawCapture}</pre>
          </div>
        )}
      </form>

      {history.length > 0 && (
        <>
          <h3>History</h3>
          <ul className="history">
            {history.map((e) => (
              <li key={e.id}>
                {new Date(e.at).toLocaleString()}: {e.kind}
                {e.reason ? ` (${e.reason})` : ''}
              </li>
            ))}
          </ul>
        </>
      )}

      <button
        type="button"
        className="danger"
        onClick={() =>
          run(async () => {
            await deleteTask(task.id);
            onDeleted(task.title);
          })
        }
      >
        Delete task
      </button>
    </section>
  );
}
