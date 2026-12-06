# Latuq — Standalone Productivity App

A standalone Superfocus-inspired productivity web app featuring goal-tagged tasks, sub-timeline segment splitting, daily time-blocking, and a timestamp-accurate focus timer.

## Tech Stack
- **Backend:** Node.js, Express, `better-sqlite3` (`server/data/focus.db`)
- **Frontend:** React, Vite, Tailwind CSS v4

## Quick Start

```bash
# 1. Install dependencies
npm --prefix server install
npm --prefix client install

# 2. Start the Express API (port 3001)
npm run dev:server

# 3. In a second terminal, start the Vite client (port 5173)
npm run dev:client
```

## Keyboard Shortcuts
- `1` / `2` / `3` — Switch between **Tasks**, **Schedule**, and **Focus** views
- `N` — Focus the **New Task** input (in Tasks view)
- `Space` — Start / Pause / Resume the timer (in Focus view)
- `?` — Toggle keyboard shortcuts legend
- `Esc` — Close open modals or exit Zen mode

## `myHub` Integration-Ready Architecture
- All backend endpoints are prefixed with `/api/focus/*` (`/api/focus/tasks`, `/api/focus/segments`, `/api/focus/schedules`, `/api/focus/sessions`, `/api/focus/health`).
- Core SQLite tables (`tasks`, `schedules`, `focus_sessions`) include a nullable `user_id TEXT` column so `myHub` authentication can be attached without schema breaking changes.
- Frontend API wrappers and UI components are self-contained under `client/src/api/` and `client/src/components/`.
