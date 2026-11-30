# Personal OS: working notes for Claude

Personal task and household execution app for CJ (not LoanStar work). CJ has basic coding knowledge: explain changes in plain language and give numbered, click-by-click steps for anything CJ has to do.

## Roles
ChatGPT owns product design, UI/UX and flows (`docs/PRODUCT_SPEC.md`, `docs/UX_SPEC.md`). Claude owns architecture, implementation, testing and deployment preparation. CJ approves. Never silently redesign an approved flow.

## Status
M1 built and committed (2026-11-30): tests, guard and build pass; checked in the desktop browser pane only, not yet run on the phone. First ChatGPT design round dropped in and committed (`86104bd`; round archived under `handoff/archive/`). Staging deployed 2026-11-30 on CJ's yes; Access and secrets (CJ, steps B to D in `docs/STAGING.md`) not done yet. Production not prepared. Check with CJ before moving to each next step or slice.

## Local dev
Two terminals: `npm run dev:api` (wrangler, port 8787, `DEV_AUTH=true` from `.dev.vars`) and `npm run dev` (Vite). Vite proxies `/api` to 8787 and adds the dev identity header `X-Test-Email` (`POS_DEV_EMAIL`, default `dev@example.test`). The worker accepts that header only when `DEV_AUTH=true` and the request comes from localhost.

## Layout (see docs/ARCHITECTURE.md)
- `src/domain/`: pure rules. No UI or storage imports.
- `src/data/`: IndexedDB store, migrations, mutation queue, sync client, export.
- `src/api.ts`: the only module the UI imports.
- `src/ui/`: ChatGPT-owned look.
- `src/platform/`: notification and timer adapters.
- `worker/`: Cloudflare Worker API, auth check, sync, per-workspace Durable Object.

## Every change
1. Make the change.
2. Run `npm run guard`, `npm test` and `npm run build`. All must pass. Run `npm run guard:update` only for an intentional change to a protected file.
3. Check in the browser pane at 375 px, light and dark, and at desktop width.
4. Record decisions in `docs/DECISIONS.md` and add a dated entry to `docs/PROGRESS.md`.
5. Commit only when CJ says yes. End commit messages with the Co-Authored-By line.
6. Remote: `https://brookc1011@github.com/brookc1011/personal-os.git` (private, CJ's personal account). This repo's commit email is cjb1011@gmail.com. The machine's default GitHub login is the work account and cannot push there.

## Hard rules
- No deploy, production change, data deletion or paid service without CJ's approval.
- Cloudflare CLI: read-only commands only, each explained before running.
- Read environment variable and secret names only, never values. Never print `.env` or `.dev.vars`. Never commit secrets.
- Every schema change is a reversible migration with a tested down script. Client migrations: new `if (oldVersion < N)` step, never edit an old one.
- Never report a desktop simulation as a phone pass.

## ChatGPT UI hand-offs
Follow dough-app's procedure (`C:\Users\CJBrooks\dev\dough-app\CLAUDE.md`, "ChatGPT UI hand-offs"): zip current `src/ui/` with read-only copies of `src/api.ts` and types; on return unzip into an empty folder, check imports and network calls, copy only `src/ui/`, run the full check list, never run included scripts.
