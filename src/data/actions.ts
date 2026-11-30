// What the app can do, as edits queued on the LocalStore. Each action is one
// atomic set of edits (for example a completion and its history event).
import { isEntity } from '../domain/schema';
import type { Fields } from '../domain/sync';
import { sameValue } from '../domain/sync';
import { captureFields, completeTransition, reopenTransition, type Task } from '../domain/tasks';
import type { LocalStore } from './local';

function task(s: LocalStore, id: string): Task {
  const t = s.get('task', id);
  if (!t) throw new Error('Task not found');
  return t as unknown as Task;
}

/** Only the fields that actually differ, so a save does not touch untouched fields. */
function diff(current: Fields, changed: Fields): Fields {
  const out: Fields = {};
  for (const [k, v] of Object.entries(changed)) if (!sameValue(current[k], v)) out[k] = v;
  return out;
}

export async function captureTask(s: LocalStore, raw: string): Promise<string> {
  const id = s.newId();
  await s.mutate([{ entity: 'task', id, changed: captureFields(raw, s.now()) }]);
  return id;
}

export async function updateTask(s: LocalStore, id: string, changed: Fields): Promise<void> {
  const d = diff(task(s, id) as unknown as Fields, changed);
  if (Object.keys(d).length) await s.mutate([{ entity: 'task', id, changed: d }]);
}

export async function completeTask(s: LocalStore, id: string): Promise<void> {
  const tr = completeTransition(task(s, id), s.now());
  await s.mutate([
    { entity: 'task', id, changed: tr.task as Fields },
    { entity: 'task_event', id: s.newId(), changed: tr.event as unknown as Fields },
  ]);
}

export async function reopenTask(s: LocalStore, id: string, reason: 'undo' | 'reopen'): Promise<void> {
  const events = s.getSnapshot().events;
  const tr = reopenTransition(task(s, id), events, s.now(), reason);
  await s.mutate([
    { entity: 'task', id, changed: tr.task as Fields },
    { entity: 'task_event', id: s.newId(), changed: tr.event as unknown as Fields },
  ]);
}

export async function deleteTask(s: LocalStore, id: string): Promise<void> {
  task(s, id);
  await s.mutate([{ entity: 'task', id, changed: { deletedAt: s.now() } }]);
}

export async function restoreTask(s: LocalStore, id: string): Promise<void> {
  task(s, id);
  await s.mutate([{ entity: 'task', id, changed: { deletedAt: null } }]);
}

export async function createArea(s: LocalStore, name: string): Promise<string> {
  const id = s.newId();
  await s.mutate([{ entity: 'area', id, changed: { name: name.trim() } }]);
  return id;
}

export async function updateArea(s: LocalStore, id: string, changed: Fields): Promise<void> {
  const cur = s.get('area', id);
  if (!cur) throw new Error('Area not found');
  const d = diff(cur, changed);
  if (Object.keys(d).length) await s.mutate([{ entity: 'area', id, changed: d }]);
}

export async function createProject(s: LocalStore, title: string, areaId: string | null): Promise<string> {
  const id = s.newId();
  await s.mutate([{ entity: 'project', id, changed: { title: title.trim(), areaId, status: 'active' } }]);
  return id;
}

export async function updateProject(s: LocalStore, id: string, changed: Fields): Promise<void> {
  const cur = s.get('project', id);
  if (!cur) throw new Error('Project not found');
  const d = diff(cur, changed);
  if (Object.keys(d).length) await s.mutate([{ entity: 'project', id, changed: d }]);
}

/**
 * Settles a conflict. 'saved' keeps the value the server kept.
 * 'mine' writes this device's value again; it now edits the latest version, so it applies.
 */
export async function resolveConflict(s: LocalStore, conflictId: string, keep: 'saved' | 'mine'): Promise<void> {
  const c = s.get('conflict', conflictId);
  if (!c) throw new Error('Conflict not found');
  const resolve = { entity: 'conflict' as const, id: conflictId, changed: { resolvedAt: s.now() } };
  if (keep === 'saved') return s.mutate([resolve]);
  const entity = c.entity;
  const recordId = String(c.recordId);
  if (!isEntity(entity) || !s.get(entity, recordId)) return s.mutate([resolve]);
  await s.mutate([{ entity, id: recordId, changed: { [String(c.field)]: c.clientValue } }, resolve]);
}
