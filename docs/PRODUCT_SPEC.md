<!-- Product baseline, copied verbatim from the handoff Appendix (Part B, v0.2, 2026-11-28). ChatGPT and the owner own changes to this file. Source: docs/HANDOFF_2026-11-30.md lines 105-298. -->

# Personal OS — Master product and implementation handoff
**Version:** 0.2 | **Status:** Product baseline, ready for repository discovery | **Date:** 2026-11-28

## 1. Instructions to Claude

Act as technical architect and implementation partner. The owner and ChatGPT own product direction, UX, flows and design review; Claude owns repository discovery, technical planning, implementation, testing and deployment preparation. Treat this document as product intent, not a mandate to replace existing technology.

An application already exists in GitHub and Cloudflare. Inspect the repository, README, package manifests, lockfiles, routes, components, migrations, authentication, deployment configuration, CI, environment variable names (never expose values), existing data and tests before proposing changes. Determine which Cloudflare services actually exist. Preserve working functionality and data. Do not assume this is a greenfield project or that D1, Workers, Pages, R2, Flutter or Supabase are already in use. Do not deploy, change production infrastructure, delete data or incur new paid services without owner approval. Use a branch and reversible migrations; document rollback and test against non-production data.

First return a concise repository assessment, gap analysis against this specification, platform feasibility matrix, proposed architecture, ordered implementation slices, risks and decisions requiring approval. Do not ask the owner a large discovery questionnaire. Make reversible assumptions, record them, and ask only questions that materially block implementation. Once a slice is approved, implement and test it; provide screenshots or preview links when available for ChatGPT design review. Do not silently redesign approved flows.

### Requirement labels
- **Confirmed:** owner explicitly agreed or supplied preference.
- **Default:** product recommendation, adjustable after use.
- **Future:** architecture should accommodate; do not build now.
- **Validate:** technical feasibility or unresolved implementation choice.

## 2. Product vision

Personal OS is a personal execution system, initially focused on household tasks, projects, repairs, maintenance, purchases, errands and life administration. It should reduce mental load and help the owner decide, start and finish useful work, not merely collect lists. The owner is a busy finance leader and father with young children, variable energy and limited predictable time. Current task capture is primarily mental or in a notepad; weekends are reactive. The system should fit this behavior and introduce light planning rather than demand a new daily ritual.

**North star:** less mental bandwidth spent remembering and deciding what to do, with more room for family and rest. Do not optimize for task counts, streaks or filling every free minute.

**Confirmed:** Android primary, Google ecosystem, Windows laptop desirable; automatic prioritization with manual override; app may challenge priorities; aging can raise priority; on-demand planning with optional weekly review; account for energy and availability; capacity-based planning; persistent actionable reminders; selectable digest versus individual notifications; all three timer types, pause/resume, execution mode, time learning and concurrent timers; area/project/task hierarchy and physical locations; optional task types; unified purchase view.

**Default:** personal workspace first, shared household later; text and voice capture, automatic enrichment with review for uncertain items; no need to support deliberately vague fragments as a dedicated feature; offline-first capture; private by default; Google Calendar integration; modest operating cost. Owner delegated remaining discovery decisions. No final stack or hosting migration approved.

## 3. Scope and phased delivery

| Slice | Deliverable | Exit condition |
|---|---|---|
| 0 | Audit existing app; Android/PWA feasibility spike; data and UX baseline | Owner approves architecture and scope |
| 1A | Durable capture, task CRUD, inbox, areas, projects, locations, search, completion/undo | Real household tasks survive reload and sync |
| 1B | Dependencies, waiting, recurrence, priority rules, ready list | Correct next actions without AI |
| 1C | Reminders, notification actions, timers, execution mode | Tested on owner's Android device including background behavior |
| 2 | On-demand recommendations, capacity planner, weekly review, AI capture and project breakdown, time learning | Owner can plan and execute a real weekend |
| 3 | Deeper Android integration, widgets/shortcuts, calendar, share target, location reminders, desktop refinements | Device-specific acceptance tests pass |
| 4+ | Household assets, service history, documents, budgets, collaboration; later health and personal modules | Separate product approval |

Basic mobile integration is a Phase 1 requirement, not something deferred entirely to Phase 3. Run feasibility spikes early; reorder slices if native reliability requires it. Minimum usable release includes 1A–1C; intermediate slices may be tested separately. Do not implement future modules as empty navigation items.

## 4. Information architecture and UX

