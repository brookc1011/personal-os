# Staging (D-008)

Status 2026-11-30: **deployed** (step A done on CJ's yes, from commit `86104bd`). Worker `personal-os-staging` on the personal Cloudflare account, workers.dev address as printed by the deploy (kept out of the repo). Checked after deploy: `/` returns 200 (app shell, public until step B), `/api/me` returns 401, also with an `X-Test-Email` header. Steps B to D done by CJ the same day: Access added from the Worker's **Access** tab ("Protect this Worker behind Access", scope **All traffic**, pre-configured policy **Cloudflare account**, so only members of this Cloudflare account get in), then the three secrets. After that, unauthenticated requests to every path, including `manifest.webmanifest` and `sw.js`, redirect to Access sign-in. Each later deploy needs its own yes.

Redeployed 2026-11-30 on CJ's yes (version `852a392f`, uncommitted `vite.config.ts` change) to fix a sign-in loop: the service worker answered `/cdn-cgi/access/authorized` from cache, so Access never set its cookie. The worker now leaves `/cdn-cgi/*` to the network, and the manifest is requested with credentials. Checked after redeploy: the three secret names are still present; `/`, `/api/me`, manifest and `sw.js` still 302 to Access sign-in; `/cdn-cgi/access/authorized` with no nonce gets Cloudflare's own 400, not the app. Anyone who opened staging before this must unregister the old service worker once (DevTools > Application > Service workers > Unregister).

Note on the policy: the dashboard offered only "Cloudflare account" and "Email domain". Email domain was not used because the domain is gmail.com, which would let any Gmail user past Access. Test S5 needs a policy that admits a second address; add one in Zero Trust when running it.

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
Steps B and C were written from Cloudflare's documentation before the deploy. The flow actually used on 2026-11-30 was: **Workers & Pages** > **personal-os-staging** > **Access** tab > **Protect this Worker behind Access** > scope **All traffic** > pre-configured policy **Cloudflare account**; the AUD tag and team domain were shown there. Login method offered: Cloudflare sign-in. Use that flow next time; B and C below are kept for reference. If a label differs, stop and tell me what you see.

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
| S4 | Dev header ignored on Cloudflare | Not runnable behind Access: a custom header makes Chrome send a preflight without cookies, which Access redirects. Covered instead by `tests/auth.test.ts` (with `DEV_AUTH` not `"true"`, `X-Test-Email` is never read) and the post-deploy curl check (`/api/me` with the header returned 401 before Access) |
| S5 | Temporarily add a second address you own to the Access policy (not to `ALLOWED_EMAILS`), sign in with it | App shows "No access"; `/api/me` returns 403. Remove the address afterwards |
| S6 | Let the session expire, make an edit, reconnect | "Signed out" banner, edit kept as unsynced; after Sign in it syncs once |
| S7 | Pixel 10a: open the address in Chrome, sign in, install the app | Record whether install works (see open question 1) |
| S8 | Phone and Windows edit the same task title | Conflict banner on the second device, no silent loss |
| S9 | Phone: capture a task, time from app open to saved | Under 5 s (M1 acceptance) |

Each result goes in `TEST_PLAN.md` with device and date. A desktop result is never recorded as a phone pass.

Results so far (2026-11-30): S1, S2 pass at HTTP level; S3 pass (Windows, Chrome); S4 replaced by unit tests; S5 to S9 not run.

## How to run S5 to S9 (CJ)
Report back what each check showed. Never paste an email address or the staging address into chat.

**S5, second address gets "No access"**
1. one.dash.cloudflare.com > **Settings** > **Authentication** > **Login methods** > **Add new** > **One-time PIN** (skip if listed). Stop if any charge or payment method appears.
2. **Access** > **Applications** > `personal-os-staging` > **Policies** > **Add a policy**, name `S5 test`, Action **Allow**, Include **Emails** = a second address you own. Save.
3. In the application's **Login methods** tab, tick **One-time PIN** alongside Cloudflare. Save.
4. Private Chrome window > staging address > **One-time PIN** > second address > code from email.
5. Check: app shows **No access**. Then `/api/me` in the same window shows `{"error":"forbidden"}`.
6. Undo: delete the `S5 test` policy and untick One-time PIN on the application.

**S6, session expiry keeps the edit**
1. Signed in on Windows, app shows Synced.
2. F12 > **Application** > **Cookies** > the staging address. Delete the cookie named `CF_Authorization`. Close DevTools.
3. Capture a task, for example "S6 test".
4. Check: a "Signed out" banner appears and the task shows as not yet synced. Note the exact banner text if it says something else (for example "Offline").
5. Click **Sign in**, sign in again.
6. Check: header returns to Synced and "S6 test" appears once, not twice.

**S7, install on the Pixel 10a**
1. On the phone, open Chrome, go to the staging address, sign in with Cloudflare.
2. Chrome menu (⋮) > **Install app** (or **Add to home screen**, then **Install**). Note which wording appeared.
3. Open Personal OS from the home screen.
4. Check: it opens full screen without the Chrome address bar, signed in, header Synced. If install was not offered or the installed app shows the sign-in page in a loop, note that.

**S8, same task edited on two devices**
1. On Windows and the phone, open the same task's detail.
2. On Windows, change the title to "Title A" and save. Wait until Synced.
3. On the phone, without going back to the list, change the title to "Title B" and save.
4. Check: the phone shows a conflict banner offering both titles; nothing is silently overwritten. Pick one.
5. Check: after both show Synced, both devices show the title you picked.

**S9, capture speed on the phone**
1. Swipe Personal OS away so it is fully closed.
2. Start a stopwatch as you tap the home-screen icon.
3. Type a short task and save it.
4. Stop when it appears in the list. Record the seconds and whether this was the first open of the day.
5. Pass is under 5 seconds (M1 acceptance).

## Open questions
1. **PWA install behind Access.** Chrome fetches the web app manifest without cookies unless the manifest link has `crossorigin="use-credentials"`, so behind Access the manifest request may be redirected to the sign-in page and install may fail. The planned fix was Access bypass rules for `manifest.webmanifest`, icons and `sw.js`; path-level bypass may not be available for the workers.dev toggle. Update 2026-11-30: the console showed the manifest request blocked behind Access, so `useCredentials: true` is now set in the VitePWA options and deployed. Install itself is still untested until S7.
2. **Plan tier.** Still to confirm in Workers & Pages > Plans.
3. **Production.** Not prepared. Needs its own approval, a decision on custom domain versus workers.dev, and Google as the Access login method (D-004).

## Removing staging
Dashboard: **Workers & Pages** > **personal-os-staging** > **Settings** > **Delete**. This deletes the Worker and its Durable Object data (staging test data only). Then delete the Access application in Zero Trust > Access > Applications. Claude does not run `wrangler delete`.
