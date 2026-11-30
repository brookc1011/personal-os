# Progress log

Newest first. Each entry can be pasted into ChatGPT as is.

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