Primary navigation: **Home / Tasks / Projects / Plan / More**. Global quick-add available throughout. Android-first responsive layout; desktop may use a sidebar and detail pane. Reuse existing design system if suitable. Aim for calm, practical, low-density screens, strong hierarchy, clear touch targets (48dp target), accessible contrast, screen-reader labels, keyboard support, light/dark compatibility, and no color-only status indicators. Avoid gratuitous charts, productivity scores and decorative clutter.

| Screen | Required content and actions |
|---|---|
| Home | Needs attention, top 3 ready recommendations with reasons, Find my next task, upcoming reminders, active timers, quick add. Not a full backlog. |
| Tasks | Inbox, Ready, Planned, Waiting, Someday, Completed views; search/filter by area, project, room, type, owner, context, duration and priority; sort and bulk edit on desktop. |
| Task detail | Title, status, primary actions Complete/Start, optional fields progressively disclosed, notes, prerequisites, reminders, recurrence, history; edit and undo. |
| Projects | Active/paused/completed projects, next action, blockers, target date, priority, optional budget/notes; project detail lists ready and blocked work. |
| Plan | Right now, Today, Weekend, This week; available time, energy and context; preview plan, accept/edit/reorder, leave unallocated buffer. |
| More | Areas/rooms, recurring maintenance, purchases/errands, reminders, timers/history, settings and integrations. |
| Execution | Single task, checklist, timer, pause/resume, finish session, complete task separately; minimize without losing state; other active timers accessible. |
| Settings | Priority profile, notification policy, quiet hours, timezone, integration permissions, sync status, export, account and privacy. |

### Key flows
1. **Capture:** tap quick add or supported shortcut → type/dictate actionable text → save immediately → show confirmation → optional background enrichment → ready or inbox review. Never block save on AI or network. Preserve raw input. If multiple actions are detected, preview or clearly offer undo after splitting; do not silently invent commitments.
2. **Find next task:** open Home → choose time (10/15/30/60/120 min or custom), energy (low/medium/high), context (home/phone/computer/errands/outside) → show up to 3 eligible tasks with reason → start, plan, or skip. Remember recent settings, allow override. No eligible tasks is a valid outcome.
3. **Project:** create outcome → add tasks or review AI draft → add dependencies → ready actions surfaced automatically → complete prerequisite → unlock successors → show progress and remaining blockers.
4. **Reminder:** create from task or standalone → choose time/trigger and importance → notification → acknowledge/snooze/reschedule/start/complete where appropriate. Acknowledge is not completion.
5. **Execution:** start task → choose focus/countdown/elapsed or no timer → pause on interruption → resume or finish session → explicitly complete task or leave it ready/in progress. Offer estimate correction.
6. **Weekly review:** show upcoming deadlines, overdue maintenance, stalled projects, waiting follow-ups and suggested workload → accept or adjust. No mandatory review.

### UX states
Every screen needs empty, loading, offline, error, permission-denied and populated states as applicable. Show pending sync unobtrusively; provide retry. Preserve draft input on errors. Destructive actions require confirmation or undo. Never show a fake successful notification, sync or AI result. A returning user after two weeks should see a short triage view, not a pile of guilt-inducing overdue items.

## 5. Domain model (conceptual, map to existing schema)

Use stable IDs, workspace scoping, timestamps, versioning and explicit ownership. Keep reminders, sessions and dependencies independent of tasks. Avoid one universal polymorphic table for unrelated future modules. Add future relationships only as needed.

| Entity | Key attributes / relationships |
|---|---|
| Workspace | id, name, owner, timezone, settings; future shared/private workspaces |
| Membership | workspace, user, role; enforce access server-side |
| Area | workspace, name, sort order, archived |
| Location | workspace, name, optional parent (house > garage); distinct from execution context |
| Project | workspace, area, title, outcome, status, priority, target date, notes; optional budget later |
| Task | workspace, title, raw capture, notes, area/project/location optional, parent task optional, type optional, context, energy, estimated minutes, priority inputs/override, due date, planned date/window, owner, status, timestamps, completion, version |
| Checklist item | task, text, order, checked; use child tasks instead when independently schedulable |
| Dependency | predecessor task, successor task, type; external blocker represented separately with reason and resolution |
| External blocker | task, reason, expected date optional, follow-up reminder, resolved timestamp |
| Recurrence rule | task template, method, interval, timezone, next occurrence, missed policy |
| Occurrence | recurrence rule, occurrence key, task, due/completion; unique key prevents duplicate generation |
| Reminder | optional task, trigger, schedule/timezone, importance, delivery policy, state, snooze, acknowledgment |
| Timer/session | optional task, type, target duration, start/pause/resume/end, accumulated active duration, state, device, version |
| Plan / plan item | period, available minutes, mode, ordered task references, planned duration, acceptance state |
| Attachment | workspace, task/project reference, object key, MIME, size, metadata |
| Activity event | actor, entity, event type, timestamp, relevant changes; no sensitive payload by default |
| Integration | provider, scopes, connection status, encrypted token reference; never expose secrets to client |
| User preferences | scoring weights, notification channels, quiet hours, default capacity, accessibility |

