import { Router } from 'express';
import db from '../db.js';
import { syncTaskEstimatedMins } from './tasks.js';

const router = Router();

// PATCH /api/focus/segments/:id
router.patch('/:id', (req, res) => {
  const { id } = req.params;
  const existing = db.prepare('SELECT * FROM task_segments WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'Segment not found' });

  const title = req.body.title !== undefined ? String(req.body.title).trim() : existing.title;
  const duration_mins =
    req.body.duration_mins !== undefined ? Number(req.body.duration_mins) : existing.duration_mins;
  const is_done =
    req.body.is_done !== undefined ? (req.body.is_done ? 1 : 0) : existing.is_done;

  if (!title) return res.status(400).json({ error: 'Segment title cannot be empty' });
  if (Number.isNaN(duration_mins) || duration_mins < 1) {
    return res.status(400).json({ error: 'duration_mins must be a positive number' });
  }

  const updateTx = db.transaction(() => {
    db.prepare(`
      UPDATE task_segments SET title = ?, duration_mins = ?, is_done = ? WHERE id = ?
    `).run(title, Math.round(duration_mins), is_done, id);
    syncTaskEstimatedMins(existing.task_id);
  });

  updateTx();
  res.json(db.prepare('SELECT * FROM task_segments WHERE id = ?').get(id));
});

// DELETE /api/focus/segments/:id
router.delete('/:id', (req, res) => {
  const { id } = req.params;
  const existing = db.prepare('SELECT * FROM task_segments WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'Segment not found' });

  const deleteTx = db.transaction(() => {
    db.prepare('DELETE FROM task_segments WHERE id = ?').run(id);
    syncTaskEstimatedMins(existing.task_id);
  });

  deleteTx();
  res.json({ deleted: true, id });
});

export default router;
