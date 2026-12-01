# Test plan

Maps the Appendix §12 acceptance matrix to test layers. Unit = `src/domain` and `src/data` under Vitest with `fake-indexeddb`. Integration = Worker and Durable Object on a Workers test runtime. E2E = Playwright against local dev. Device = physical Android phone (and Windows browser where noted).

| §12 scenario | Slice | Unit | Integration | E2E | Device |
|---|---|---|---|---|---|
| Capture offline, kill app, reopen, reconnect: syncs once | M1 | queue persists; mutation ID stable | duplicate push applied once | offline capture, reload, reconnect | airplane mode, swipe away, reopen |
| Complete task, undo | M1 | status + history restore | event recorded once | one-tap complete, undo | yes |
| Two devices edit same task | M1 | field merge; same-field conflict | concurrent mutations, conflict row | two browser contexts | phone + Windows |
| Unauthorized workspace access | M1 | | 403 with test identity | | staging (D-008) |
| Export/restore | M1 (export) | export shape | | export download | |
| AI unavailable / invalid response | 2 | raw capture kept | | | |
| Two prerequisites, one complete | 1B | successor blocked | transaction | | |
| Add circular dependency | 1B | rejected with message | server rejects | | |
| Reopen prerequisite | 1B | successors re-evaluated, completed work untouched | | | |
| External delivery expected today | 1B | stays blocked until resolved | | | |
| Fixed recurring task missed repeatedly | 1B | one overdue occurrence | unique occurrence key | | |
| Completion-based recurrence | 1B | next due from completion | | | |
| Timezone / DST change | 1B | local intent preserved | | | change phone timezone |
| Manual priority override | 1B | persists across recalculation | | | |
| Reminder acknowledged | 1C | task stays open | | | yes |
| Snooze or complete from notification | 1C | idempotent action, stale action safe | | | app killed |
| Timer paused, app killed, resumed | 1C | duration from anchors | | | yes |
| Multiple timers, screen locked | 1C | independent state | | | screen locked |
| 30 min low energy at home | 2 | eligibility + ranking | | | |
| 120 min realistic plan | 2 | no more than 78 min planned | | | |
| Google permission revoked | 3 | | disconnected state | | |
| Return after two weeks | 2 | triage selection | | triage view | |

## M1 status (2026-11-30)
| M1 acceptance item | Covered by | Result |
|---|---|---|
| Capture offline, reopen, reconnect: syncs once | `tests/client.test.ts` (offline capture survives reopen; lost reply syncs once) | Pass |
| Complete, undo restores status and history | `tests/client.test.ts`; browser pane | Pass; server kept all history events |
| Two devices, same task | `tests/client.test.ts` (fields merge; same field gives conflict); browser pane conflict picker | Pass |
| Session expiry keeps queue | `tests/client.test.ts` | Pass |
| 403 without identity or wrong user | `tests/auth.test.ts`; `wrangler dev` smoke (401 no identity, 403 not allow-listed) | Pass locally. Staging 2026-11-30 (Windows, curl, no cookie): `/`, `/api/me`, manifest and `sw.js` all 302 to Access sign-in, no JSON (S1, S2 at HTTP level). S3 Pass (Windows, Chrome, CJ): signed in through Access, app shows Synced and `/api/me` returns CJ's address. S4 replaced by unit tests (see STAGING.md). S5 not run |
| Export | `tests/client.test.ts` (device export with unsynced edits); smoke `/api/export` | Pass |
| Worker integration | `tests/store.test.ts` via `node:sqlite` (D-009) plus `wrangler dev` smoke | Pass |
| Playwright e2e | `npm run test:e2e` (D-011): `e2e/capture.spec.ts` (capture, Inbox, Synced, one server copy); `e2e/complete.spec.ts` (complete, Undo restores, server open); `e2e/offline.spec.ts` (offline capture shows "1 to sync", reconnect, exactly one server copy); `e2e/conflict.spec.ts` (offline title edit vs another device via `/api/sync`, banner shows both values, "Use this device's" wins on the server, no open conflict). Installed Chrome, local `wrangler dev` (8797) and Vite (5190) | Pass 2026-11-30, Windows, desktop Chrome, 4 of 4 (and 20 of 20 with `--repeat-each 5`). Not a phone pass |
| Capture under 5 s on phone | Pixel 10a | Not run |
| Accessibility, desktop layout | Browser pane at 375 px light and dark, and 1280 px | Desktop simulation only, not a phone pass |
| UX states after design round (2026-11-30) | Browser pane, local dev, failures simulated in the page | Pass: Offline (capture shows "1 to sync"), Signed out (401), No access (403), Sync problem (500) with Retry now, queued task synced once, conflict banner and "Use this device's" (server took it, no open conflicts), error screen with Reload, no sideways scroll at 375 px. Keyboard: logical Tab order, skip link, visible focus ring, Enter opens a task and focus moves to its heading. Fail: after Back, focus is lost to the page instead of returning to the task. Wording: conflict banner says "field title". Screen reader not tested |

## Also required (Appendix §12, §4)
- Accessibility: screen-reader labels, keyboard navigation, 48dp touch targets, contrast, no colour-only status. Each slice.
- Desktop responsive check on Windows. Each slice.
- UX states on every screen: empty, loading, offline, error, permission-denied where relevant, populated.
- Performance targets measured on the owner's phone, recorded as measurements, not assumed: capture under 5 s, completion one tap, reminder creation under 10 s, timer start one or two taps, next-task under 10 s, weekend plan under 30 s.

## Checks on every change
`npm run guard`, `npm test`, `npm run build`, plus browser check at 375 px light and dark. Device tests are recorded with phone model and date; a desktop simulation is never reported as a device pass.
