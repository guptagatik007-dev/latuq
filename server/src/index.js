import cors from 'cors';
import express from 'express';
import db, { initDb } from './db.js';
import schedulesRouter from './routes/schedules.js';
import segmentsRouter from './routes/segments.js';
import sessionsRouter from './routes/sessions.js';
import tasksRouter from './routes/tasks.js';

const PORT = Number(process.env.PORT) || 3001;

initDb();

const app = express();
app.use(cors());
app.use(express.json());

// Health check & DB connectivity verification
app.get('/api/focus/health', (_req, res) => {
  const tables = db
    .prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name ASC")
    .all()
    .map((r) => r.name);

  res.json({
    ok: true,
    service: 'latuq',
    tables,
    timestamp: new Date().toISOString(),
  });
});

// Phase 2 modular routes under /api/focus/*
app.use('/api/focus/tasks', tasksRouter);
app.use('/api/focus/segments', segmentsRouter);
app.use('/api/focus/schedules', schedulesRouter);
app.use('/api/focus/sessions', sessionsRouter);

// Error handler
app.use((err, _req, res, _next) => {
  console.error('[latuq] Error:', err);
  res.status(500).json({ error: err.message || 'Internal server error' });
});

app.listen(PORT, () => {
  console.log(`[latuq] Server listening on http://localhost:${PORT}`);
});