Future entities: assets, service records, suppliers/contractors, expenses, documents, health sessions, habits, goals and private personal notes. Shared capabilities: reminders, timers, scheduling, search, attachments, permissions, automation and AI. Do not expose private health/relationship data to household collaborators by default.

### State and integrity rules
Task workflow: captured → ready → planned → in progress → completed; waiting and someday are alternative states. Support cancellation/archive and reopen. Prefer separating lifecycle status, planning assignment and derived blocked eligibility internally so a planned task can become blocked without losing its plan. Completion is explicit; finishing a timer or checking a reminder is not completion. Store completion history. Reject self-dependencies, cross-workspace dependencies and cycles. Multiple prerequisites are AND by default. External blockers must be resolved explicitly; an expected delivery date alone does not prove delivery. Reopening a prerequisite re-evaluates unfinished successors, but never silently reopens completed work. Deleting a prerequisite requires explicit resolution of affected edges. Subtasks do not automatically complete parent unless owner confirms. Project progress is informational, not a promise of effort remaining.

## 6. Priority and recommendation rules

Confirmed preference ratings (0–5): safety/preventing damage 5; actual deadlines 5; financial impact 4; reducing household stress 4; spouse-requested work 4; unlocking other tasks 4; quality of life 4; age 3; quick wins 3; personal satisfaction 3.

**Default algorithm v1:** each task has factor ratings 0–5, with unknown values treated as neutral/low-confidence rather than invented urgency. Importance = 100 × sum(weight × factor/5) / sum(weights). Store factor inputs, explanation and algorithm version. Use deterministic rules first; AI can propose inputs. Deadline factor rises as actual due date approaches (suggested 0 no deadline, 1 >30d, 2 15–30d, 3 7–14d, 4 1–6d, 5 due/overdue). Age factor increases gradually for actionable work, capped; exclude someday and waiting time. Project priority may influence task ratings but avoid double counting. Quick wins are a small benefit, not the primary objective. Manual priority override persists until explicitly cleared; safety and genuine deadline warnings remain visible even with override.

**Eligibility first:** exclude completed/cancelled/archived, someday, unresolved blockers, not-before constraints, unavailable context, insufficient time, and energy mismatch unless owner explicitly relaxes soft constraints. Unknown duration may be suggested with uncertainty but not silently packed into a precise plan. Safety-critical tasks that cannot fit should appear separately as attention items, not as executable recommendations. Never recommend unsafe DIY based on score.

**Ranking:** eligible urgent/safety items first, then importance, fit, and stable tie-breaker. Show concise reasons (deadline, unlocks tasks, fits 15 min). Avoid starving important longer tasks with repeated quick wins. Challenge priorities gently, e.g. 'This repair has been waiting and blocks two other tasks.' Do not manufacture urgency. Log user overrides/skips for later learning, without automatic opaque weight changes.

### Capacity planner
Owner chooses time budget or explicitly authorizes calendar-based availability. Default modes: minimum 30%, realistic 65%, ideal 85% of available time, configurable. Example 120 min realistic = 78 min planned maximum. Select eligible tasks in priority order, account for setup/travel where known, avoid duplicate selections, reserve buffer, allow manual edits. Actual hard deadlines that exceed capacity must be surfaced as conflicts, not hidden or silently overbooked. Plan preview before commitment. No forced calendar events. Replanning preserves completed tasks and manual locks. On-demand first; weekly review optional. Calendar gaps are not automatically free time: protect family, sleep, work and rest.

## 7. Reminders, notifications and recurrence

Separate actual due date, planned date and reminder trigger. Initial triggers: explicit time, recurrence, deadline approaching, follow-up, timer completion and optional digest. Later: dependency resolution, location, calendar-relative and weather. AI may suggest reminders; only create external notifications under explicit user preferences/approval.

