import { Router } from 'express';
import { asyncHandler, createId, execute, queryAll, queryGet, runInTransaction } from '../db.js';

const router = Router();
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

// GET /api/focus/sessions/active
router.get(
  '/active',
  asyncHandler(async (req, res) => {
    const userId = req.query.user_id || null;
    const sql = `
      SELECT * FROM focus_sessions
      WHERE status IN ('active', 'paused')
      ${userId ? 'AND user_id = ?' : ''}
      ORDER BY started_at DESC
      LIMIT 1
    `;
    const session = userId ? await queryGet(sql, [userId]) : await queryGet(sql);
    res.json(session || null);
  })
);

// POST /api/focus/sessions/start
router.post(
  '/start',
  asyncHandler(async (req, res) => {
    const { task_id, segment_id = null, user_id = null } = req.body;

    if (!task_id) return res.status(400).json({ error: 'task_id is required' });
    const task = await queryGet('SELECT id FROM tasks WHERE id = ?', [task_id]);
    if (!task) return res.status(404).json({ error: 'Task not found' });

    if (segment_id) {
      const seg = await queryGet('SELECT id FROM task_segments WHERE id = ? AND task_id = ?', [
        segment_id,
        task_id,
      ]);
      if (!seg) return res.status(404).json({ error: 'Segment not found for this task' });
    }

    const id = createId();
    const started_at = new Date().toISOString();

    await execute(
      `INSERT INTO focus_sessions (id, task_id, segment_id, started_at, ended_at, paused_secs, paused_at, status, user_id)
       VALUES (?, ?, ?, ?, NULL, 0, NULL, 'active', ?)`,
      [id, task_id, segment_id || null, started_at, user_id]
    );

    res.status(201).json(await queryGet('SELECT * FROM focus_sessions WHERE id = ?', [id]));
  })
);

// PATCH /api/focus/sessions/:id/pause
router.patch(
  '/:id/pause',
  asyncHandler(async (req, res) => {
    const { id } = req.params;
    const session = await queryGet('SELECT * FROM focus_sessions WHERE id = ?', [id]);
    if (!session) return res.status(404).json({ error: 'Session not found' });
    if (session.status !== 'active') {
      return res.status(400).json({ error: `Cannot pause session with status '${session.status}'` });
    }

    const paused_at = new Date().toISOString();
    await execute(`UPDATE focus_sessions SET status = 'paused', paused_at = ? WHERE id = ?`, [
      paused_at,
      id,
    ]);

    res.json(await queryGet('SELECT * FROM focus_sessions WHERE id = ?', [id]));
  })
);

// PATCH /api/focus/sessions/:id/resume
router.patch(
  '/:id/resume',
  asyncHandler(async (req, res) => {
    const { id } = req.params;
    const session = await queryGet('SELECT * FROM focus_sessions WHERE id = ?', [id]);
    if (!session) return res.status(404).json({ error: 'Session not found' });
    if (session.status !== 'paused') {
      return res.status(400).json({ error: `Cannot resume session with status '${session.status}'` });
    }

    let addedPauseSecs = 0;
    if (session.paused_at) {
      addedPauseSecs = Math.max(0, Math.round((Date.now() - Date.parse(session.paused_at)) / 1000));
    }

    const newPausedSecs = Number(session.paused_secs || 0) + addedPauseSecs;
    await execute(
      `UPDATE focus_sessions SET status = 'active', paused_secs = ?, paused_at = NULL WHERE id = ?`,
      [newPausedSecs, id]
    );

    res.json(await queryGet('SELECT * FROM focus_sessions WHERE id = ?', [id]));
  })
);

// PATCH /api/focus/sessions/:id/complete
router.patch(
  '/:id/complete',
  asyncHandler(async (req, res) => {
    const { id } = req.params;
    const session = await queryGet('SELECT * FROM focus_sessions WHERE id = ?', [id]);
    if (!session) return res.status(404).json({ error: 'Session not found' });
    if (session.status === 'completed' || session.status === 'aborted') {
      return res.status(400).json({ error: `Session already ${session.status}` });
    }

    const targetStatus = req.body?.status === 'aborted' ? 'aborted' : 'completed';
    const scheduleId = req.body?.schedule_id || null;
    const ended_at = new Date().toISOString();

    let totalPausedSecs = Number(session.paused_secs || 0);
    if (session.status === 'paused' && session.paused_at) {
      totalPausedSecs += Math.max(
        0,
        Math.round((Date.parse(ended_at) - Date.parse(session.paused_at)) / 1000)
      );
    }

    const activeSecs = Math.max(
      0,
      Math.round((Date.parse(ended_at) - Date.parse(session.started_at)) / 1000) - totalPausedSecs
    );
    const loggedMins = activeSecs > 0 ? Math.max(1, Math.round(activeSecs / 60)) : 0;

    await runInTransaction(async (tx) => {
      await tx.execute({
        sql: `UPDATE focus_sessions
              SET status = ?, ended_at = ?, paused_secs = ?, paused_at = NULL
              WHERE id = ?`,
        args: [targetStatus, ended_at, totalPausedSecs, id],
      });

      if (targetStatus === 'completed' && loggedMins > 0) {
        if (session.segment_id) {
          await tx.execute({
            sql: `UPDATE task_segments
                  SET actual_mins = COALESCE(actual_mins, 0) + ?
                  WHERE id = ?`,
            args: [loggedMins, session.segment_id],
          });
        }
        if (scheduleId) {
          await tx.execute({
            sql: `UPDATE schedules
                  SET logged_mins = COALESCE(logged_mins, 0) + ?
                  WHERE id = ?`,
            args: [loggedMins, scheduleId],
          });
        }
      }
    });

    const updated = await queryGet('SELECT * FROM focus_sessions WHERE id = ?', [id]);
    res.json({ ...updated, logged_mins: targetStatus === 'completed' ? loggedMins : 0 });
  })
);

// GET /api/focus/sessions/summary?date=YYYY-MM-DD
router.get(
  '/summary',
  asyncHandler(async (req, res) => {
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
      ? await queryAll(sql, [`${date}%`, userId])
      : await queryAll(sql, [`${date}%`]);

    let totalFocusedSecs = 0;
    let completedCount = 0;

    for (const s of rows) {
      if (s.status === 'completed') {
        completedCount += 1;
        const endMs = s.ended_at ? Date.parse(s.ended_at) : Date.now();
        const startMs = Date.parse(s.started_at);
        const activeSecs = Math.max(
          0,
          Math.round((endMs - startMs) / 1000) - Number(s.paused_secs || 0)
        );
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
  })
);

export default router;
