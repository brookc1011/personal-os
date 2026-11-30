# Architecture

Status: M1 built locally 2026-11-30, not deployed. Decisions referenced as D-NNN live in `DECISIONS.md`.

## Current state (2026-11-30, M1 built)
- `src/domain/`: schema (entities, fields, validation), sync merge rules, task rules.
- `src/data/`: IndexedDB (`records`, `queue`, `meta`), `LocalStore` (server copy with pending edits laid over it), `SyncClient`, actions.
- `src/api.ts`: the only module the UI imports.
- `src/ui/`: plain functional UI, unstyled on purpose for ChatGPT design.
- `worker/`: auth, routes, one `Workspace` Durable Object per signed-in email, SQL migrations.
- `src/platform/` is empty until 1C.

Routes: `POST /api/sync`, `GET /api/me`, `GET /api/export` (downloads as `personal-os-export-YYYY-MM-DD.json`), `GET /api/signin`. `/api/signin` only redirects to `/`. It exists because the service worker answers page loads from cache, so after the Access session expires the app needs a URL under `/api/*` that always reaches the network and lets Access show its login.

Multi-tab: `BroadcastChannel('personal-os')` tells other tabs to reload from IndexedDB; `navigator.locks` lets one tab sync at a time.

History before M1: the owner confirmed no existing repo or Cloudflare project (D-001).

Hosting and dev process are reused from `C:\Users\CJBrooks\dev\dough-app` (GitHub `brookc1011/doughcalc`). Observed there:
- One Cloudflare Worker with static assets: `assets.directory ./dist`, SPA fallback, `run_worker_first: ["/api/*"]`. Deploy via Workers Builds on push to `main` (stated in its CLAUDE.md; dashboard wiring not checked).
- Vite 5, React 18, TypeScript 5.6, Vitest 2, `idb`, `fake-indexeddb`, `vite-plugin-pwa`.
- CI `.github/workflows/check.yml`: Node 22, `npm ci`, guard, test, build on every push and PR.
- A SQLite-class Durable Object used only through the key-value storage API. It proves a Durable Object deploys and alarms from this account. It does not prove SQL schema, migrations, transactions or sync.
- Web Push via VAPID. Reaches browser clients only.
- Process: protected-file guard (`scripts/protected.mjs`), ChatGPT hand-off zip with import checks, CLAUDE.md working notes, `.claude/launch.json`, `.dev.vars` for local secrets.

Not inspected: other Workers, Pages, D1 or KV on the Cloudflare account; account plan tier.

dough-app's design, domain code and UI are not reused (owner ruling, D-001).

## Target state

```
Android (PWA in M1, Capacitor wrapper from 1C)      Windows (browser / installed PWA)
        \                                              /
         one React + TypeScript web codebase (Vite)
              |  IndexedDB store + mutation queue
              |  POST /api/sync (HTTPS)
     Cloudflare Access (Google login)  ->  Cloudflare Worker (/api/*, static assets)
                                               |
                         one SQLite Durable Object per workspace (SQL API)
```

## Boundaries
| Layer | Path | Rule |
|---|---|---|
| Domain rules | `src/domain/` | Pure functions: task status, eligibility, priority, recurrence, dependency checks. No I/O, no UI, no storage imports. Fully unit-tested. |
| Persistence and sync | `src/data/` | IndexedDB schema and migrations, mutation queue, sync client, export. |
| App API | `src/api.ts` | The only module the UI imports. |
| UI | `src/ui/` | Look and flows owned by ChatGPT design; Claude implements. |
| Platform adapters | `src/platform/` | Notifications and timers behind an interface: web implementation now, Capacitor implementation from 1C. |
| Server | `worker/` | Auth check, workspace authorization, sync endpoint, SQL migrations, Durable Object store. |
| AI provider | later (Slice 2) | Behind its own interface; core features never depend on it. |

