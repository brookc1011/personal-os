# Roadmap

Sizes are relative (S/M/L), not time estimates.

| Slice | Scope | Size | Status | Exit condition |
|---|---|---|---|---|
| 0 | Repo setup, living docs, Android spike | S | Docs in progress | Owner approves architecture and M1; spike results recorded |
| M1 | First milestone (below) | L | Not started | All M1 acceptance criteria pass |
| 1A rest | Locations, search/filter, Planned / Waiting / Someday views, desktop bulk edit | M | Not started | Real household tasks survive reload and sync |
| 1B | Dependencies with cycle rejection, external blockers, recurrence, priority v1, Ready list | L | Not started | Correct next actions without AI |
| 1C | Reminders, notification actions, timers, execution mode via Capacitor, FCM | L | Not started | Tested on owner's Android phone including background behaviour |
| 2+ | Recommendations, capacity planner, weekly review, AI capture, time learning; later Phase 3 and 4 | not sized | Not started | Per Appendix §3; AI only after budget approval |

## M1 scope
Quick capture (offline, raw text kept), inbox, task views Inbox / All open / Completed, task detail edit, areas, projects, one-tap complete with undo, multi-device sync, JSON export, offline / pending-sync / error / empty states, installable PWA on Android Chrome and Windows.

## M1 acceptance criteria
1. Capture offline, kill the app, reopen, reconnect: the task syncs exactly once.
2. Complete then undo restores status and history.
3. Same task edited on two devices: no silent loss; same-field edits produce a visible conflict.
4. Sync after the Access session expires keeps the queue and retries after sign-in.
5. A request without valid identity, or for another workspace, gets 403 (locally with test identity; on staging once D-008 is approved).
6. Export contains all records and relationships.
7. Capture flow under 5 seconds, measured on the owner's phone.
8. Accessibility: screen-reader labels, keyboard use, 48dp targets, contrast, no colour-only status. Desktop layout checked. Every screen has empty, loading, offline, error and populated states.
9. Tests: domain and sync unit tests; worker integration tests on a Workers test runtime; Playwright end-to-end for capture, complete, undo and conflict; physical-phone run.

## Android spike (Slice 0, runs alongside M1, before 1C design)
Minimal Capacitor shell with `@capacitor/local-notifications`, side-loaded debug APK on the owner's phone.

| # | Check | Pass when |
|---|---|---|
| a | Notification with Done and Snooze | Fires with screen locked, app swiped away, airplane mode on |
| b | Action tap while app killed | Local state updated exactly once |
| c | 10-minute countdown | Alerts at expiry after lock and kill |
| d | Reboot | Scheduled alert still fires |
| e | Exact-alarm permission | Prompt and behaviour recorded |
| f | Battery saver / Doze | Behaviour recorded |
| g | Native auth to API | A working method chosen (service token or in-app Google sign-in) |
| h | FCM | Push reaches the wrapped app |

Owner prerequisites: Android Studio and JDK installed, USB debugging on, phone make, model and Android version recorded here.

Phone: Google Pixel 10a, Android 17 (owner, 2026-11-30). Stock Android, so maker-specific battery killers are not expected; Doze and exact-alarm behaviour still get tested (items e, f).
