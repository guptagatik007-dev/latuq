import { Router } from 'express';
import {
  asyncHandler,
  createId,
  execute,
  queryAll,
  queryGet,
  runInTransaction,
} from '../db.js';
import {
  createGcalEvent,
  deleteGcalEvent,
  updateGcalEvent,
} from '../services/gcalClient.js';

const router = Router();
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

function toMins(timeStr) {
  const [h, m] = timeStr.split(':').map(Number);
  return h * 60 + m;
}

function fromMins(totalMins) {
  const clamped = Math.max(0, Math.min(23 * 60 + 59, totalMins));
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

function diffMins(startTime, endTime) {
  return toMins(endTime) - toMins(startTime);
}

function addDays(dateStr, days) {
  const d = new Date(`${dateStr}T00:00:00`);
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

const SCHEDULE_SELECT = `
  SELECT
    s.*,
    t.title AS task_title,
    t.goal_tag AS goal_tag,
    t.color AS task_color,
    t.status AS task_status,
    ts.title AS segment_title,
    ts.estimated_mins AS segment_estimated_mins,
    ts.actual_mins AS segment_actual_mins
  FROM schedules s
  JOIN tasks t ON s.task_id = t.id
  LEFT JOIN task_segments ts ON s.segment_id = ts.id
`;

// GET /api/focus/schedules?date=YYYY-MM-DD OR ?start_date=YYYY-MM-DD&end_date=YYYY-MM-DD
router.get(
  '/',
  asyncHandler(async (req, res) => {
    const { date, start_date, end_date, user_id } = req.query;
    const userId = user_id || null;

    if (start_date && end_date) {
      if (!DATE_RE.test(start_date) || !DATE_RE.test(end_date)) {
        return res.status(400).json({ error: 'Invalid start_date or end_date. Expected YYYY-MM-DD' });
      }
      const sql = `
        ${SCHEDULE_SELECT}
        WHERE s.date >= ? AND s.date <= ?
        ${userId ? 'AND s.user_id = ?' : ''}
        ORDER BY s.date ASC, s.start_time ASC
      `;
      const rows = userId
        ? await queryAll(sql, [start_date, end_date, userId])
        : await queryAll(sql, [start_date, end_date]);
      return res.json(rows);
    }

    const targetDate = date || new Date().toISOString().slice(0, 10);
    if (!DATE_RE.test(targetDate)) {
      return res.status(400).json({ error: 'Invalid date format. Expected YYYY-MM-DD' });
    }

    const sql = `
      ${SCHEDULE_SELECT}
      WHERE s.date = ?
      ${userId ? 'AND s.user_id = ?' : ''}
      ORDER BY s.start_time ASC
    `;

    const rows = userId
      ? await queryAll(sql, [targetDate, userId])
      : await queryAll(sql, [targetDate]);
    res.json(rows);
  })
);

// POST /api/focus/schedules
router.post(
  '/',
  asyncHandler(async (req, res) => {
    const {
      task_id,
      segment_id = null,
      date,
      start_time,
      end_time,
      planned_mins,
      logged_mins = 0,
      gcal_event_id = null,
      gcal_calendar_id = null,
      user_id = null,
    } = req.body;

    if (!task_id) return res.status(400).json({ error: 'task_id is required' });
    const task = await queryGet('SELECT id, title FROM tasks WHERE id = ?', [task_id]);
    if (!task) return res.status(404).json({ error: 'Referenced task not found' });

    let seg = null;
    if (segment_id) {
      seg = await queryGet('SELECT id, title FROM task_segments WHERE id = ? AND task_id = ?', [
        segment_id,
        task_id,
      ]);
      if (!seg) return res.status(404).json({ error: 'Referenced segment not found for task' });
    }

    if (!date || !DATE_RE.test(date)) {
      return res.status(400).json({ error: 'date must be YYYY-MM-DD' });
    }
    if (!start_time || !TIME_RE.test(start_time) || !end_time || !TIME_RE.test(end_time)) {
      return res.status(400).json({ error: 'start_time and end_time must be HH:MM (24h)' });
    }
    if (start_time >= end_time) {
      return res.status(400).json({ error: 'end_time must be after start_time' });
    }

    const computedPlanned =
      planned_mins !== undefined ? Number(planned_mins) : diffMins(start_time, end_time);
    const id = createId();

    const gcalRes = await createGcalEvent(
      {
        date,
        start_time,
        end_time,
        planned_mins: Math.max(1, Math.round(computedPlanned)),
        user_id,
      },
      { taskTitle: task.title, segmentTitle: seg?.title || null, userId: user_id }
    );

    const finalEventId = gcalRes.gcal_event_id || gcal_event_id || null;
    const finalCalendarId = gcalRes.gcal_calendar_id || gcal_calendar_id || null;

    await execute(
      `INSERT INTO schedules (id, task_id, segment_id, date, start_time, end_time, planned_mins, logged_mins, gcal_event_id, gcal_calendar_id, user_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        task_id,
        segment_id || null,
        date,
        start_time,
        end_time,
        Math.max(1, Math.round(computedPlanned)),
        Math.max(0, Math.round(Number(logged_mins) || 0)),
        finalEventId,
        finalCalendarId,
        user_id,
      ]
    );

    const created = await queryGet(`${SCHEDULE_SELECT} WHERE s.id = ?`, [id]);
    res.status(201).json({ ...created, gcal_synced: gcalRes.gcal_synced });
  })
);

// POST /api/focus/schedules/rollover
// Carries unfinished time (planned_mins - logged_mins) to to_date or unschedules it.
router.post(
  '/rollover',
  asyncHandler(async (req, res) => {
    const {
      from_date,
      to_date,
      schedule_ids,
      mode = 'tomorrow',
      user_id = null,
    } = req.body;

    if (!from_date || !DATE_RE.test(from_date)) {
      return res.status(400).json({ error: 'from_date must be YYYY-MM-DD' });
    }
    if (mode !== 'tomorrow' && mode !== 'unschedule') {
      return res.status(400).json({ error: "mode must be 'tomorrow' or 'unschedule'" });
    }

    const targetDate = to_date || addDays(from_date, 1);
    if (mode === 'tomorrow' && !DATE_RE.test(targetDate)) {
      return res.status(400).json({ error: 'to_date must be YYYY-MM-DD' });
    }

    let candidates;
    if (Array.isArray(schedule_ids) && schedule_ids.length > 0) {
      const placeholders = schedule_ids.map(() => '?').join(', ');
      candidates = await queryAll(
        `SELECT * FROM schedules WHERE id IN (${placeholders})`,
        schedule_ids
      );
    } else {
      candidates = user_id
        ? await queryAll('SELECT * FROM schedules WHERE date = ? AND user_id = ?', [
            from_date,
            user_id,
          ])
        : await queryAll('SELECT * FROM schedules WHERE date = ?', [from_date]);
    }

    const unfinished = candidates.filter(
      (b) => Number(b.logged_mins || 0) < Number(b.planned_mins || 0)
    );

    const rolledOver = [];
    const unscheduled = [];

    await runInTransaction(async (tx) => {
      for (const block of unfinished) {
        const logged = Math.max(0, Number(block.logged_mins || 0));
        const planned = Math.max(1, Number(block.planned_mins || 0));
        const remaining = planned - logged;
        if (remaining <= 0) continue;

        if (logged === 0) {
          await tx.execute({ sql: 'DELETE FROM schedules WHERE id = ?', args: [block.id] });
        } else {
          const cappedEnd = fromMins(toMins(block.start_time) + logged);
          await tx.execute({
            sql: 'UPDATE schedules SET planned_mins = ?, end_time = ? WHERE id = ?',
            args: [logged, cappedEnd > block.start_time ? cappedEnd : block.end_time, block.id],
          });
        }

        if (mode === 'unschedule') {
          unscheduled.push({ id: block.id, remaining_mins: remaining });
        } else {
          const newId = createId();
          const newEnd = fromMins(toMins(block.start_time) + remaining);
          await tx.execute({
            sql: `INSERT INTO schedules (id, task_id, segment_id, date, start_time, end_time, planned_mins, logged_mins, gcal_event_id, gcal_calendar_id, user_id)
                  VALUES (?, ?, ?, ?, ?, ?, ?, 0, NULL, NULL, ?)`,
            args: [
              newId,
              block.task_id,
              block.segment_id || null,
              targetDate,
              block.start_time,
              newEnd > block.start_time ? newEnd : fromMins(toMins(block.start_time) + 15),
              remaining,
              block.user_id || null,
            ],
          });
          rolledOver.push({
            from_id: block.id,
            new_id: newId,
            to_date: targetDate,
            remaining_mins: remaining,
            source_block: block,
          });
        }
      }
    });

    // Best-effort Google Calendar 2-way sync after local transaction succeeds
    let gcalSynced = true;
    for (const block of unfinished) {
      const logged = Math.max(0, Number(block.logged_mins || 0));
      if (block.gcal_event_id) {
        if (logged === 0) {
          const delRes = await deleteGcalEvent(
            block.gcal_event_id,
            block.gcal_calendar_id,
            block.user_id
          );
          if (!delRes.gcal_synced) gcalSynced = false;
        } else {
          const cappedEnd = fromMins(toMins(block.start_time) + logged);
          const updRes = await updateGcalEvent(
            {
              ...block,
              planned_mins: logged,
              end_time: cappedEnd > block.start_time ? cappedEnd : block.end_time,
            },
            { userId: block.user_id }
          );
          if (!updRes.gcal_synced) gcalSynced = false;
        }
      }
    }

    for (const item of rolledOver) {
      const createdRow = await queryGet(`${SCHEDULE_SELECT} WHERE s.id = ?`, [item.new_id]);
      if (createdRow) {
        const gcalRes = await createGcalEvent(createdRow, {
          taskTitle: createdRow.task_title,
          segmentTitle: createdRow.segment_title,
          userId: createdRow.user_id,
        });
        if (gcalRes.gcal_synced && gcalRes.gcal_event_id) {
          await execute(
            'UPDATE schedules SET gcal_event_id = ?, gcal_calendar_id = ? WHERE id = ?',
            [gcalRes.gcal_event_id, gcalRes.gcal_calendar_id, item.new_id]
          );
        } else {
          gcalSynced = false;
        }
      }
    }

    res.json({
      mode,
      from_date,
      to_date: mode === 'tomorrow' ? targetDate : null,
      rolled_over_count: rolledOver.length,
      unscheduled_count: unscheduled.length,
      rolled_over: rolledOver.map(({ from_id, new_id, to_date, remaining_mins }) => ({
        from_id,
        new_id,
        to_date,
        remaining_mins,
      })),
      unscheduled,
      gcal_synced: gcalSynced,
    });
  })
);

// PATCH /api/focus/schedules/:id
router.patch(
  '/:id',
  asyncHandler(async (req, res) => {
    const { id } = req.params;
    const existing = await queryGet('SELECT * FROM schedules WHERE id = ?', [id]);
    if (!existing) return res.status(404).json({ error: 'Schedule block not found' });

    const task_id = req.body.task_id !== undefined ? req.body.task_id : existing.task_id;
    const segment_id =
      req.body.segment_id !== undefined ? req.body.segment_id || null : existing.segment_id;
    const date = req.body.date !== undefined ? req.body.date : existing.date;
    const start_time = req.body.start_time !== undefined ? req.body.start_time : existing.start_time;
    const end_time = req.body.end_time !== undefined ? req.body.end_time : existing.end_time;
    const logged_mins =
      req.body.logged_mins !== undefined ? Number(req.body.logged_mins) : existing.logged_mins;
    const gcal_event_id =
      req.body.gcal_event_id !== undefined
        ? req.body.gcal_event_id || null
        : existing.gcal_event_id;
    const gcal_calendar_id =
      req.body.gcal_calendar_id !== undefined
        ? req.body.gcal_calendar_id || null
        : existing.gcal_calendar_id;

    if (!(await queryGet('SELECT id FROM tasks WHERE id = ?', [task_id]))) {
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

    const planned_mins =
      req.body.planned_mins !== undefined
        ? Number(req.body.planned_mins)
        : diffMins(start_time, end_time);

    await execute(
      `UPDATE schedules
       SET task_id = ?, segment_id = ?, date = ?, start_time = ?, end_time = ?,
           planned_mins = ?, logged_mins = ?, gcal_event_id = ?, gcal_calendar_id = ?
       WHERE id = ?`,
      [
        task_id,
        segment_id,
        date,
        start_time,
        end_time,
        Math.max(1, Math.round(planned_mins)),
        Math.max(0, Math.round(Number(logged_mins) || 0)),
        gcal_event_id,
        gcal_calendar_id,
        id,
      ]
    );

    const updated = await queryGet(`${SCHEDULE_SELECT} WHERE s.id = ?`, [id]);
    const gcalRes = await updateGcalEvent(updated, {
      taskTitle: updated.task_title,
      segmentTitle: updated.segment_title,
      userId: updated.user_id,
    });
    res.json({ ...updated, gcal_synced: gcalRes.gcal_synced });
  })
);

// DELETE /api/focus/schedules/:id
router.delete(
  '/:id',
  asyncHandler(async (req, res) => {
    const { id } = req.params;
    const existing = await queryGet('SELECT * FROM schedules WHERE id = ?', [id]);
    if (!existing) return res.status(404).json({ error: 'Schedule block not found' });

    const info = await execute('DELETE FROM schedules WHERE id = ?', [id]);
    if (info.rowsAffected === 0) return res.status(404).json({ error: 'Schedule block not found' });

    const gcalRes = await deleteGcalEvent(
      existing.gcal_event_id,
      existing.gcal_calendar_id,
      existing.user_id
    );
    res.json({ deleted: true, id, gcal_synced: gcalRes.gcal_synced });
  })
);

export default router;
