import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { createArea, createProject, deleteArea, deleteProject, updateArea, updateProject, type Snapshot } from '../api';
import type { Toast } from './App';

type Run = (fn: () => Promise<unknown>, done?: Toast) => Promise<void>;

export function Organize({ data, run, onDirtyChange }: { data: Snapshot; run: Run; onDirtyChange: (dirty: boolean) => void }) {
  // Rename drafts in progress, by record id. App asks before leaving while any exist.
  const drafts = useRef(new Set<string>());
  const markDraft = useCallback(
    (id: string, dirty: boolean) => {
      if (dirty) drafts.current.add(id);
      else drafts.current.delete(id);
      onDirtyChange(drafts.current.size > 0);
    },
    [onDirtyChange],
  );
  const [areaName, setAreaName] = useState('');
  const [projectTitle, setProjectTitle] = useState('');
  const [projectArea, setProjectArea] = useState('');

  const addArea = (e: FormEvent) => {
    e.preventDefault();
    if (!areaName.trim()) return;
    void run(async () => {
      await createArea(areaName);
      setAreaName('');
    });
  };
  const addProject = (e: FormEvent) => {
    e.preventDefault();
    if (!projectTitle.trim()) return;
    void run(async () => {
      await createProject(projectTitle, projectArea || null);
      setProjectTitle('');
    });
  };

  const openCount = (pred: (t: { areaId?: string | null; projectId?: string | null }) => boolean) =>
    data.tasks.filter((t) => !t.deletedAt && t.status !== 'completed' && t.status !== 'cancelled' && pred(t)).length;

  return (
    <div className="organize">
      <div className="page-heading"><p className="eyebrow">Give things a place</p><h1>Areas & projects</h1><p className="muted">Deleting an area or project keeps its tasks in your task views, with their other details intact.</p></div>
      <section aria-labelledby="areas-h">
        <h2 id="areas-h">Areas</h2>
        {data.areas.length === 0 ? (
          <p className="empty">No areas yet. Areas are the parts of life you look after, like House, Car or Health.</p>
        ) : (
          <ul className="plain">
            {data.areas.map((a) => (
              <EditableRow
                key={a.id}
                id={a.id}
                onDraft={markDraft}
                label="Area name"
                value={a.name}
                note={`${openCount((t) => t.areaId === a.id)} open`}
                onSave={(v) => run(() => updateArea(a.id, { name: v }))}
                onDelete={() => run(() => deleteArea(a.id), { message: `Deleted area "${a.name}"`, undo: () => updateArea(a.id, { deletedAt: null }) })}
              />
            ))}
          </ul>
        )}
        <form className="row" onSubmit={addArea}>
          <label className="grow">
            New area
            <input value={areaName} onChange={(e) => setAreaName(e.target.value)} maxLength={200} />
          </label>
          <button type="submit" disabled={!areaName.trim()}>
            Add area
          </button>
        </form>
      </section>

      <section aria-labelledby="projects-h">
        <h2 id="projects-h">Projects</h2>
        {data.projects.length === 0 ? (
          <p className="empty">No projects yet. A project is an outcome that takes more than one task.</p>
        ) : (
          <ul className="plain">
            {data.projects.map((p) => (
              <EditableRow
                key={p.id}
                id={p.id}
                onDraft={markDraft}
                label="Project title"
                value={p.title}
                note={[data.areas.find((a) => a.id === p.areaId)?.name, `${openCount((t) => t.projectId === p.id)} open`].filter(Boolean).join(' · ')}
                onSave={(v) => run(() => updateProject(p.id, { title: v }))}
                onDelete={() =>
                  run(() => deleteProject(p.id), { message: `Deleted project "${p.title}"`, undo: () => updateProject(p.id, { deletedAt: null }) })
                }
              />
            ))}
          </ul>
        )}
        <form className="fields" onSubmit={addProject}>
          <label>
            New project
            <input value={projectTitle} onChange={(e) => setProjectTitle(e.target.value)} maxLength={300} />
          </label>
          <label>
            In area
            <select value={projectArea} onChange={(e) => setProjectArea(e.target.value)}>
              <option value="">None</option>
              {data.areas.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
          </label>
          <button type="submit" disabled={!projectTitle.trim()}>
            Add project
          </button>
        </form>
      </section>
    </div>
  );
}

function EditableRow({
  id,
  onDraft,
  label,
  value,
  note,
  onSave,
  onDelete,
}: {
  id: string;
  onDraft: (id: string, dirty: boolean) => void;
  label: string;
  value: string;
  note: string;
  onSave: (v: string) => Promise<void>;
  onDelete: () => Promise<void>;
}) {
  const [editing, setEditing] = useState(false);
  const [v, setV] = useState(value);
  const dirty = editing && v.trim() !== value;
  useEffect(() => {
    onDraft(id, dirty);
    return () => onDraft(id, false);
  }, [id, dirty, onDraft]);
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);
  if (editing) {
    return (
      <li>
        <form
          className="row"
          onSubmit={async (e) => {
            e.preventDefault();
            if (!v.trim()) return;
            await onSave(v.trim());
            setEditing(false);
          }}
        >
          <label className="grow">
            {label}
            <input value={v} onChange={(e) => setV(e.target.value)} autoFocus />
          </label>
          <button type="submit" className="primary">
            Save
          </button>
          <button type="button" onClick={() => setEditing(false)}>
            Cancel
          </button>
        </form>
      </li>
    );
  }
  return (
    <li className="row between">
      <span>
        {value} <span className="muted small">{note}</span>
      </span>
      <span className="row">
        <button
          type="button"
          onClick={() => {
            setV(value);
            setEditing(true);
          }}
          aria-label={`Rename ${value}`}
        >
          Rename
        </button>
        <button type="button" onClick={() => void onDelete()} aria-label={`Delete ${value}`}>
          Delete
        </button>
      </span>
    </li>
  );
}
