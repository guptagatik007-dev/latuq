import { Router } from 'express';
import db, { createId } from '../db.js';

const router = Router();
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

// GET /api/focus/schedules?date=YYYY-MM-DD
router.get('/', (req, res) => {
  const date = req.query.date || new Date().toISOString().slice(0, 10);
  if (!DATE_RE.test(date)) {
    return res.status(400).json({ error: 'Invalid date format. Expected YYYY-MM-DD' });
  }
  const userId = req.query.user_id || null;

  const sql = `
    SELECT s.*, t.title AS task_title, t.goal_tag AS goal_tag, t.status AS task_status
    FROM schedules s
    JOIN tasks t ON s.task_id = t.id
    WHERE s.date = ?
    ${userId ? 'AND s.user_id = ?' : ''}
    ORDER BY s.start_time ASC
  `;

  const rows = userId
    ? db.prepare(sql).all(date, userId)
    : db.prepare(sql).all(date);

  res.json(rows);
});

// POST /api/focus/schedules
router.post('/', (req, res) => {
  const { task_id, date, start_time, end_time, user_id = null } = req.body;

  if (!task_id) return res.status(400).json({ error: 'task_id is required' });
  const task = db.prepare('SELECT id FROM tasks WHERE id = ?').get(task_id);
  if (!task) return res.status(404).json({ error: 'Referenced task not found' });

  if (!date || !DATE_RE.test(date)) {
    return res.status(400).json({ error: 'date must be YYYY-MM-DD' });
  }
  if (!start_time || !TIME_RE.test(start_time) || !end_time || !TIME_RE.test(end_time)) {
    return res.status(400).json({ error: 'start_time and end_time must be HH:MM (24h)' });
  }
  if (start_time >= end_time) {
    return res.status(400).json({ error: 'end_time must be after start_time' });
  }

  const id = createId();
  db.prepare(`
    INSERT INTO schedules (id, task_id, date, start_time, end_time, user_id)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(id, task_id, date, start_time, end_time, user_id);

  const created = db
    .prepare(`
      SELECT s.*, t.title AS task_title, t.goal_tag AS goal_tag, t.status AS task_status
      FROM schedules s
      JOIN tasks t ON s.task_id = t.id
      WHERE s.id = ?
    `)
    .get(id);

  res.status(201).json(created);
});

// PATCH /api/focus/schedules/:id
router.patch('/:id', (req, res) => {
  const { id } = req.params;
  const existing = db.prepare('SELECT * FROM schedules WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'Schedule block not found' });

  const task_id = req.body.task_id !== undefined ? req.body.task_id : existing.task_id;
  const date = req.body.date !== undefined ? req.body.date : existing.date;
  const start_time = req.body.start_time !== undefined ? req.body.start_time : existing.start_time;
  const end_time = req.body.end_time !== undefined ? req.body.end_time : existing.end_time;

  if (!db.prepare('SELECT id FROM tasks WHERE id = ?').get(task_id)) {
    return res.status(404).json({ error: 'Referenced task not found' });
  }
  if (!DATE_RE.test(date)) {
    return res.status(400).json({ error: 'date must be YYYY-MM-DD' });
  }
  if (!TIME_RE.test(start_time) || !TIME_RE.test(end_time)) {
    return res.status(400).json({ error: 'start_time and end_time must be HH:MM (24h)' });
  }
  if (start_time >= end_time) {
    return res.status(400).json({ error: 'end_time must be after start_time' });
  }

  db.prepare(`
    UPDATE schedules SET task_id = ?, date = ?, start_time = ?, end_time = ? WHERE id = ?
  `).run(task_id, date, start_time, end_time, id);

  const updated = db
    .prepare(`
      SELECT s.*, t.title AS task_title, t.goal_tag AS goal_tag, t.status AS task_status
      FROM schedules s
      JOIN tasks t ON s.task_id = t.id
      WHERE s.id = ?
    `)
    .get(id);

  res.json(updated);
});

// DELETE /api/focus/schedules/:id
router.delete('/:id', (req, res) => {
  const { id } = req.params;
  const info = db.prepare('DELETE FROM schedules WHERE id = ?').run(id);
  if (info.changes === 0) return res.status(404).json({ error: 'Schedule block not found' });
  res.json({ deleted: true, id });
});

export default router;
