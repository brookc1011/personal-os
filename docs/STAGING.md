# Staging (D-008)

Status 2026-11-30: prepared, **not deployed**. The config is in `wrangler.jsonc` under `env.staging` and passes a local `wrangler deploy --env staging --dry-run`. Nothing exists on Cloudflare yet. Deploying needs CJ's explicit yes.

## Why staging exists
Cloudflare Access does not run locally, so the real sign-in, 401/403 and session-expiry tests (TEST_PLAN, M1 item "403 without identity or wrong user") can only run on a deployed Worker behind Access. Staging is also the first place the app runs on the Pixel 10a.

## What a deploy creates
`npx wrangler deploy --env staging` creates, on the Cloudflare account wrangler is logged in to:
- One Worker named `personal-os-staging`, serving the built app from `dist/` and running `worker/` for `/api/*`.
- Its public address `https://personal-os-staging.<your-subdomain>.workers.dev`. Preview URLs are off.
- One Durable Object namespace for the `Workspace` class (SQLite storage), separate from any production Worker. One object is created per signed-in email the first time it syncs.
- Plain variable `DEV_AUTH = "false"`.

It does not create D1, KV, R2, cron triggers, custom domains or any other paid add-on. dough-app already runs a Durable Object on the same account, so the plan allows them; the plan tier itself is still unconfirmed.

Until the three secrets below exist, every `/api/*` request returns 401 (`worker/auth.ts` refuses when the Access settings are missing). The app shell (HTML, JS, icons) is public on the workers.dev address in the minutes between deploy and step B; it contains no data.

## Values (names only)
| Name | Kind | What it holds | Where it comes from |
|---|---|---|---|
| `ACCESS_AUD` | Secret | Access application audience tag | Step B |
| `ACCESS_TEAM_DOMAIN` | Secret | `https://<team>.cloudflareaccess.com`, no trailing slash | Step C |
| `ALLOWED_EMAILS` | Secret | CJ's personal Gmail address. Comma-separated if more people are added later | CJ |
| `DEV_AUTH` | Var in `wrangler.jsonc` | `"false"`. Must never be `"true"` on Cloudflare | Config |

The three secrets are set in the dashboard so no email or tag is committed. Dashboard secrets survive later deploys. Wrangler prints a warning that `ALLOWED_EMAILS` and `ACCESS_TEAM_DOMAIN` are missing from `env.staging.vars`; that is expected.

## Steps
The dashboard labels below are from Cloudflare's documentation as I know it; I have not seen your dashboard. If a label differs, stop and tell me what you see.

**A. Deploy (Claude runs this, only after CJ says yes)**
1. `npx wrangler whoami` (read-only) to confirm wrangler is logged in to the personal Cloudflare account that hosts dough-app, not a work account.
2. `npm run build`.
3. `npx wrangler deploy --env staging`. Record the workers.dev address it prints.

**B. Put Access in front of the Worker (CJ)**
1. Open dash.cloudflare.com and sign in to the personal account.
2. Click **Workers & Pages**, then **personal-os-staging**.
3. Click **Settings**, then find **Domains & Routes**.
4. On the **workers.dev** row, open its menu and choose **Enable Cloudflare Access** (or the toggle with that name).
5. A dialog shows the **audience (AUD) tag**. Copy it into a note for step D. Close the dialog.
6. If Cloudflare asks you to set up Zero Trust first (team name, plan choice), pick the **Free** plan. **If it asks for a payment method or shows any charge, stop and tell me before continuing.**

**C. Check who Access lets in (CJ)**
1. Open one.dash.cloudflare.com (Zero Trust).
2. Click **Access**, then **Applications**. Open the application for `personal-os-staging`.
3. Under **Policies**, make sure the only Allow rule is **Emails** equals your personal Gmail. Remove anything broader (for example "everyone" or an email domain).
4. Under login methods, **One-time PIN** is enough for staging (Access emails you a code). Google sign-in needs a Google Cloud OAuth client; leave that for production (D-004).
5. Set **Session duration** to the shortest option offered, so the "Signed out" state can be tested.
6. Go to **Settings** (in Zero Trust) and copy the **team domain** (`<team>.cloudflareaccess.com`) for step D.

**D. Add the secrets (CJ)**
1. Back in **Workers & Pages** > **personal-os-staging** > **Settings** > **Variables and Secrets**, click **Add**.
2. Type **Secret**, name `ACCESS_AUD`, value: the AUD tag from B5. Save.
3. Add **Secret** `ACCESS_TEAM_DOMAIN`, value: `https://` followed by the team domain from C6.
4. Add **Secret** `ALLOWED_EMAILS`, value: your personal Gmail.
5. Click **Deploy** if the dashboard asks to deploy the change.
6. Tell me it is done. Do not paste the values into chat.

## Tests once it is up
| # | Test | Expected |
|---|---|---|
| S1 | Open the staging address in a private window | Access sign-in page, not the app |
| S2 | `curl -i <address>/api/me` with no cookie | Redirect to `cloudflareaccess.com` or 403 from Access; no JSON |
| S3 | Sign in as CJ, open `<address>/api/me` | `{"email": ...}` with CJ's address |
| S4 | Signed in, run `fetch('/api/me',{headers:{'X-Test-Email':'someone@example.com'}}).then(r=>r.json())` in the console | Still CJ's address: the dev header is ignored on Cloudflare |
| S5 | Temporarily add a second address you own to the Access policy (not to `ALLOWED_EMAILS`), sign in with it | App shows "No access"; `/api/me` returns 403. Remove the address afterwards |
| S6 | Let the session expire, make an edit, reconnect | "Signed out" banner, edit kept as unsynced; after Sign in it syncs once |
| S7 | Pixel 10a: open the address in Chrome, sign in, install the app | Record whether install works (see open question 1) |
| S8 | Phone and Windows edit the same task title | Conflict banner on the second device, no silent loss |
| S9 | Phone: capture a task, time from app open to saved | Under 5 s (M1 acceptance) |

Each result goes in `TEST_PLAN.md` with device and date. A desktop result is never recorded as a phone pass.

## Open questions
1. **PWA install behind Access.** Chrome fetches the web app manifest without cookies unless the manifest link has `crossorigin="use-credentials"`, so behind Access the manifest request may be redirected to the sign-in page and install may fail. The planned fix was Access bypass rules for `manifest.webmanifest`, icons and `sw.js`; path-level bypass may not be available for the workers.dev toggle. If S7 fails, the low-risk fix is `useCredentials: true` in the VitePWA options (`vite.config.ts`, not a protected file). Test before changing.
2. **Plan tier.** Still to confirm in Workers & Pages > Plans.
3. **Production.** Not prepared. Needs its own approval, a decision on custom domain versus workers.dev, and Google as the Access login method (D-004).

## Removing staging
Dashboard: **Workers & Pages** > **personal-os-staging** > **Settings** > **Delete**. This deletes the Worker and its Durable Object data (staging test data only). Then delete the Access application in Zero Trust > Access > Applications. Claude does not run `wrangler delete`.
