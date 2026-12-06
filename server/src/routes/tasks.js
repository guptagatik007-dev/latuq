import { Router } from 'express';
import {
  PASTEL_PALETTE,
  asyncHandler,
  createId,
  execute,
  queryAll,
  queryGet,
  runInTransaction,
} from '../db.js';

const router = Router();
const VALID_STATUSES = new Set(['todo', 'in_progress', 'done']);
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function pickColor(color, index = 0) {
  if (color && PASTEL_PALETTE.includes(color)) return color;
  return PASTEL_PALETTE[index % PASTEL_PALETTE.length];
}

export async function attachSegments(tasks) {
  if (tasks.length === 0) return [];
  const segments = await queryAll(
    'SELECT * FROM task_segments ORDER BY order_index ASC, rowid ASC'
  );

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

export async function getTaskWithSegments(taskId) {
  const task = await queryGet('SELECT * FROM tasks WHERE id = ?', [taskId]);
  if (!task) return null;
  const enriched = await attachSegments([task]);
  return enriched[0];
}

export async function syncTaskEstimatedMins(taskId, executor = null) {
  const execFn = executor
    ? (sql, args) => executor.execute({ sql, args })
    : (sql, args) => execute(sql, args);

  const res = await execFn(
    'SELECT COUNT(*) AS cnt, COALESCE(SUM(estimated_mins), 0) AS total FROM task_segments WHERE task_id = ?',
    [taskId]
  );
  const stats = res.rows[0];
  if (stats && Number(stats.cnt) > 0) {
    await execFn('UPDATE tasks SET estimated_mins = ? WHERE id = ?', [
      Number(stats.total),
      taskId,
    ]);
  }
}

// GET /api/focus/tasks
router.get(
  '/',
  asyncHandler(async (req, res) => {
    const userId = req.query.user_id || null;
    const tasks = userId
      ? await queryAll('SELECT * FROM tasks WHERE user_id = ? ORDER BY created_at DESC', [userId])
      : await queryAll('SELECT * FROM tasks ORDER BY created_at DESC');

    res.json(await attachSegments(tasks));
  })
);

// POST /api/focus/tasks
router.post(
  '/',
  asyncHandler(async (req, res) => {
    const {
      title,
      goal_tag = '',
      color,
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

    const countRow = await queryGet('SELECT COUNT(*) AS cnt FROM tasks');
    const chosenColor = pickColor(color, Number(countRow?.cnt || 0));

    const id = createId();
    const created_at = new Date().toISOString();

    await execute(
      `INSERT INTO tasks (id, title, goal_tag, color, status, estimated_mins, user_id, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        String(title).trim(),
        String(goal_tag || '').trim(),
        chosenColor,
        status,
        Math.round(mins),
        user_id,
        created_at,
      ]
    );

    res.status(201).json(await getTaskWithSegments(id));
  })
);

// PATCH /api/focus/tasks/:id
router.patch(
  '/:id',
  asyncHandler(async (req, res) => {
    const { id } = req.params;
    const existing = await queryGet('SELECT * FROM tasks WHERE id = ?', [id]);
    if (!existing) return res.status(404).json({ error: 'Task not found' });

    const title = req.body.title !== undefined ? String(req.body.title).trim() : existing.title;
    const goal_tag =
      req.body.goal_tag !== undefined ? String(req.body.goal_tag).trim() : existing.goal_tag;
    const color =
      req.body.color !== undefined && PASTEL_PALETTE.includes(req.body.color)
        ? req.body.color
        : existing.color;
    const status = req.body.status !== undefined ? req.body.status : existing.status;
    const estimated_mins =
      req.body.estimated_mins !== undefined
        ? Number(req.body.estimated_mins)
        : existing.estimated_mins;

    if (!title) return res.status(400).json({ error: 'Task title cannot be empty' });
    if (!VALID_STATUSES.has(status)) {
      return res.status(400).json({ error: 'Invalid status. Must be todo, in_progress, or done' });
    }
    if (Number.isNaN(estimated_mins) || estimated_mins < 1) {
      return res.status(400).json({ error: 'estimated_mins must be a positive number' });
    }

    await execute(
      `UPDATE tasks SET title = ?, goal_tag = ?, color = ?, status = ?, estimated_mins = ? WHERE id = ?`,
      [title, goal_tag, color, status, Math.round(estimated_mins), id]
    );

    res.json(await getTaskWithSegments(id));
  })
);

// DELETE /api/focus/tasks/:id (cascades task_segments & schedules)
router.delete(
  '/:id',
  asyncHandler(async (req, res) => {
    const { id } = req.params;
    const info = await execute('DELETE FROM tasks WHERE id = ?', [id]);
    if (info.rowsAffected === 0) return res.status(404).json({ error: 'Task not found' });
    res.json({ deleted: true, id });
  })
);

// POST /api/focus/tasks/:id/segments
router.post(
  '/:id/segments',
  asyncHandler(async (req, res) => {
    const taskId = req.params.id;
    const task = await queryGet('SELECT * FROM tasks WHERE id = ?', [taskId]);
    if (!task) return res.status(404).json({ error: 'Task not found' });

    const {
      title,
      estimated_mins,
      duration_mins,
      actual_mins = 0,
      target_date = null,
    } = req.body;

    if (!title || !String(title).trim()) {
      return res.status(400).json({ error: 'Segment title is required' });
    }
    const mins = Number(estimated_mins ?? duration_mins ?? 25);
    if (Number.isNaN(mins) || mins < 1) {
      return res.status(400).json({ error: 'estimated_mins must be a positive number' });
    }
    const actual = Number(actual_mins);
    if (Number.isNaN(actual) || actual < 0) {
      return res.status(400).json({ error: 'actual_mins must be zero or positive' });
    }
    if (target_date !== null && target_date !== '' && !DATE_RE.test(target_date)) {
      return res.status(400).json({ error: 'target_date must be YYYY-MM-DD' });
    }

    const maxRow = await queryGet(
      'SELECT COALESCE(MAX(order_index), -1) AS max_idx FROM task_segments WHERE task_id = ?',
      [taskId]
    );
    const maxOrder = Number(maxRow?.max_idx ?? -1);

    const segId = createId();
    await runInTransaction(async (tx) => {
      await tx.execute({
        sql: `INSERT INTO task_segments (id, task_id, title, estimated_mins, actual_mins, target_date, order_index, is_done)
              VALUES (?, ?, ?, ?, ?, ?, ?, 0)`,
        args: [
          segId,
          taskId,
          String(title).trim(),
          Math.round(mins),
          Math.round(actual),
          target_date || null,
          maxOrder + 1,
        ],
      });
      await syncTaskEstimatedMins(taskId, tx);
    });

    res.status(201).json(await queryGet('SELECT * FROM task_segments WHERE id = ?', [segId]));
  })
);

// PATCH /api/focus/tasks/:id/segments/reorder
router.patch(
  '/:id/segments/reorder',
  asyncHandler(async (req, res) => {
    const taskId = req.params.id;
    const task = await queryGet('SELECT * FROM tasks WHERE id = ?', [taskId]);
    if (!task) return res.status(404).json({ error: 'Task not found' });

    const orderedIds = req.body.segment_ids || req.body.segmentIds;
    if (!Array.isArray(orderedIds) || orderedIds.length === 0) {
      return res.status(400).json({ error: 'segment_ids array is required' });
    }

    const existingSegs = (
      await queryAll('SELECT id FROM task_segments WHERE task_id = ?', [taskId])
    ).map((r) => r.id);

    const existingSet = new Set(existingSegs);
    const uniqueRequested = new Set(orderedIds);
    if (
      uniqueRequested.size !== existingSet.size ||
      orderedIds.some((id) => !existingSet.has(id))
    ) {
      return res.status(400).json({
        error: 'segment_ids must contain all segment IDs belonging to this task',
      });
    }

    await runInTransaction(async (tx) => {
      for (let idx = 0; idx < orderedIds.length; idx += 1) {
        await tx.execute({
          sql: 'UPDATE task_segments SET order_index = ? WHERE id = ? AND task_id = ?',
          args: [idx, orderedIds[idx], taskId],
        });
      }
    });

    res.json(await getTaskWithSegments(taskId));
  })
);

export default router;
