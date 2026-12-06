import { Router } from 'express';
import { asyncHandler, queryGet, runInTransaction } from '../db.js';
import { syncTaskEstimatedMins } from './tasks.js';

const router = Router();
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

// PATCH /api/focus/segments/:id
router.patch(
  '/:id',
  asyncHandler(async (req, res) => {
    const { id } = req.params;
    const existing = await queryGet('SELECT * FROM task_segments WHERE id = ?', [id]);
    if (!existing) return res.status(404).json({ error: 'Segment not found' });

    const title = req.body.title !== undefined ? String(req.body.title).trim() : existing.title;
    const estimated_mins =
      req.body.estimated_mins !== undefined
        ? Number(req.body.estimated_mins)
        : req.body.duration_mins !== undefined
          ? Number(req.body.duration_mins)
          : existing.estimated_mins;
    const actual_mins =
      req.body.actual_mins !== undefined ? Number(req.body.actual_mins) : existing.actual_mins;
    const target_date =
      req.body.target_date !== undefined ? req.body.target_date || null : existing.target_date;
    const is_done =
      req.body.is_done !== undefined ? (req.body.is_done ? 1 : 0) : existing.is_done;

    if (!title) return res.status(400).json({ error: 'Segment title cannot be empty' });
    if (Number.isNaN(estimated_mins) || estimated_mins < 1) {
      return res.status(400).json({ error: 'estimated_mins must be a positive number' });
    }
    if (Number.isNaN(actual_mins) || actual_mins < 0) {
      return res.status(400).json({ error: 'actual_mins must be zero or positive' });
    }
    if (target_date !== null && !DATE_RE.test(target_date)) {
      return res.status(400).json({ error: 'target_date must be YYYY-MM-DD' });
    }

    await runInTransaction(async (tx) => {
      await tx.execute({
        sql: `UPDATE task_segments
              SET title = ?, estimated_mins = ?, actual_mins = ?, target_date = ?, is_done = ?
              WHERE id = ?`,
        args: [
          title,
          Math.round(estimated_mins),
          Math.round(actual_mins),
          target_date,
          is_done,
          id,
        ],
      });
      await syncTaskEstimatedMins(existing.task_id, tx);
    });

    res.json(await queryGet('SELECT * FROM task_segments WHERE id = ?', [id]));
  })
);

// DELETE /api/focus/segments/:id
router.delete(
  '/:id',
  asyncHandler(async (req, res) => {
    const { id } = req.params;
    const existing = await queryGet('SELECT * FROM task_segments WHERE id = ?', [id]);
    if (!existing) return res.status(404).json({ error: 'Segment not found' });

    await runInTransaction(async (tx) => {
      await tx.execute({
        sql: 'DELETE FROM task_segments WHERE id = ?',
        args: [id],
      });
      await syncTaskEstimatedMins(existing.task_id, tx);
    });

    res.json({ deleted: true, id });
  })
);

export default router;
