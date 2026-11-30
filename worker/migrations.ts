// Server schema migrations for the per-workspace Durable Object (SQLite).
// Rules: never edit a migration that has shipped; add a new one. Every `up` has a `down`
// that returns the schema to the previous version, and a test runs up, down, up.
// Tables for later slices (location, dependency, recurrence, reminders, timers) arrive
// in the migration of the slice that uses them, as additive changes.

export interface Migration {
  version: number;
  up: string[];
  down: string[];
}

const record = `version INTEGER NOT NULL, field_versions TEXT NOT NULL, seq INTEGER NOT NULL`;

export const MIGRATIONS: Migration[] = [
  {
    version: 1,
    up: [
      `CREATE TABLE workspace_meta (key TEXT PRIMARY KEY, value TEXT NOT NULL)`,
      `CREATE TABLE membership (email TEXT PRIMARY KEY, role TEXT NOT NULL, created_at TEXT NOT NULL)`,
      `CREATE TABLE applied_mutation (mutation_id TEXT PRIMARY KEY, result TEXT NOT NULL, applied_at TEXT NOT NULL)`,
      `CREATE TABLE user_prefs (key TEXT PRIMARY KEY, value TEXT NOT NULL)`,
      `CREATE TABLE area (id TEXT PRIMARY KEY, name TEXT, sort_order INTEGER, archived INTEGER, deleted_at TEXT, ${record})`,
      `CREATE TABLE project (id TEXT PRIMARY KEY, title TEXT, area_id TEXT, outcome TEXT, status TEXT, priority INTEGER,
        target_date TEXT, notes TEXT, deleted_at TEXT, ${record})`,
      `CREATE TABLE task (id TEXT PRIMARY KEY, title TEXT, raw_capture TEXT, notes TEXT, status TEXT, area_id TEXT,
        project_id TEXT, location_id TEXT, parent_task_id TEXT, type TEXT, context TEXT, energy TEXT,
        estimated_minutes INTEGER, priority_inputs TEXT, priority_override INTEGER, due_date TEXT, planned_date TEXT,
        owner TEXT, created_at TEXT, completed_at TEXT, deleted_at TEXT, ${record})`,
      `CREATE TABLE task_event (id TEXT PRIMARY KEY, task_id TEXT, kind TEXT, from_status TEXT, to_status TEXT, at TEXT,
        reason TEXT, deleted_at TEXT, ${record})`,
      `CREATE TABLE conflict (id TEXT PRIMARY KEY, entity TEXT, record_id TEXT, field TEXT, server_value TEXT,
        client_value TEXT, created_at TEXT, resolved_at TEXT, deleted_at TEXT, ${record})`,
      `CREATE INDEX area_seq ON area (seq)`,
      `CREATE INDEX project_seq ON project (seq)`,
      `CREATE INDEX task_seq ON task (seq)`,
      `CREATE INDEX task_event_seq ON task_event (seq)`,
      `CREATE INDEX task_event_task ON task_event (task_id)`,
      `CREATE INDEX conflict_seq ON conflict (seq)`,
      `CREATE INDEX conflict_open ON conflict (entity, record_id, field, resolved_at)`,
    ],
    down: [
      `DROP TABLE conflict`,
      `DROP TABLE task_event`,
      `DROP TABLE task`,
      `DROP TABLE project`,
      `DROP TABLE area`,
      `DROP TABLE user_prefs`,
      `DROP TABLE applied_mutation`,
      `DROP TABLE membership`,
      `DROP TABLE workspace_meta`,
    ],
  },
];

export const LATEST_VERSION = MIGRATIONS[MIGRATIONS.length - 1].version;
