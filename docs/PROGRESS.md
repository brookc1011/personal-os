# Progress log

Newest first. Each entry can be pasted into ChatGPT as is.

## 2026-11-30: e2e tests and UI fixes merged
**What changed**
- Playwright e2e (D-011) merged: `npm run test:e2e` runs four specs (capture, complete and Undo, offline capture syncs once, two-device conflict) in installed Chrome against local `wrangler dev` (8797) and Vite (5190).
- UI fixes merged: Back steps through in-app history and returns focus to the task row; unsaved area/project rename asks before discarding; toast no longer covers the last row; energy labels Low/Medium/High; conflict banner uses readable field names and values; banner buttons wrap onto their own line at phone width.
- On the merged code: guard, 59 unit tests, build and 4 of 4 e2e pass (Windows, desktop Chrome; not a phone pass).

**Not done**
- Capture box with the phone keyboard open: likely a viewport change in `index.html`, needs the Pixel 10a to confirm.
- An Add button spin was reported but not reproduced locally; cause unknown, needs where and when it happened.
- Screen reader not tested. S5 to S9 still with CJ. Not pushed.

## 2026-11-30: UX states checked
**What changed**
- Every M1 state checked in the browser pane against local dev (desktop simulation, not a phone pass): Offline, Signed out, No access, Sync problem with Retry, conflict banner and resolution, error screen, 375 px layout. All work; a task captured offline synced once after failures.
- Keyboard: Tab order, skip link and focus rings work; Enter opens a task and moves focus to its heading.

**Found, handed to the UI fixes work**
- After Back from task detail, focus is lost instead of returning to the task row.
- Conflict banner reads "field title" (internal field name).
- On phone the Retry button inside the banner sentence stretches the line spacing.

**Not done**
- Screen reader not tested.

## 2026-11-30: staging sign-in loop fixed
**What changed**
- Access steps B to D done by CJ (Access tab, All traffic, Cloudflare account policy; three secrets).
- Sign-in looped: the service worker served the cached app for Cloudflare's `/cdn-cgi/access/authorized` callback, so the Access cookie was never set. `vite.config.ts` now keeps `/cdn-cgi/*` out of the service worker and requests the manifest with credentials (for PWA install behind Access). Guard, 59 tests and build pass. Redeployed on CJ's yes; unauthenticated requests still redirect to sign-in.

