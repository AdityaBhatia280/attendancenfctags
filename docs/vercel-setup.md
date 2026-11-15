# Deploy to Vercel, then use NFC or QR

Use **Vercel for the website/API** and **hosted PostgreSQL for accounts and attendance**. The development database on your PC cannot be used by Vercel. Your PC can be switched off after the hosted system is configured.

## 1. Create the hosted database

Create a PostgreSQL project with a provider supporting `btree_gist`, such as Neon. Keep both its **pooled connection string** for the Vercel runtime and **direct connection string** for owner-run migrations/bootstrap. Retain the provider's TLS parameters. Never replace them with `rejectUnauthorized: false`.

Use a new production database. Do not run the fictional development seed there. Real roster members will be added/imported after the first administrator is created. Local fictional accounts are not automatically transferred to production.

## 2. Push the source to GitHub

This folder is not currently a Git repository. Create a private GitHub repository, then use VS Code Source Control → Initialize Repository → Publish to GitHub, or the normal Git CLI. Review the staged files before publishing. `.env*` (except the example), `.local/`, `.data/`, generated `public/`, `.vercel/` and `node_modules/` are ignored. These include the local database and generated development passwords; they must not be uploaded.

## 3. Import it into Vercel

Choose Add New → Project → the GitHub repository. Use the repository root, the **Express** framework preset, Node **22.x**, and the tracked build command **`npm run build:vercel`**. Do not override this project to a frontend-only Vite deployment. The root `app.ts` exports the Express backend. The build copies the generated frontend into `public/` for Vercel's static CDN, with SPA routes served by Express. No `npm start` daemon or embedded database runs inside Vercel.

Add these project environment variables for **Production**:

| Name | Value |
| --- | --- |
| DATABASE_URL | Hosted provider's pooled PostgreSQL URL, including TLS options |
| SESSION_SECRET | A new random 48-byte-or-longer secret, retained across redeploys |
| APP_URL | Exact canonical production HTTPS origin shown for your Vercel project |
| PUBLIC_URL | The same stable HTTPS origin; used to generate the NFC/QR URL |
| RECOVERY_CONTACT | Your real administrator/team support contact |
| NODE_ENV | production |
| DB_POOL_MAX | 3 (optional; this is already the Vercel default) |

Generate SESSION_SECRET locally with `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`. Store it in Vercel and your protected recovery records. A stable `your-project.vercel.app` production domain is usable; a controlled custom team domain is preferable if you want to move hosts later. Use the stable production domain, not a different preview URL for each commit. If the first deployment's assigned domain differs from what you entered, correct APP_URL/PUBLIC_URL and redeploy before using attendance or printing the QR.

For Preview deployments, use a separate test database and that preview's matching origin. Do not point unreviewed preview code at the live attendance database.

## 4. Migrate and create the first admin

On your computer create an ignored `.env.production.local` containing the **direct** database URL, the same production SESSION_SECRET/APP_URL/PUBLIC_URL/RECOVERY_CONTACT, `NODE_ENV=production`, and a one-time strong `BOOTSTRAP_PASSWORD` (12+ characters). This file is for owner administration and must stay private.

From this repository:

```powershell
node --env-file=.env.production.local --import tsx scripts/migrate.ts
node --env-file=.env.production.local --import tsx scripts/admin.ts your-real-email First Last
```

Use your actual email/name. After bootstrap, remove BOOTSTRAP_PASSWORD from that private file. The script refuses to create another bootstrap admin once one exists. Do not run `db:seed`. For later schema changes, take a verified backup and run migrations before releasing code that needs them; migrations intentionally do not run on every function request or automatically against arbitrary preview databases.

## 5. Verify the hosted app

Deploy/redeploy, open `/api/health` and check `ok: true`, then sign in at `/admin` with your production account. Add/import approved members and deliver their invitation links through a trusted channel. Test two real accounts separately, reload, check in/out, and inspect persisted history. Configure Vercel's production access settings so team members can reach the login page; the app's own login still protects attendance records. Test an incognito browser before putting up the sign.

An actual Vercel deployment has not been performed by this code change. The build/entry point can be checked locally, but provider routing, TLS, environment variables and hosted database connectivity must be verified on the deployed project.

## 6. Print the QR fallback

After PUBLIC_URL is set correctly, open **Admin → Settings → The shared NFC sticker**:

1. Copy the displayed `/tap/room` URL to the NFC sticker.
2. Download the QR SVG or choose **Print entrance sign**.
3. Print it next to the sticker. Test the QR with a phone camera and the NFC sticker with NFC.

Both encode the **identical URL**. Either opens the account's attendance screen, identifies the signed-in member and offers Check in or Check out. Neither immediately logs attendance just because a URL was scanned. No separate QR reader inside the app is required. QR is a fallback for NFC reading/device support; both still need internet access to the website. A forwarded/bookmarked URL is equivalent to a scan and does not prove location.

## 7. Scheduled reminders

The website calculates stale-session status on every relevant read/action even when no scheduler is configured. Core attendance does not depend on the reminder job. Background in-app reminders and persisted review flags still require `npm run jobs` on a protected scheduled runner using the production environment; no browser tab or always-on member PC is required when using a hosted runner.

Vercel's legacy Hobby Cron Jobs run at most daily, so they do **not** satisfy the documented five-minute reminder cadence. This change does not install a misleading five-minute Hobby cron. Arrange a suitable external scheduled runner or supported paid scheduler before expecting timely reminders. Jobs are idempotent and never invent checkouts or credited time. See deployment.md for backup/restore and jobs.

Official references: [Express on Vercel](https://vercel.com/docs/frameworks/backend/express), [Neon connection pooling](https://neon.com/docs/connect/connection-pooling), [Neon btree_gist](https://neon.com/docs/extensions/btree_gist), [Vercel Cron limits](https://vercel.com/docs/schedules/cron-jobs/usage-and-pricing).
