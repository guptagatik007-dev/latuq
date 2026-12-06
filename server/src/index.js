import cors from 'cors';
import express from 'express';
import { asyncHandler, initDb, isTurso, queryAll } from './db.js';
import gcalRouter from './routes/gcal.js';
import schedulesRouter from './routes/schedules.js';
import segmentsRouter from './routes/segments.js';
import sessionsRouter from './routes/sessions.js';
import tasksRouter from './routes/tasks.js';

const PORT = Number(process.env.PORT) || 3001;

const allowedOrigins = (process.env.CLIENT_URL || 'http://localhost:5173')
  .split(',')
  .map((o) => o.trim())
  .filter(Boolean);

const app = express();
app.use(
  cors({
    origin(origin, callback) {
      // Allow non-browser requests (curl, server-to-server) or configured CLIENT_URL origins
      if (!origin || allowedOrigins.includes(origin) || allowedOrigins.includes('*')) {
        return callback(null, true);
      }
      return callback(new Error(`Origin ${origin} not allowed by CORS`));
    },
    credentials: true,
  })
);
app.use(express.json());

// Health check & DB connectivity verification
app.get(
  '/api/focus/health',
  asyncHandler(async (_req, res) => {
    const rows = await queryAll(
      "SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name ASC"
    );
    const tables = rows.map((r) => r.name);

    res.json({
      ok: true,
      service: 'latuq',
      db: isTurso ? 'turso' : 'local-sqlite',
      tables,
      timestamp: new Date().toISOString(),
    });
  })
);

// Modular routes under /api/focus/*
app.use('/api/focus', gcalRouter);
app.use('/api/focus/tasks', tasksRouter);
app.use('/api/focus/segments', segmentsRouter);
app.use('/api/focus/schedules', schedulesRouter);
app.use('/api/focus/sessions', sessionsRouter);

// Error handler
app.use((err, _req, res, _next) => {
  console.error('[latuq] Error:', err);
  res.status(500).json({ error: err.message || 'Internal server error' });
});

async function startServer() {
  await initDb();
  app.listen(PORT, () => {
    console.log(`[latuq] Server listening on http://localhost:${PORT} (${isTurso ? 'Turso' : 'local SQLite'})`);
  });
}

startServer().catch((err) => {
  console.error('[latuq] Failed to initialize database:', err);
  process.exit(1);
});
