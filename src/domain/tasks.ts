// Task rules for M1: capture, views, completion and undo. Pure functions over plain records.
import type { TaskStatus } from './schema';

export interface Task {
  id: string;
  title: string;
  rawCapture?: string | null;
  notes?: string | null;
  status: TaskStatus;
  areaId?: string | null;
  projectId?: string | null;
  energy?: 'low' | 'medium' | 'high' | null;
  estimatedMinutes?: number | null;
  dueDate?: string | null;
  plannedDate?: string | null;
  createdAt?: string | null;
  completedAt?: string | null;
  deletedAt?: string | null;
}

export interface TaskEvent {
  id: string;
  taskId: string;
  kind: 'completed' | 'reopened';
  fromStatus?: TaskStatus | null;
  toStatus?: TaskStatus | null;
  at: string;
  reason?: string | null;
  deletedAt?: string | null;
}

export interface Area {
  id: string;
  name: string;
  sortOrder?: number | null;
  archived?: boolean | null;
  deletedAt?: string | null;
}

export interface Project {
  id: string;
  title: string;
  areaId?: string | null;
  outcome?: string | null;
  status?: 'active' | 'paused' | 'completed' | null;
  targetDate?: string | null;
  notes?: string | null;
  deletedAt?: string | null;
}

export interface Conflict {
  id: string;
  entity: string;
  recordId: string;
  field: string;
  serverValue: unknown;
  clientValue: unknown;
  createdAt?: string | null;
  resolvedAt?: string | null;
}

export type TaskView = 'inbox' | 'open' | 'completed';

const CLOSED: TaskStatus[] = ['completed', 'cancelled'];

export function isOpen(t: Task): boolean {
  return !t.deletedAt && !CLOSED.includes(t.status);
}

/** Fields for a new task from quick capture. The raw text is always kept as typed. */
export function captureFields(
  raw: string,
  now: string,
): { title: string; rawCapture: string; status: TaskStatus; createdAt: string } {
  const text = raw.trim();
  if (!text) throw new Error('Nothing to capture');
  const firstLine = text.split(/\r?\n/)[0].trim();
  return {
    title: firstLine.slice(0, 500),
    rawCapture: raw.slice(0, 5000),
    status: 'captured',
    createdAt: now,
  };
}

function byCreated(a: Task, b: Task): number {
  return (b.createdAt ?? '').localeCompare(a.createdAt ?? '') || a.id.localeCompare(b.id);
}

export function filterView(tasks: Task[], view: TaskView): Task[] {
  switch (view) {
    case 'inbox':
      return tasks.filter((t) => !t.deletedAt && t.status === 'captured').sort(byCreated);
    case 'open':
      return tasks.filter(isOpen).sort(byCreated);
    case 'completed':
      return tasks
        .filter((t) => !t.deletedAt && t.status === 'completed')
        .sort((a, b) => (b.completedAt ?? '').localeCompare(a.completedAt ?? '') || a.id.localeCompare(b.id));
  }
}

export interface Transition {
  task: Partial<Task>;
  event: Omit<TaskEvent, 'id'>;
}

/** Completing records where the task came from, so undo can put it back. */
export function completeTransition(t: Task, now: string): Transition {
  if (t.status === 'completed') throw new Error('Task is already completed');
  if (t.deletedAt) throw new Error('Task is deleted');
  return {
    task: { status: 'completed', completedAt: now },
    event: { taskId: t.id, kind: 'completed', fromStatus: t.status, toStatus: 'completed', at: now },
  };
}

/**
 * Undo or reopen: restores the status the task had before its latest completion.
 * History is append-only: the completion event stays and a 'reopened' event is added.
 */
export function reopenTransition(t: Task, events: TaskEvent[], now: string, reason: 'undo' | 'reopen'): Transition {
  if (t.status !== 'completed') throw new Error('Task is not completed');
  const last = events
    .filter((e) => e.taskId === t.id && e.kind === 'completed' && !e.deletedAt)
    .sort((a, b) => b.at.localeCompare(a.at))[0];
  const restore: TaskStatus = last?.fromStatus && !CLOSED.includes(last.fromStatus) ? last.fromStatus : 'ready';
  return {
    task: { status: restore, completedAt: null },
    event: { taskId: t.id, kind: 'reopened', fromStatus: 'completed', toStatus: restore, at: now, reason },
  };
}