## Server store (D-003)
One SQLite-backed Durable Object per workspace, using the SQL storage API. A single writer per workspace gives atomic transactions (completion, dependency and recurrence updates) and a monotonic change sequence for sync without another service. New build: SQL migration runner, schema, down scripts. D1 stays an option if shared workspaces later need cross-workspace queries.

## Authentication (D-004, Proposed)
Cloudflare Access with Google login in front of the site and `/api/*`.
- Access provides the login screen. The Worker still validates the Access JWT (signing keys, audience, issuer) and maps the email to user and workspace. Every request is checked server-side.
- Bypass rules for `manifest.webmanifest`, icons and the service worker script, because browsers fetch the manifest without cookies and the PWA would not install.
- The sync client treats a redirect or 401 as "session expired": the queue is kept, a sign-in prompt shows, sync retries after.
- Access does not run under local `wrangler dev`. Local tests inject a test identity through a dev-only flag that the production build rejects. The real unauthenticated-request test needs a staging Worker behind Access (D-008, needs deploy approval).
- The Capacitor app loads from a local origin, so the Access browser cookie does not carry over. Native auth is spike item (g); D-004 stays Proposed until it reports.

## Sync (D-005)
- Client-generated UUIDv7 IDs for every record.
- Every edit becomes a mutation `{mutationId, entity, id, baseVersion, changedFields}` stored in an IndexedDB queue before the UI confirms the save.
- `POST /api/sync` pushes queued mutations and pulls server changes since the client's last server sequence number.
- Server applies each mutation once (an `applied_mutation` table keyed by mutation ID), bumps the record `version`, and keeps a per-field version map so it knows which fields changed after `baseVersion`.
- Deletes are tombstones (`deleted_at`), synced like any other change.
- Conflicts: different fields merge. The same field changed on both sides keeps the server value and writes a `conflict` row that the user resolves. Nothing is lost silently.
- Retry with backoff on network failure; pending count shown unobtrusively.

## Data model
M1 tables (client and server mirror):

| Table | Purpose |
|---|---|
| `workspace` | id, name, owner, timezone, settings |
| `membership` | workspace, user email, role |
| `area` | workspace, name, sort order, archived |
| `project` | workspace, area, title, outcome, status, priority, target date, notes |
| `task` | workspace, title, raw capture, notes, area, project, location, parent task, type, context, energy, estimated minutes, priority inputs and override, due date, planned date/window, owner, status, timestamps, completed_at, version, field versions, deleted_at |
| `task_event` | completion history and undo trail |
| `applied_mutation` | server-side idempotency |
| `conflict` | unresolved same-field edits |
| `user_prefs` | scoring weights, notification policy, quiet hours, capacity, accessibility |

Deferred (D-010): `location`, `dependency`, `external_blocker`, `recurrence_rule`, `occurrence` (unique occurrence key), `reminder`, `timer_session`, `checklist_item` are not in migration 1. Each arrives in its slice as a new numbered migration with a down script. The `task` table already carries `locationId` and `parentTaskId`, so those slices add tables, not task columns. M1 server tables as built: `workspace_meta`, `membership`, `applied_mutation`, `user_prefs`, `area`, `project`, `task`, `task_event`, `conflict`, plus `schema_version`.

Times are stored as UTC instants. Recurrence and reminders also store the IANA timezone and the local intent (for example "every Saturday 09:00 America/New_York").

## Migrations
- Client: IndexedDB `if (oldVersion < N)` steps, never edit an old step.
- Server: numbered SQL migrations run when the Durable Object starts, each with a down script, tested against local `wrangler dev` data before any deploy.
- JSON export (all records with relationships) ships in M1 as the last-resort backup.

## Android (D-002)
Web codebase first; Capacitor wrapper from 1C for local notifications, exact alarms and notification actions, subject to the spike in `ROADMAP.md`. Server push to the native app needs Firebase Cloud Messaging; the dough-app Web Push sender only reaches browser clients.