**Not done**
- S3 passed after the fix (Windows, Chrome: Synced, `/api/me` shows CJ's address). S4 replaced by unit tests (a custom header triggers a preflight that Access redirects).
- S5 to S9 not run; click-by-click steps are in `docs/STAGING.md` for CJ to run when free. S7 to S9 are the first Pixel 10a runs.
- Nothing committed since `86104bd`.

## 2026-11-30: staging deployed
**What changed**
- `personal-os-staging` deployed to the personal Cloudflare account from `86104bd` (step A of `docs/STAGING.md`). The app shell loads; every `/api/*` request returns 401 until the Access secrets exist, and the dev identity header is ignored.

**Not done**
- Steps B to D (CJ): turn on Access for the workers.dev address, check the policy, add the three secrets. Then tests S1 to S9, including the first run on the Pixel 10a.

## 2026-11-30: M1 design round 1 dropped in
**What changed**
- ChatGPT's returned `src/ui` is in place: Tasks / Organize / More navigation (bottom bar on phone, sidebar from 760 px), capture fixed above the phone nav, task detail as its own view on phone and beside the list from 1100 px, Complete with Undo in detail, readable status labels (`Status.ts`), unsaved-edit confirm plus `beforeunload` warning, delete explanation on Organize, Sync & export under More. New files `Icon.tsx` (inline SVG) and `Status.ts`.
- Checked: imports only `react`, `../api` and `./`; no network calls, storage use or new packages; every existing api call kept. Guard, 59 tests and build pass.
- Browser check (desktop simulation, not a phone pass): capture with Undo toast, complete and Undo from list and detail, Reopen, unsaved-edit confirm keeps the edit on Cancel, Organize, Sync & export, dark mode at 375 px, desktop 1366 px with list and detail side by side. No control under 48 px, no sideways scroll at 375 px, no API request failures.

**Not done**
- Not checked: offline, signed out, no access, sync problem and conflict banners; render error; keyboard-only use; screen reader.
- Phone checks on the Pixel 10a, real sign-in and multi-device sync need staging.
- ChatGPT's follow-ups: Android Back history, the fixed capture box with the phone keyboard open, unsaved area/project rename drafts.
- Observed: on phone the fixed capture box and nav take the bottom quarter of the screen and the toast covers the last list row while it shows; energy options read "low/medium/high" in lower case.

## 2026-11-30: design hand-off out, staging prepared
**What changed**
- First ChatGPT design round built with dough-app's procedure: `handoff/current/personal-os-ui-m1.zip` (current `src/ui`, read-only api, domain and data, PRODUCT_SPEC and UX_SPEC, 8 screenshots at 375 px light and dark, `HANDOFF.md` brief) and `CHATGPT-M1-PROMPT.md`. The `handoff/` folder is git-ignored.
- The brief asks for M1 screens only, no placeholders for unbuilt features, and a proposal for the full Home / Tasks / Projects / Plan / More shell. It lists every state that must stay and the known problems (tab strip overflow at 375 px, sync reachable only from the header badge, no Complete in task detail, raw status words).
- Staging prepared, not deployed (D-008): `env.staging` in `wrangler.jsonc`, local dry run passes, runbook and tests in `docs/STAGING.md`. Guard lock updated for the `wrangler.jsonc` change. Guard, 59 tests and build pass.

**Not done**
- ChatGPT round not sent yet (CJ sends it).
- Staging deploy waits for CJ's yes. Open: PWA install behind Access, plan tier.

## 2026-11-30: M1 built locally
**What changed**
- M1 works end to end on this computer: quick capture, Inbox, All open, Completed, task detail, areas, projects, complete with undo, sync, conflict picker, export, offline and sign-in-again states, installable PWA build.
- Tests: 59 of 59 pass (domain 19, server store 16, auth 17, client sync 7). Guard passes. Build passes (app JS 178 kB, 57 kB gzipped).
- Real runtime smoke test with `wrangler dev`: no identity gives 401, an email not on the allow list gives 403; create, retry, conflict and export all behave.
- Browser pane at phone width (375 px) light and dark, and desktop width: capture, complete, undo, detail save, conflict resolve. No console errors. Fixed: tab labels overlapped at 375 px.
- npm audit: 11 advisories, all in development tools, none in code the app ships.
- New decisions (Proposed): D-009 worker tests, D-010 later-slice tables arrive with their slice, D-011 Playwright waits for the designed UI.

**For design (ChatGPT)**
- The UI in `src/ui/` is plain on purpose. Every state exists and works; it needs the real design.
- At phone width the tab strip scrolls sideways and "Areas & projects" sits partly off screen. Sync & export opens from the status button at the top. Both need a design decision.

**Not done**
- Nothing committed or deployed.
- Not run on the Pixel 10a; capture time not measured.
- Staging 403 test needs deploy approval (D-008).

## 2026-11-30: M1 approved, build started
**What changed**
- The owner approved M1 scope and decisions D-002 to D-006. D-004 (Cloudflare Access) is approved for the web app and PWA; how the Android app signs in stays open until the Android spike tests it.
- Phone for the Android spike: Google Pixel 10a, Android 17.
- M1 build started: toolchain, worker, data layer, sync and a plain functional UI. The UI is deliberately unstyled so ChatGPT can design it.

**Next**
- Remote added: private repo `brookc1011/personal-os`. Nothing committed or pushed until the owner says so.

## 2026-11-30: discovery and plan
**What changed**
- No existing Personal OS app was found. The owner confirmed it is a new app. dough-app is reused only for hosting (Cloudflare Worker, CI, deploy on push) and dev process, not for design or code layout.
- Plan written and reviewed by an independent skeptic agent; the owner ruled on the contested findings and all of them were applied.
- Recommended direction (Proposed): one React web app, installable on Windows and Android; wrapped as a native Android app with Capacitor later for reliable reminders and timers; data synced through a Cloudflare Worker; sign-in with Google through Cloudflare Access.
- First milestone (M1): capture, inbox, tasks, areas, projects, complete and undo, sync across devices, export. Ready list, dependencies and recurrence follow in 1B; reminders and timers in 1C.
- Docs created in `docs/`: PRODUCT_SPEC, ARCHITECTURE, DECISIONS, ROADMAP, TEST_PLAN, UX_SPEC, this log. Nothing committed or deployed.

**For design (ChatGPT)**
- Screens needed for M1: quick capture, Inbox, All open, Completed, task detail, areas, projects, settings with export.
- New states to design: pending sync with retry, "sign in again" after session expiry, conflict picker (two values, choose one). See `UX_SPEC.md`.

**Next**
- Owner approves M1 scope and decisions D-002 to D-006.
- Android spike once the phone details and Android Studio are ready.

**Open questions** (both answered 2026-11-30, see entry above)
1. Phone make, model and Android version.
2. Repo name on the personal GitHub account `brookc1011`.
