import { Router } from 'express';
import db, { createId } from '../db.js';

const router = Router();
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

// GET /api/focus/sessions/active
router.get('/active', (req, res) => {
  const userId = req.query.user_id || null;
  const sql = `
    SELECT * FROM focus_sessions
    WHERE status IN ('active', 'paused')
    ${userId ? 'AND user_id = ?' : ''}
    ORDER BY started_at DESC
    LIMIT 1
  `;
  const session = userId ? db.prepare(sql).get(userId) : db.prepare(sql).get();
  res.json(session || null);
});

// POST /api/focus/sessions/start
router.post('/start', (req, res) => {
  const { task_id, segment_id = null, user_id = null } = req.body;

  if (!task_id) return res.status(400).json({ error: 'task_id is required' });
  const task = db.prepare('SELECT id FROM tasks WHERE id = ?').get(task_id);
  if (!task) return res.status(404).json({ error: 'Task not found' });

  if (segment_id) {
    const seg = db
      .prepare('SELECT id FROM task_segments WHERE id = ? AND task_id = ?')
      .get(segment_id, task_id);
    if (!seg) return res.status(404).json({ error: 'Segment not found for this task' });
  }

  const id = createId();
  const started_at = new Date().toISOString();

  db.prepare(`
    INSERT INTO focus_sessions (id, task_id, segment_id, started_at, ended_at, paused_secs, paused_at, status, user_id)
    VALUES (?, ?, ?, ?, NULL, 0, NULL, 'active', ?)
  `).run(id, task_id, segment_id || null, started_at, user_id);

  res.status(201).json(db.prepare('SELECT * FROM focus_sessions WHERE id = ?').get(id));
});

// PATCH /api/focus/sessions/:id/pause
router.patch('/:id/pause', (req, res) => {
  const { id } = req.params;
  const session = db.prepare('SELECT * FROM focus_sessions WHERE id = ?').get(id);
  if (!session) return res.status(404).json({ error: 'Session not found' });
  if (session.status !== 'active') {
    return res.status(400).json({ error: `Cannot pause session with status '${session.status}'` });
  }

  const paused_at = new Date().toISOString();
  db.prepare(`UPDATE focus_sessions SET status = 'paused', paused_at = ? WHERE id = ?`).run(paused_at, id);

  res.json(db.prepare('SELECT * FROM focus_sessions WHERE id = ?').get(id));
});

// PATCH /api/focus/sessions/:id/resume
router.patch('/:id/resume', (req, res) => {
  const { id } = req.params;
  const session = db.prepare('SELECT * FROM focus_sessions WHERE id = ?').get(id);
  if (!session) return res.status(404).json({ error: 'Session not found' });
  if (session.status !== 'paused') {
    return res.status(400).json({ error: `Cannot resume session with status '${session.status}'` });
  }

  let addedPauseSecs = 0;
  if (session.paused_at) {
    addedPauseSecs = Math.max(0, Math.round((Date.now() - Date.parse(session.paused_at)) / 1000));
  }

  const newPausedSecs = (session.paused_secs || 0) + addedPauseSecs;
  db.prepare(`
    UPDATE focus_sessions SET status = 'active', paused_secs = ?, paused_at = NULL WHERE id = ?
  `).run(newPausedSecs, id);

  res.json(db.prepare('SELECT * FROM focus_sessions WHERE id = ?').get(id));
});

// PATCH /api/focus/sessions/:id/complete
router.patch('/:id/complete', (req, res) => {
  const { id } = req.params;
  const session = db.prepare('SELECT * FROM focus_sessions WHERE id = ?').get(id);
  if (!session) return res.status(404).json({ error: 'Session not found' });
  if (session.status === 'completed' || session.status === 'aborted') {
    return res.status(400).json({ error: `Session already ${session.status}` });
  }

  const targetStatus = req.body?.status === 'aborted' ? 'aborted' : 'completed';
  const ended_at = new Date().toISOString();

  let totalPausedSecs = session.paused_secs || 0;
  if (session.status === 'paused' && session.paused_at) {
    totalPausedSecs += Math.max(0, Math.round((Date.parse(ended_at) - Date.parse(session.paused_at)) / 1000));
  }

  db.prepare(`
    UPDATE focus_sessions
    SET status = ?, ended_at = ?, paused_secs = ?, paused_at = NULL
    WHERE id = ?
  `).run(targetStatus, ended_at, totalPausedSecs, id);

  res.json(db.prepare('SELECT * FROM focus_sessions WHERE id = ?').get(id));
});

// GET /api/focus/sessions/summary?date=YYYY-MM-DD
router.get('/summary', (req, res) => {
  const date = req.query.date || new Date().toISOString().slice(0, 10);
  if (!DATE_RE.test(date)) {
    return res.status(400).json({ error: 'Invalid date format. Expected YYYY-MM-DD' });
  }
  const userId = req.query.user_id || null;

  const sql = `
    SELECT * FROM focus_sessions
    WHERE started_at LIKE ?
    ${userId ? 'AND user_id = ?' : ''}
    ORDER BY started_at DESC
  `;
  const rows = userId
    ? db.prepare(sql).all(`${date}%`, userId)
    : db.prepare(sql).all(`${date}%`);

  let totalFocusedSecs = 0;
  let completedCount = 0;

  for (const s of rows) {
    if (s.status === 'completed') {
      completedCount += 1;
      const endMs = s.ended_at ? Date.parse(s.ended_at) : Date.now();
      const startMs = Date.parse(s.started_at);
      const activeSecs = Math.max(0, Math.round((endMs - startMs) / 1000) - (s.paused_secs || 0));
      totalFocusedSecs += activeSecs;
    }
  }

  res.json({
    date,
    session_count: completedCount,
    total_focused_seconds: totalFocusedSecs,
    total_focused_mins: Math.round((totalFocusedSecs / 60) * 10) / 10,
    sessions: rows,
  });
});

export default router;
