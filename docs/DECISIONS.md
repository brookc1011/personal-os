# Decisions

One entry per decision. Status: Proposed, Approved or Superseded. Proposed decisions are reversible defaults until the owner approves them.

## D-001 New app; dough-app reused for hosting and dev process only
- Date: 2026-11-30. Status: **Approved** (owner, 2026-11-30).
- Decision: Personal OS is a new codebase. dough-app supplies the hosting pattern (Worker + static assets, CI, deploy on push) and the dev process (protected-file guard, ChatGPT hand-off procedure, CLAUDE.md working notes). Code layout, design, domain and UI are designed from the Personal OS spec.
- Owner ruling, verbatim: "use the dough-app for how to host code / app, etc. design and everything should not leverage that app as they serve different purposes". In review the owner confirmed no Personal OS code or Cloudflare project exists, and chose "keep process, own layout".
- Rationale: the handoff assumed an existing app; none was found.
- Alternatives: extend dough-app (rejected by owner); strict hosting-only reuse (not chosen).
- Impact: handoff §1 "preserve existing data" has nothing to act on.

## D-002 One web codebase, Capacitor wrapper for Android
- Date: 2026-11-30. Status: **Approved** (owner, 2026-11-30).
- Decision: React + TypeScript web app, installed as a PWA on Windows and (in M1) Android; wrapped with Capacitor from Slice 1C for native notifications and alarms.
- Rationale: a PWA cannot schedule notifications offline (Chrome abandoned Notification Triggers), so §7-8 reminders and timers need native code. Capacitor keeps one codebase.
- Alternatives: PWA only (fails 1C exit criteria); full native Android plus web client (two codebases).
- Impact: Android spike must pass before 1C design. Native push needs FCM.

## D-003 Cloudflare Worker + one SQLite Durable Object per workspace
- Date: 2026-11-30. Status: **Approved** (owner, 2026-11-30).
- Decision: API and static assets on one Worker; durable records in a per-workspace Durable Object using the SQL API.
- Rationale: single writer per workspace gives atomic transactions and a monotonic change sequence for sync without another service.
- Alternatives: D1 (better for cross-workspace queries, adds write-ordering work for sync); external database (new paid service).
- Impact: SQL migration runner, schema and Workers integration-test tooling are new build. dough-app proves Durable Object deployment only.

## D-004 Cloudflare Access with Google login
- Date: 2026-11-30. Status: **Approved for M1 web and PWA** (owner, 2026-11-30). Native-app auth stays open until Android spike item (g) reports.
- Decision: Access in front of the site and `/api/*`; Worker validates the Access JWT and maps email to workspace; bypass rules for manifest, icons and service worker; expired session keeps the sync queue and prompts sign-in.
- Rationale: no login UI to build; Google account already in use.
- Alternatives: in-app Google sign-in with Worker-issued tokens (works the same on PWA and Capacitor, more M1 code).
- Impact: the unauthenticated-request test needs a staging Worker (D-008). Native auth path unresolved.

## D-005 Sync design
- Date: 2026-11-30. Status: **Approved** (owner, 2026-11-30).
- Decision: client UUIDv7 IDs, IndexedDB mutation queue, idempotent mutation IDs, record version plus per-field versions, tombstones, field-level merge, same-field conflicts recorded for the user to resolve. Details in `ARCHITECTURE.md`.
- Rationale: simplest design meeting Appendix §10 ("never silently lose edits").
- Alternatives: sync framework (heavier, not needed); last-writer-wins (loses edits).
- Impact: largest technical risk; most tests sit here.

## D-006 First milestone (M1) scope
- Date: 2026-11-30. Status: **Approved** (owner, 2026-11-30).
- Decision: capture, inbox, Inbox / All open / Completed views, task detail, areas, projects, complete and undo, sync, export, offline and error states, installable PWA. Ready list moves to 1B because it needs eligibility rules.
- Rationale: smallest usable task system that exercises the riskiest parts (offline, sync, auth).
- Alternatives: full 1A to 1C as the first release (too large to review).
- Impact: see `ROADMAP.md` for acceptance criteria.

