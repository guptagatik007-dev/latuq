# Latuq — Multi-Stage Daily Planner

A multi-day, multi-stage task planner anchored to Google Calendar, built for laptop and Android (installable PWA now, Capacitor-ready via `mobile-assets/android/`).

## Tech Stack
- **Frontend (Vercel):** React, Vite, Tailwind CSS v4, `vite-plugin-pwa`
- **Backend (Render):** Node.js, Express, `googleapis`
- **Database (Turso):** `@libsql/client` with automatic local SQLite fallback (`server/data/latuq.db`)

## Local Development

```bash
# 1. Install dependencies
npm --prefix server install
npm --prefix client install

# 2. (Optional) Copy .env.example to .env if configuring Turso or Google Calendar locally
cp .env.example .env

# 3. Start the Express API (port 3001)
npm run dev:server

# 4. In a second terminal, start the Vite client (port 5173)
npm run dev:client
```

## Production Deployment (Turso + Render + Vercel)

### 1. Turso Database
1. Create a database in [Turso](https://turso.tech/) (`turso db create latuq`).
2. Copy the libSQL URL (`TURSO_DATABASE_URL`) and generate an auth token (`TURSO_AUTH_TOKEN`).
   - Tables (`tasks`, `task_segments`, `schedules`, `focus_sessions`, `oauth_tokens`) are auto-created on server startup.

### 2. Render Backend (`render.yaml`)
1. Connect this repository in Render and deploy using [render.yaml](render.yaml) (or create a Web Service with `rootDir: server`, `buildCommand: npm install`, `startCommand: npm start`).
2. Set the environment variables in Render:
   - `CLIENT_URL`: your Vercel URL (e.g. `https://latuq.vercel.app`)
   - `TURSO_DATABASE_URL` & `TURSO_AUTH_TOKEN`
   - `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI` (`https://<your-render-service>.onrender.com/api/focus/auth/google/callback`)
3. Verify health at `https://<your-render-service>.onrender.com/api/focus/health`.

### 3. Vercel Frontend (`vercel.json`)
1. Import this repository in Vercel; [vercel.json](vercel.json) configures `client/` build & output (`client/dist`).
2. Set the environment variable in Vercel:
   - `VITE_API_URL`: your Render backend URL (e.g. `https://<your-render-service>.onrender.com`, without trailing slash)
3. Redeploy so `VITE_API_URL` is baked into the client bundle.

### 4. Google Cloud Console (OAuth2 + 2-Way Calendar Sync)
1. Create/select a project in [Google Cloud Console](https://console.cloud.google.com/).
2. Enable **Google Calendar API**.
3. Configure **OAuth consent screen** (External; add your Google account under **Test users** while in testing).
4. Create **OAuth client ID** (Web application) and add **Authorized redirect URIs**:
   - Local: `http://localhost:3001/api/focus/auth/google/callback`
   - Production: `https://<your-render-service>.onrender.com/api/focus/auth/google/callback`
5. Put the Client ID and Client Secret into your Render (and local) env vars.

### 5. Android PWA Installability
- Open the deployed Vercel HTTPS URL in Chrome on Android and tap **Install app** / **Add to Home screen** (`display: standalone`, maskable icon, and offline precache via `vite-plugin-pwa`).
- Native Android launcher assets are archived in `mobile-assets/android/` for future Capacitor APK packaging.

## API Routes (`/api/focus/*`)
- `GET /api/focus/health`
- `GET/POST /api/focus/tasks`, `PATCH/DELETE /api/focus/tasks/:id`
- `POST /api/focus/tasks/:id/segments`, `PATCH/DELETE /api/focus/segments/:id`
- `GET/POST /api/focus/schedules`, `PATCH/DELETE /api/focus/schedules/:id`, `POST /api/focus/schedules/rollover`
- `GET /api/focus/sessions/active`, `POST /api/focus/sessions/start`, `PATCH /api/focus/sessions/:id/{pause,resume,complete}`, `GET /api/focus/sessions/summary`
- `GET /api/focus/auth/google`, `/callback`, `/status`, `POST /disconnect`, `GET /gcal/calendars`, `POST /gcal/calendar`, `GET /gcal/events`
