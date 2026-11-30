// Field definitions for every synced entity. The client, the server and the
// validator all read this one table, so a field is added in one place.
// Pure module: no UI, storage or platform imports.

export type EntityName = 'area' | 'project' | 'task' | 'task_event' | 'conflict';

export type FieldKind = 'string' | 'text' | 'int' | 'bool' | 'enum' | 'ref' | 'date' | 'instant' | 'json';

export interface FieldSpec {
  kind: FieldKind;
  required?: boolean;
  max?: number; // string length or int maximum
  min?: number; // int minimum
  values?: readonly string[]; // enum values
  ref?: EntityName; // referenced entity for 'ref'
  /** false when only the server may set this field (e.g. conflict details). */
  clientWritable?: boolean;
}

export const TASK_STATUSES = [
  'captured',
  'ready',
  'planned',
  'in_progress',
  'waiting',
  'someday',
  'completed',
  'cancelled',
] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];

export const PROJECT_STATUSES = ['active', 'paused', 'completed'] as const;
export type ProjectStatus = (typeof PROJECT_STATUSES)[number];

export const ENERGY = ['low', 'medium', 'high'] as const;
export const TASK_EVENT_KINDS = ['completed', 'reopened'] as const;

/** Every entity also carries deletedAt (tombstone). It is listed here so it validates like any field. */
const deletedAt: FieldSpec = { kind: 'instant' };

export const ENTITY_FIELDS: Record<EntityName, Record<string, FieldSpec>> = {
  area: {
    name: { kind: 'string', required: true, max: 200 },
    sortOrder: { kind: 'int', min: 0 },
    archived: { kind: 'bool' },
    deletedAt,
  },
  project: {
    title: { kind: 'string', required: true, max: 300 },
    areaId: { kind: 'ref', ref: 'area' },
    outcome: { kind: 'text', max: 5000 },
    status: { kind: 'enum', values: PROJECT_STATUSES },
    priority: { kind: 'int', min: 0, max: 100 },
    targetDate: { kind: 'date' },
    notes: { kind: 'text', max: 20000 },
    deletedAt,
  },
  task: {
    title: { kind: 'string', required: true, max: 500 },
    rawCapture: { kind: 'text', max: 5000 },
    notes: { kind: 'text', max: 20000 },
    status: { kind: 'enum', values: TASK_STATUSES },
    areaId: { kind: 'ref', ref: 'area' },
    projectId: { kind: 'ref', ref: 'project' },
    locationId: { kind: 'string', max: 100 }, // location table arrives in 1A
    parentTaskId: { kind: 'ref', ref: 'task' },
    type: { kind: 'string', max: 50 },
    context: { kind: 'string', max: 100 },
    energy: { kind: 'enum', values: ENERGY },
    estimatedMinutes: { kind: 'int', min: 0, max: 100000 },
    priorityInputs: { kind: 'json' },
    priorityOverride: { kind: 'int', min: 0, max: 100 },
    dueDate: { kind: 'date' },
    plannedDate: { kind: 'date' },
    owner: { kind: 'string', max: 200 },
    createdAt: { kind: 'instant' },
    completedAt: { kind: 'instant' },
    deletedAt,
  },
  task_event: {
    taskId: { kind: 'ref', ref: 'task', required: true },
    kind: { kind: 'enum', values: TASK_EVENT_KINDS, required: true },
    fromStatus: { kind: 'enum', values: TASK_STATUSES },
    toStatus: { kind: 'enum', values: TASK_STATUSES },
    at: { kind: 'instant', required: true },
    reason: { kind: 'string', max: 50 },
    deletedAt,
  },
  conflict: {
    entity: { kind: 'string', clientWritable: false },
    recordId: { kind: 'string', clientWritable: false },
    field: { kind: 'string', clientWritable: false },
    serverValue: { kind: 'json', clientWritable: false },
    clientValue: { kind: 'json', clientWritable: false },
    createdAt: { kind: 'instant', clientWritable: false },
    resolvedAt: { kind: 'instant' },
    deletedAt: { kind: 'instant', clientWritable: false },
  },
};

export const ENTITIES = Object.keys(ENTITY_FIELDS) as EntityName[];

export function isEntity(x: unknown): x is EntityName {
  return typeof x === 'string' && (ENTITIES as string[]).includes(x);
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const INSTANT_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z$/;
const ID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export function isId(x: unknown): x is string {
  return typeof x === 'string' && ID_RE.test(x);
}

/** Checks one value against its spec. null clears an optional field. Returns an error message or null. */
export function checkValue(spec: FieldSpec, value: unknown): string | null {
  if (value === null) return spec.required ? 'is required' : null;
  switch (spec.kind) {
    case 'string':
    case 'text':
      if (typeof value !== 'string') return 'must be text';
      if (spec.required && value.trim() === '') return 'is required';
      if (spec.max !== undefined && value.length > spec.max) return `is longer than ${spec.max} characters`;
      return null;
    case 'int':
      if (typeof value !== 'number' || !Number.isInteger(value)) return 'must be a whole number';
      if (spec.min !== undefined && value < spec.min) return `must be at least ${spec.min}`;
      if (spec.max !== undefined && value > spec.max) return `must be at most ${spec.max}`;
      return null;
    case 'bool':
      return typeof value === 'boolean' ? null : 'must be true or false';
    case 'enum':
      return typeof value === 'string' && spec.values!.includes(value) ? null : 'is not an allowed value';
    case 'ref':
      return isId(value) ? null : 'must be a record id';
    case 'date':
      return typeof value === 'string' && DATE_RE.test(value) ? null : 'must be a date (YYYY-MM-DD)';
    case 'instant':
      return typeof value === 'string' && INSTANT_RE.test(value) ? null : 'must be a UTC time';
    case 'json':
      try {
        const s = JSON.stringify(value);
        if (s === undefined) return 'is not valid data';
        return s.length <= 20000 ? null : 'is too large';
      } catch {
        return 'is not valid data';
      }
  }
}

/**
 * Validates the fields a mutation changes. `creating` adds required-field checks.
 * `fromClient` rejects server-only fields. Returns messages; empty means valid.
 */
export function validateChange(
  entity: EntityName,
  changed: Record<string, unknown>,
  opts: { creating: boolean; fromClient: boolean },
): string[] {
  const specs = ENTITY_FIELDS[entity];
  const errors: string[] = [];
  for (const [field, value] of Object.entries(changed)) {
    const spec = Object.prototype.hasOwnProperty.call(specs, field) ? specs[field] : undefined;
    if (!spec) {
      errors.push(`${field}: unknown field`);
      continue;
    }
    if (opts.fromClient && spec.clientWritable === false) {
      errors.push(`${field}: cannot be set by the app`);
      continue;
    }
    const err = checkValue(spec, value);
    if (err) errors.push(`${field}: ${err}`);
  }
  if (opts.creating) {
    for (const [field, spec] of Object.entries(specs)) {
      if (spec.required && (changed[field] === undefined || changed[field] === null)) errors.push(`${field}: is required`);
    }
  }
  return errors;
}