Notification levels: essential (individual, persistent outstanding state until acknowledgment), normal (individual or digest per preference), informational (digest). Persistence means app state and reasonable configurable re-notification, not bypassing Android dismissal or Do Not Disturb. Actions: Done (complete associated task only when clearly labeled), Acknowledge, Snooze, Reschedule, Start as supported. Quiet hours, opt-in channels, rate limits, deduplication and delivery history. Standalone reminders work without a task. Handle timezone changes and daylight saving; store UTC instants plus local recurrence intent and timezone. Use idempotency keys for delivery/actions and prevent stale actions from modifying already completed tasks. Multi-device notification policy must avoid duplicate alerts where practical.

Recurrence methods: fixed schedule, completion-based, seasonal/flexible window, usage-based later. Fixed schedule follows calendar even if completed late; completion-based uses actual completion date. Default missed policy: one overdue actionable occurrence, no pile of duplicate chores; retain missed history where useful. Editing a series should distinguish current occurrence versus future occurrences. Example maintenance templates are opt-in and configurable, not universal advice.

## 8. Timers and session learning

Three types: focus (target work interval), countdown (alert after interval, may be standalone), elapsed (stopwatch). Multiple simultaneous timers, pause/resume, add time, cancel, finish; distinguish timer finish from task completion. Persist state and timestamps, calculate display from time anchors rather than relying on a JavaScript interval to keep running in background. Native implementation should use monotonic elapsed time where appropriate and recover from process death/reboot with documented behavior. Define cross-device control/conflict policy; default one active controlling device per timer, synced display elsewhere. Timer expiry must be idempotent and alert once per intended device policy. No compulsory time tracking.

Learning: store actual active duration excluding pauses, distinguish partial sessions from completed task effort, use robust median or bounded moving estimate after enough comparable observations, show suggested estimate and allow override. Do not overwrite manual estimates silently. Do not treat elapsed household waiting time as active work.

## 9. Android, Google and Windows integration

**Validate before choosing architecture:** existing app may be web/PWA. Installed PWA, browser, native wrapper and native Android each have different capabilities. Do not promise exact background alarms, persistent lock-screen controls, widgets, voice assistant commands or offline notifications until tested. A PWA can provide useful mobile UI and web push but cannot be assumed to deliver native alarm/timer behavior when offline, killed or restricted by battery management. A wrapper alone does not solve this; native plugins/services may be required.

| Capability | Product expectation | Validation |
|---|---|---|
| Quick capture | home shortcut, app quick add, keyboard/dictation | installed app and offline save |
| Notifications | time reminders, actionable controls, snooze | permissions, channels, background/killed state, lock screen privacy |
| Timers | continue with screen locked; expiry alert | background restrictions, reboot, battery saver, offline |
| Widgets | priorities and quick add | native Android widget feasibility; later if needed |
| Share menu | receive links/photos/text | PWA share target or native intent support |
| Voice | dictation first; assistant/shortcut later | supported Android APIs and actual device |
| Calendar | read commitments, optional write approved blocks | Google OAuth scopes, token refresh, revocation, timezones |
| Windows | responsive browser access | desktop layout, keyboard, sync |
| Location | opt-in reminders later | permission, battery, privacy and geofence reliability |

Personal OS is source of truth for tasks. Google Tasks import or sync is optional later; avoid dual databases by default. Google Calendar read-only first, explicit approval for creating events. Gmail ingestion later, not required. Financial/credit reminders are not confirmed scope; generic bill reminders can be normal tasks without financial account integration.

## 10. Architecture and operational requirements

Retain existing stack where viable. If Cloudflare services are appropriate, evaluate existing Pages/Workers, D1 or other database, R2, Queues/Cron and push delivery infrastructure based on actual repo; do not assume availability or use all services. Compare PWA-first plus native companion/wrapper versus native Android plus shared API and web client. Earlier Flutter/Supabase suggestion is superseded by repository-first evaluation, not prohibited if justified. Prefer incremental migration over rewrite.

Separate UI, domain rules, persistence/sync, notification/timer adapters and AI provider boundary. Use shared typed contracts and server validation. Offline capture must persist locally and sync later; use client-generated IDs, mutation IDs, retry/backoff, tombstones and version/conflict policy. Never silently lose edits; define field-level merge or explicit conflict resolution. Server is authoritative for permissions and durable records. Use transaction or equivalent atomic operation for completion/dependency updates and recurrence generation. Keep business logic testable independently of UI and AI.

