import { useEffect, useRef, useState, type FormEvent } from 'react';
import { deleteTask, ENERGY, reopenTask, TASK_STATUSES, updateTask, type Snapshot, type Task } from '../api';
import type { Toast } from './App';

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
}: {
  task: Task;
  data: Snapshot;
  run: Run;
  onClose: () => void;
  onDeleted: (title: string) => void;
}) {
  const [f, setF] = useState<Form>(() => toForm(task));
  const [saved, setSaved] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);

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
      setSaved(true);
    });
  };

  const projects = data.projects.filter((p) => !f.areaId || !p.areaId || p.areaId === f.areaId);
  const history = data.events.filter((e) => e.taskId === task.id).sort((a, b) => b.at.localeCompare(a.at));

  return (
    <section className="detail" aria-labelledby="detail-h">
      <div className="row between">
        <h2 id="detail-h" ref={heading} tabIndex={-1}>
          Task
        </h2>
        <button type="button" onClick={onClose}>
          Back
        </button>
      </div>

      <form onSubmit={save} className="fields">
        <label>
          Title
          <input value={f.title} onChange={set('title')} required maxLength={500} />
        </label>
        <label>
          Status
          {task.status === 'completed' ? (
            <span className="row">
              <span>Completed {task.completedAt ? new Date(task.completedAt).toLocaleString() : ''}</span>
              <button type="button" onClick={() => run(() => reopenTask(task.id))}>
                Reopen
              </button>
            </span>
          ) : (
            <select value={f.status} onChange={set('status')}>
              {EDITABLE_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s.replace('_', ' ')}
                </option>
              ))}
            </select>
          )}
        </label>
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
                {x}
              </option>
            ))}
          </select>
        </label>
        <label>
          Estimate (minutes)
          <input type="number" inputMode="numeric" min={0} step={1} value={f.estimatedMinutes} onChange={set('estimatedMinutes')} />
        </label>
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
        <div className="row">
          <button type="submit" className="primary">
            Save
          </button>
          <span role="status" className="muted">
            {saved ? 'Saved' : ''}
          </span>
        </div>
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
