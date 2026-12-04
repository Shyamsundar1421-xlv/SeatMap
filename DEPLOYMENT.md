# SeatMap Production Deployment Guide (Vercel + Persistent Backend)

SeatMap is a movie ticket booking and seat-selection web application built with **React 19 + Vite 8 + Tailwind CSS 4** on the frontend and **Express 4 + Node.js 22 (`node:sqlite` WAL)** on the backend.

---

## 1. Architecture & Why Backend Hosting Is Separate From Vercel

| Component | Technology | Where It Runs |
|---|---|---|
| Frontend SPA | React 19, TypeScript, Vite (`npm run build` -> `dist/`, including `dist/src/assets/`) | **Vercel** (Global CDN + `vercel.json` SPA rewrites) |
| Backend API | Express 4 (`server.ts`, Node 22 native TypeScript) | **Persistent Node.js 22 Host** (Render Web Service, Railway, or Fly.io) |
| Database | SQLite WAL (`node:sqlite` in `server/db.ts`, path via `SEATMAP_DB_PATH`) | **Attached Persistent Disk** on the backend host (e.g., `/var/data/seatmap.db`) |

**Critical Database & Serverless Constraint:**
- SeatMap's backend stores bookings, 5-minute temporary seat holds, idempotency keys, and `idx_booking_seats_active_unique` inside a persistent SQLite WAL file (`node:sqlite`).
- **Vercel Serverless Functions do NOT persist local SQLite files** across invocations or cold starts, and multi-lambda concurrency breaks SQLite locking.
- Therefore:
  1. Deploy the **Frontend SPA** on **Vercel** (`vercel.json` is configured).
  2. Host the **Express + SQLite backend (`server.ts` + `server/db.ts`)** on a stateful Node 22 service with persistent storage (**Render Web Service + Disk**, **Railway + Volume**, or **Fly.io + Volume**), and set `VITE_API_BASE_URL` on Vercel to point to that backend URL.
  3. *(Alternative single-service option)*: Deploy both frontend + backend together on Render/Railway/Fly.io using `npm ci && npm run build` and `npm run start` with `VITE_API_BASE_URL=""`.
  4. *(Future serverless option)*: If you want everything hosted on Vercel later without an external Node server, migrate `server/db.ts` from `node:sqlite` to a hosted PostgreSQL database (Neon, Supabase, or Google Cloud SQL).

---

## 2. Step-by-Step Deployment Instructions

### Step A: Upload Repository to GitHub
Make sure local database files (`data/`) and `.env` remain untracked (already configured in `.gitignore`).

```bash
git init
git add .
git commit -m "Prepare SeatMap for Vercel frontend + persistent backend deployment"
git branch -M main
git remote add origin https://github.com/<your-username>/<your-repo>.git
git push -u origin main
```

### Step B: Deploy Backend API + Persistent Database (Render / Railway / Fly.io)
Deploy the backend first so you have its live HTTPS URL for Vercel.

- **Root Directory**: `.` (repository root)
- **Node Version**: `22.x` (`package.json` includes `"engines": { "node": "22.x" }`)
- **Build Command**: `npm ci` (or `npm ci && npm run build` if serving health/SPA too)
- **Start Command**: `npm run start` (`node server.ts`)
- **Health Check Path**: `/api/health` (returns HTTP `200` `{"ok":true,"database":"sqlite","status":"ready",...}`)
- **Persistent Disk / Volume**: Mount persistent disk at `/var/data`
- **Instance Count**: `1` (required for single-node SQLite WAL + in-memory rate limiting)
- **Backend Environment Variables**:
  - `NODE_ENV=production`
  - `SEATMAP_DB_PATH=/var/data/seatmap.db`
  - `APP_URL=https://<your-backend-domain>`
  - `ALLOWED_ORIGIN=https://<your-vercel-project>.vercel.app` *(comma-separate multiple origins such as custom domain + preview domain if needed)*

