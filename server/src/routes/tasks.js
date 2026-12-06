import { Router } from 'express';
import db, { createId } from '../db.js';

const router = Router();
const VALID_STATUSES = new Set(['todo', 'in_progress', 'done']);

export function attachSegments(tasks) {
  if (tasks.length === 0) return [];
  const segments = db
    .prepare('SELECT * FROM task_segments ORDER BY order_index ASC, rowid ASC')
    .all();

  const byTask = new Map();
  for (const seg of segments) {
    if (!byTask.has(seg.task_id)) byTask.set(seg.task_id, []);
    byTask.get(seg.task_id).push(seg);
  }

  return tasks.map((task) => ({
    ...task,
    task_segments: byTask.get(task.id) || [],
  }));
}

export function getTaskWithSegments(taskId) {
  const task = db.prepare('SELECT * FROM tasks WHERE id = ?').get(taskId);
  if (!task) return null;
  return attachSegments([task])[0];
}

export function syncTaskEstimatedMins(taskId) {
  const stats = db
    .prepare('SELECT COUNT(*) AS cnt, COALESCE(SUM(duration_mins), 0) AS total FROM task_segments WHERE task_id = ?')
    .get(taskId);
  if (stats.cnt > 0) {
    db.prepare('UPDATE tasks SET estimated_mins = ? WHERE id = ?').run(stats.total, taskId);
  }
}

// GET /api/focus/tasks
router.get('/', (req, res) => {
  const userId = req.query.user_id || null;
  const tasks = userId
    ? db.prepare('SELECT * FROM tasks WHERE user_id = ? ORDER BY created_at DESC').all(userId)
    : db.prepare('SELECT * FROM tasks ORDER BY created_at DESC').all();

  res.json(attachSegments(tasks));
});

// POST /api/focus/tasks
router.post('/', (req, res) => {
  const {
    title,
    goal_tag = '',
    status = 'todo',
    estimated_mins = 25,
    user_id = null,
  } = req.body;

  if (!title || !String(title).trim()) {
    return res.status(400).json({ error: 'Task title is required' });
  }
  if (!VALID_STATUSES.has(status)) {
    return res.status(400).json({ error: 'Invalid status. Must be todo, in_progress, or done' });
  }
  const mins = Number(estimated_mins);
  if (Number.isNaN(mins) || mins < 1) {
    return res.status(400).json({ error: 'estimated_mins must be a positive number' });
  }

  const id = createId();
  const created_at = new Date().toISOString();

  db.prepare(`
    INSERT INTO tasks (id, title, goal_tag, status, estimated_mins, user_id, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(id, String(title).trim(), String(goal_tag || '').trim(), status, Math.round(mins), user_id, created_at);

  res.status(201).json(getTaskWithSegments(id));
});

// PATCH /api/focus/tasks/:id
router.patch('/:id', (req, res) => {
  const { id } = req.params;
  const existing = db.prepare('SELECT * FROM tasks WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'Task not found' });

  const title = req.body.title !== undefined ? String(req.body.title).trim() : existing.title;
  const goal_tag = req.body.goal_tag !== undefined ? String(req.body.goal_tag).trim() : existing.goal_tag;
  const status = req.body.status !== undefined ? req.body.status : existing.status;
  const estimated_mins =
    req.body.estimated_mins !== undefined ? Number(req.body.estimated_mins) : existing.estimated_mins;

  if (!title) return res.status(400).json({ error: 'Task title cannot be empty' });
  if (!VALID_STATUSES.has(status)) {
    return res.status(400).json({ error: 'Invalid status. Must be todo, in_progress, or done' });
  }
  if (Number.isNaN(estimated_mins) || estimated_mins < 1) {
    return res.status(400).json({ error: 'estimated_mins must be a positive number' });
  }

  db.prepare(`
    UPDATE tasks SET title = ?, goal_tag = ?, status = ?, estimated_mins = ? WHERE id = ?
  `).run(title, goal_tag, status, Math.round(estimated_mins), id);

  res.json(getTaskWithSegments(id));
});

// DELETE /api/focus/tasks/:id (cascades task_segments & schedules)
router.delete('/:id', (req, res) => {
  const { id } = req.params;
  const info = db.prepare('DELETE FROM tasks WHERE id = ?').run(id);
  if (info.changes === 0) return res.status(404).json({ error: 'Task not found' });
  res.json({ deleted: true, id });
});

// POST /api/focus/tasks/:id/segments
router.post('/:id/segments', (req, res) => {
  const taskId = req.params.id;
  const task = db.prepare('SELECT * FROM tasks WHERE id = ?').get(taskId);
  if (!task) return res.status(404).json({ error: 'Task not found' });

  const { title, duration_mins = 25 } = req.body;
  if (!title || !String(title).trim()) {
    return res.status(400).json({ error: 'Segment title is required' });
  }
  const mins = Number(duration_mins);
  if (Number.isNaN(mins) || mins < 1) {
    return res.status(400).json({ error: 'duration_mins must be a positive number' });
  }

  const maxOrder = db
    .prepare('SELECT COALESCE(MAX(order_index), -1) AS max_idx FROM task_segments WHERE task_id = ?')
    .get(taskId).max_idx;

  const segId = createId();
  const insertTx = db.transaction(() => {
    db.prepare(`
      INSERT INTO task_segments (id, task_id, title, duration_mins, order_index, is_done)
      VALUES (?, ?, ?, ?, ?, 0)
    `).run(segId, taskId, String(title).trim(), Math.round(mins), maxOrder + 1);
    syncTaskEstimatedMins(taskId);
  });

  insertTx();
  res.status(201).json(db.prepare('SELECT * FROM task_segments WHERE id = ?').get(segId));
});

// PATCH /api/focus/tasks/:id/segments/reorder
router.patch('/:id/segments/reorder', (req, res) => {
  const taskId = req.params.id;
  const task = db.prepare('SELECT * FROM tasks WHERE id = ?').get(taskId);
  if (!task) return res.status(404).json({ error: 'Task not found' });

  const orderedIds = req.body.segment_ids || req.body.segmentIds;
  if (!Array.isArray(orderedIds) || orderedIds.length === 0) {
    return res.status(400).json({ error: 'segment_ids array is required' });
  }

  const existingSegs = db
    .prepare('SELECT id FROM task_segments WHERE task_id = ?')
    .all(taskId)
    .map((r) => r.id);

  const existingSet = new Set(existingSegs);
  const uniqueRequested = new Set(orderedIds);
  if (uniqueRequested.size !== existingSet.size || orderedIds.some((id) => !existingSet.has(id))) {
    return res.status(400).json({
      error: 'segment_ids must contain all segment IDs belonging to this task',
    });
  }

  const reorderTx = db.transaction((ids) => {
    const stmt = db.prepare('UPDATE task_segments SET order_index = ? WHERE id = ? AND task_id = ?');
    ids.forEach((segId, idx) => {
      stmt.run(idx, segId, taskId);
    });
  });

  reorderTx(orderedIds);
  res.json(getTaskWithSegments(taskId));
});

export default router;