## D-007 Side-loaded signed APK
- Date: 2026-11-30. Status: Proposed (needed at 1C).
- Decision: distribute the Android app as a side-loaded signed APK, not through Google Play.
- Rationale: personal app; avoids Play review and the Play restriction on `USE_EXACT_ALARM`.
- Alternatives: Play Store internal testing track.
- Impact: owner installs updates manually.

## D-008 Staging Worker behind Access for auth tests
- Date: 2026-11-30. Status: Proposed. Needs deploy approval when reached.
- Decision: a separate staging Worker, protected by Access, to run the real unauthenticated and cross-workspace tests.
- Rationale: Access does not run locally.
- Alternatives: rely on local test-identity injection only (does not prove Access config).
- Impact: one extra Worker on the account.
- Prepared 2026-11-30: `env.staging` in `wrangler.jsonc` (Worker `personal-os-staging` on workers.dev, own Durable Object namespace, `DEV_AUTH` false, preview URLs off). `ACCESS_AUD`, `ACCESS_TEAM_DOMAIN` and `ALLOWED_EMAILS` are dashboard secrets so no email is committed. Access via the workers.dev "Enable Cloudflare Access" setting, One-time PIN login for staging. Steps and tests in `STAGING.md`. Deployed 2026-11-30 on CJ's yes (step A); `/api/*` returns 401 until the secrets exist. As built: Access added from the Worker's Access tab (All traffic, "Cloudflare account" policy, Cloudflare sign-in) rather than the workers.dev toggle and One-time PIN; secrets set; sign-in verified (S3).

## D-009 Worker tests without vitest-pool-workers
- Date: 2026-11-30. Status: Proposed.
- Decision: test the server store through a `node:sqlite` adapter under Vitest, and smoke-test the real runtime with `wrangler dev` (workerd with Durable Object SQLite).
- Rationale: the store logic runs unchanged on both; the adapter tests are fast and run in CI; the smoke test covers what the adapter cannot (RPC, real SQL storage, auth headers).
- Alternatives: `@cloudflare/vitest-pool-workers` (named in the M1 acceptance list; heavier setup, version coupling with wrangler).
- Impact: no Workers test runtime in CI. The smoke test is manual and recorded in PROGRESS.

## D-010 Later-slice tables arrive with their slice
- Date: 2026-11-30. Status: Proposed. Changes the plan, which said to create them in migration 1.
- Decision: `location`, `dependency`, `external_blocker`, `recurrence_rule`, `occurrence`, `reminder`, `timer_session`, `checklist_item` are added by later numbered migrations, not created empty in M1.
- Rationale: their columns depend on design work not done yet; a table created empty now would likely need changing anyway. The migration runner and down-script pattern already exist.
- Alternatives: create them now as planned.
- Impact: 1A to 1C each include a migration. Every migration stays reversible and is tested on local data first.

## D-011 Playwright e2e against local dev
- Date: 2026-11-30 (deferred), updated 2026-11-30 (landed). Status: Proposed.
- Decision: M1 shipped first without Playwright, while the UI was still the functional one. With ChatGPT design round 1 in `src/ui`, e2e now runs: `npm run test:e2e` type-checks `e2e/` and runs `playwright test`, which starts `wrangler dev` (port 8797, throwaway Durable Object store in `.wrangler/e2e-state`, `DEV_AUTH` and the allow-list passed on the command line, no `.dev.vars`) and Vite (port 5190, proxy target set by `POS_API_PORT`). Specs use the installed Chrome (`channel: 'chrome'`), so no Playwright browser download. Each spec gets a fresh browser context and its own workspace (its own dev email, so its own Durable Object); the browser's `/api` calls are routed straight to the e2e API with that email. Covered: capture to Inbox and Synced; complete and Undo; offline capture syncs exactly once; two-device title conflict resolved with "Use this device's".
- Rationale: selectors are roles and labels, and avoid wording the UI session is still changing (conflict field wording, energy option case, toast layout). Separate ports and a wiped store keep runs independent of day-to-day dev servers.
- Alternatives: `npx playwright install` (downloads Playwright's own browsers; not needed while Chrome is installed); one shared dev identity (specs would see each other's tasks).
- Impact: `npm test` (Vitest) is unchanged and does not run e2e. Desktop Chrome only; phone checks stay manual. If a label the specs use changes in `src/ui`, the spec needs the same change.