### Step C: Deploy Frontend to Vercel
1. Go to **Vercel Dashboard → Add New → Project** and import your GitHub repository.
2. Confirm Project Settings (auto-detected from `vercel.json`):
   - **Framework Preset**: `Vite`
   - **Build Command**: `npm run build`
   - **Output Directory**: `dist`
   - **Install Command**: `npm ci` (default)
3. Add **Vercel Environment Variable** (for Production & Preview as needed):
   - `VITE_API_BASE_URL` = `https://<your-backend-domain>` *(no trailing slash)*
4. Click **Deploy**.
5. Once Vercel assigns your live URL (e.g. `https://seatmap.vercel.app`), verify `ALLOWED_ORIGIN` on your backend host matches that exact origin (`https://seatmap.vercel.app`), and trigger a backend restart/redeploy if you updated `ALLOWED_ORIGIN`.

---

## 3. Environment Variables Reference

See `.env.example` for defaults. Only `VITE_*` variables are included in the browser bundle; zero secrets exist in SeatMap's frontend or backend runtime.

| Variable | Where Set | Required | Purpose |
|---|---|---|---|
| `VITE_API_BASE_URL` | Vercel (Build-time) | Yes for Vercel | Public HTTPS base URL of the Express API (e.g., `https://seatmap-api.onrender.com`) |
| `NODE_ENV` | Backend Host | Yes (`production`) | Enables optimized static serving and production mode |
| `PORT` | Backend Host | Platform-injected | Port Express listens on (`0.0.0.0:$PORT`, defaults to `3000`) |
| `SEATMAP_DB_PATH` | Backend Host | Yes on cloud | Path to persistent SQLite file on mounted volume (`/var/data/seatmap.db`) |
| `ALLOWED_ORIGIN` | Backend Host | Yes for Vercel | Exact Vercel frontend origin(s) permitted by CORS |
| `APP_URL` | Backend Host | Recommended | Backend public URL (also admitted to CORS allowlist) |

---

## 4. Database, Migrations & Security Controls

- **Automatic Non-Destructive Schema & Seeding**: On startup, `createSeatMapDatabase()` (`server/db.ts`) enables `WAL` + `foreign_keys = ON`, runs non-destructive schema migrations, and syncs the 5-cinema / 22-movie catalog via `INSERT ... ON CONFLICT DO UPDATE` without erasing user bookings (`is_seed = 0`).
- **Concurrency & Holds**: Seat holds (`5 min`) and booking confirmations execute inside `BEGIN IMMEDIATE` SQLite transactions guarded by `idx_booking_seats_active_unique` (`(showtime_id, seat_id) WHERE status = 'ACTIVE'`) and `Idempotency-Key` replay support.
- **Route & Refresh Support on Vercel**: `vercel.json` rewrites `/((?!api/).*)` to `/index.html`, and `src/App.tsx` synchronizes URL paths (`/`, `/movies`, `/movies/:id`, `/book/:id/:showtimeId`, `/checkout`, `/confirmation`, `/bookings`, `/account`, `/info/:section`) with `popstate` support for browser refresh and Back/Forward navigation.
- **Backup Recommendation**:
  ```bash
  sqlite3 /var/data/seatmap.db ".backup '/var/backups/seatmap-$(date +%F).db'"
  ```

---

## 5. Pre-Launch Verification & Status

### Local Verification Commands
```bash
npm run lint
npx tsx --test tests/seatmap.test.ts
npm run build
NODE_ENV=production PORT=3456 SEATMAP_DB_PATH=/tmp/seatmap-prod.db npm run start
```

### Status Distinction
- **Completed in Repository**: `vercel.json`, SPA URL route syncing (`src/App.tsx`), API non-JSON error handling (`src/utils/api.ts`), CORS origin normalization (`server.ts`), persistent disk env support (`SEATMAP_DB_PATH`), TypeScript check, Vite production bundle (`dist/`), and 28 automated tests.
- **Manual Steps Required**: Pushing to GitHub, deploying the backend service + persistent disk (`Render`/`Railway`/`Fly.io`), importing the repo into Vercel with `VITE_API_BASE_URL`, setting `ALLOWED_ORIGIN` on the backend, and running live curl/browser checks against the generated public URLs.