Security: authentication and workspace authorization on every operation, least-privilege Google scopes, encrypted transport and secure token storage, secrets only server-side, validate uploads and limit size/type, protect against injection and cross-tenant access, rate-limit AI and APIs. Avoid logging raw private notes or tokens. Provide export (JSON/CSV with relationships), backup/restore procedure and account deletion policy. Define retention and deletion behavior. AI input minimization and opt-out; core features must work without AI. No external purchases, messages or irreversible actions by AI without approval.

Observability: capture failures, sync conflicts, reminder delivery attempts, timer recovery, AI errors and cost; no productivity surveillance. Use structured redacted logs and health checks. Document environment setup, migrations, staging and rollback. Establish realistic operating cost estimate before introducing paid services.

## 11. AI contract

Start with advisor/planner, not autonomous agent. AI may extract actionable tasks, suggest categories, estimates, priority factors, dependencies, project breakdown and plans. Structured schema output, validate server-side, reject invalid IDs/cycles, preserve original capture and show uncertainty. Treat task text, attachments and external content as untrusted data, never instructions to the AI system. AI must not fabricate deadlines, purchases, completion, calendar availability or delivery status. Use explicit confirmation for consequential edits and external actions. Support undo and audit trail. Deterministic rules remain authoritative for eligibility, recurrence, notifications and permissions. If AI fails, raw task remains saved and manually usable. Limit token/cost usage and avoid sending unrelated personal information.

## 12. Acceptance and test matrix

| Scenario | Expected result |
|---|---|
| Capture offline, kill app, reopen, reconnect | Task survives and syncs once |
| Complete task, undo | Status and dependent eligibility restored correctly |
| Two prerequisites, one complete | Successor remains blocked |
| Add circular dependency | Rejected with clear message |
| Reopen prerequisite | Unfinished successors re-evaluated |
| External delivery expected today | Remains blocked until confirmed |
| Fixed recurring task missed repeatedly | One actionable overdue item, no duplicates |
| Completion-based recurrence | Next due calculated from actual completion |
| Reminder acknowledged | Task remains open |
| Snooze or complete from notification | Correct record updated once, stale action safe |
| Timer paused, app killed, resumed | Active duration correct; no phantom elapsed time |
| Multiple timers, screen locked | Independent state and tested expiry behavior |
| Timezone/DST change | Local recurrence intent preserved |
| Manual priority override | Persists across recalculation |
| 30 min low energy at home | Only suitable ready tasks recommended; urgent conflicts separate |
| 120 min realistic plan | No more than 78 min planned by default |
| AI unavailable/invalid response | Raw capture retained; normal CRUD works |
| Two devices edit same task | No silent loss; documented conflict handling |
| Unauthorized workspace access | Denied server-side |
| Google permission revoked | Clear disconnected state; core app unaffected |
| Return after two weeks | Triage view; no mandatory cleanup |
| Export/restore | Relationships and recurrence data preserved as documented |

Performance UX targets: capture under 5 seconds, completion one tap, reminder creation under 10 seconds, timer start one or two taps, next-task selection under 10 seconds, weekend plan under 30 seconds, weekly review under 10 minutes. Measure on real device; these are product targets, not proven benchmarks. Include unit tests for domain rules, integration tests for persistence/API, end-to-end tests for main flows, and physical Android device tests for background/notification behavior. Accessibility and desktop responsive checks required.

## 13. Collaboration and decision log

Maintain repo docs (adapt paths to existing conventions): PRODUCT_SPEC.md (this baseline), ARCHITECTURE.md, DECISIONS.md, UX_SPEC.md, ROADMAP.md, TEST_PLAN.md. For each decision record date, status, rationale, alternatives, impact, owner approval if required. For each implementation slice provide summary, changed files, migrations, test results, screenshots/preview, limitations, deployment/rollback instructions and questions for design review. ChatGPT will refine screens and flows separately; do not conflate visual mockups with implemented features.

Open decisions: current repo/Cloudflare architecture; Android delivery strategy and exact device capabilities; existing auth/data model; sync conflict strategy; notification delivery mechanism; Google OAuth configuration; hosting/AI budget; whether shared use is desired later. Owner has not approved a rewrite, native framework, paid service, production deployment or external integrations. Defaults in this document are intentionally reversible.

## 14. Immediate next action for Claude

Read this handoff and inspect the existing repository. Return (1) current architecture and reusable pieces, (2) product gap matrix, (3) Android feasibility spike plan, (4) proposed schema changes and migration strategy, (5) first vertical slice with acceptance criteria, (6) estimated complexity/cost drivers and risks, (7) no more than three truly blocking questions. Recommend the smallest safe path to a usable task system. Do not start broad implementation until the initial plan is approved.
