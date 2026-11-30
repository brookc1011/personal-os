import { describe, expect, it } from 'vitest';
import { validateChange } from '../src/domain/schema';
import { mergeMutation, type Mutation } from '../src/domain/sync';
import { captureFields, completeTransition, filterView, reopenTransition, type Task, type TaskEvent } from '../src/domain/tasks';

const NOW = '2026-11-30T12:00:00.000Z';
const ID = '01938f3a-0000-7000-8000-000000000001';

describe('capture', () => {
  it('keeps the raw text and titles from the first line', () => {
    const f = captureFields('  Fix porch light\nbulb is E26  ', NOW);
    expect(f.title).toBe('Fix porch light');
    expect(f.rawCapture).toBe('  Fix porch light\nbulb is E26  ');
    expect(f.status).toBe('captured');
  });
  it('refuses empty capture', () => {
    expect(() => captureFields('   ', NOW)).toThrow();
  });
});

describe('views', () => {
  const tasks: Task[] = [
    { id: 'a', title: 'a', status: 'captured', createdAt: '2026-11-01T00:00:00Z' },
    { id: 'b', title: 'b', status: 'ready', createdAt: '2026-11-02T00:00:00Z' },
    { id: 'c', title: 'c', status: 'completed', completedAt: '2026-11-03T00:00:00Z' },
    { id: 'd', title: 'd', status: 'captured', deletedAt: NOW },
    { id: 'e', title: 'e', status: 'cancelled' },
  ];
  it('inbox is captured, not deleted', () => expect(filterView(tasks, 'inbox').map((t) => t.id)).toEqual(['a']));
  it('open excludes completed, cancelled and deleted, newest first', () =>
    expect(filterView(tasks, 'open').map((t) => t.id)).toEqual(['b', 'a']));
  it('completed lists completed only', () => expect(filterView(tasks, 'completed').map((t) => t.id)).toEqual(['c']));
});

describe('complete and undo', () => {
  it('undo restores the prior status and keeps both events', () => {
    const t: Task = { id: ID, title: 'x', status: 'planned' };
    const done = completeTransition(t, NOW);
    expect(done.task).toEqual({ status: 'completed', completedAt: NOW });
    const events: TaskEvent[] = [{ id: 'e1', ...done.event }];
    const undo = reopenTransition({ ...t, ...done.task } as Task, events, '2026-11-30T12:00:05.000Z', 'undo');
    expect(undo.task).toEqual({ status: 'planned', completedAt: null });
    expect(undo.event).toMatchObject({ kind: 'reopened', fromStatus: 'completed', toStatus: 'planned', reason: 'undo' });
  });
  it('reopen with no history falls back to ready', () => {
    const undo = reopenTransition({ id: ID, title: 'x', status: 'completed' }, [], NOW, 'reopen');
    expect(undo.task.status).toBe('ready');
  });
  it('cannot complete twice', () => {
    expect(() => completeTransition({ id: ID, title: 'x', status: 'completed' }, NOW)).toThrow();
  });
});

describe('validation', () => {
  it('requires a title on create', () => {
    expect(validateChange('task', { notes: 'n' }, { creating: true, fromClient: true })).toContain('title: is required');
  });
  it('rejects unknown fields, bad enums and bad dates', () => {
    const errs = validateChange('task', { bogus: 1, status: 'nope', dueDate: '30/11/2026' }, { creating: false, fromClient: true });
    expect(errs).toHaveLength(3);
  });
  it('rejects prototype keys as unknown fields', () => {
    expect(validateChange('task', JSON.parse('{"__proto__": 1, "constructor": 2}'), { creating: false, fromClient: true })).toHaveLength(2);
    expect(validateChange('task', { constructor: 2 }, { creating: false, fromClient: true })).toEqual(['constructor: unknown field']);
  });
  it('stops the app setting server-only conflict fields', () => {
    expect(validateChange('conflict', { field: 'x' }, { creating: false, fromClient: true })).toEqual([
      'field: cannot be set by the app',
    ]);
  });
  it('allows clearing optional fields with null', () => {
    expect(validateChange('task', { dueDate: null, notes: null }, { creating: false, fromClient: true })).toEqual([]);
  });
});

describe('merge', () => {
  const m = (changed: Record<string, unknown>, baseVersion: number): Mutation => ({
    mutationId: ID,
    entity: 'task',
    id: ID,
    baseVersion,
    changed,
  });
  const v1 = mergeMutation(null, m({ title: 'a', notes: 'n' }, 0), 'A').next!;

  it('creates at version 1', () => {
    expect(v1.version).toBe(1);
    expect(v1.fieldVersions.title).toEqual({ v: 1, d: 'A' });
  });
  it('merges different fields from two devices', () => {
    const v2 = mergeMutation(v1, m({ title: 'from B' }, 1), 'B').next!;
    const r = mergeMutation(v2, m({ notes: 'from A' }, 1), 'A');
    expect(r.conflicts).toEqual([]);
    expect(r.next!.data).toMatchObject({ title: 'from B', notes: 'from A' });
  });
  it('same field from two devices keeps the server value and reports a conflict', () => {
    const v2 = mergeMutation(v1, m({ title: 'from B' }, 1), 'B').next!;
    const r = mergeMutation(v2, m({ title: 'from A' }, 1), 'A');
    expect(r.next).toBeNull();
    expect(r.conflicts).toEqual([{ field: 'title', serverValue: 'from B', clientValue: 'from A' }]);
  });
  it('a device never conflicts with its own earlier edit', () => {
    const v2 = mergeMutation(v1, m({ title: 'A1' }, 1), 'A').next!;
    const r = mergeMutation(v2, m({ title: 'A2' }, 1), 'A');
    expect(r.conflicts).toEqual([]);
    expect(r.next!.data.title).toBe('A2');
  });
  it('an edit that saw the other change does not conflict', () => {
    const v2 = mergeMutation(v1, m({ title: 'from B' }, 1), 'B').next!;
    expect(mergeMutation(v2, m({ title: 'from A' }, 2), 'A').conflicts).toEqual([]);
  });
  it('setting the value it already has is a no-op', () => {
    expect(mergeMutation(v1, m({ title: 'a' }, 1), 'B').next).toBeNull();
  });
});
