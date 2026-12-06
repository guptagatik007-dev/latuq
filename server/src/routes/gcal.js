import { Router } from 'express';
import { asyncHandler, execute, queryAll } from '../db.js';
import {
  GCAL_SCOPE,
  createOAuthClient,
  getAuthorizedCalendar,
  getStoredToken,
  isGcalConfigured,
  saveTokens,
} from '../services/gcalClient.js';

const router = Router();
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function getClientRedirectUrl() {
  const raw = process.env.CLIENT_URL?.trim() || 'http://localhost:5173';
  return raw.split(',')[0].trim();
}

// GET /api/focus/auth/google
router.get(
  '/auth/google',
  asyncHandler(async (_req, res) => {
    if (!isGcalConfigured()) {
      return res.status(503).json({
        error:
          'Google Calendar OAuth is not configured. Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET.',
      });
    }

    const oauth2Client = createOAuthClient();
    const url = oauth2Client.generateAuthUrl({
      access_type: 'offline',
      prompt: 'consent',
      scope: [GCAL_SCOPE],
    });
    res.redirect(url);
  })
);

// GET /api/focus/auth/google/callback
router.get(
  '/auth/google/callback',
  asyncHandler(async (req, res) => {
    const clientUrl = getClientRedirectUrl();
    const { code, error } = req.query;

    if (error || !code) {
      return res.redirect(`${clientUrl}/?gcal=error`);
    }
    if (!isGcalConfigured()) {
      return res.redirect(`${clientUrl}/?gcal=unconfigured`);
    }

    const oauth2Client = createOAuthClient();
    const { tokens } = await oauth2Client.getToken(String(code));
    await saveTokens(tokens, null);

    res.redirect(`${clientUrl}/?gcal=connected`);
  })
);

// GET /api/focus/auth/google/status
router.get(
  '/auth/google/status',
  asyncHandler(async (req, res) => {
    const userId = req.query.user_id || null;
    const configured = isGcalConfigured();
    const tokenRow = await getStoredToken(userId);
    const connected = Boolean(
      configured && tokenRow && (tokenRow.access_token || tokenRow.refresh_token)
    );

    if (!connected) {
      return res.json({
        configured,
        connected: false,
        target_calendar_id: null,
        calendar_name: null,
      });
    }

    const targetCalendarId = tokenRow.target_calendar_id || 'primary';
    let calendarName = targetCalendarId === 'primary' ? 'Primary Calendar' : targetCalendarId;

    try {
      const authCtx = await getAuthorizedCalendar(userId);
      if (authCtx) {
        const cal = await authCtx.calendar.calendars.get({ calendarId: targetCalendarId });
        if (cal.data?.summary) calendarName = cal.data.summary;
      }
    } catch {
      // Offline or token issue: still return connected state gracefully
    }

    res.json({
      configured,
      connected: true,
      target_calendar_id: targetCalendarId,
      calendar_name: calendarName,
    });
  })
);

// POST /api/focus/auth/google/disconnect
router.post(
  '/auth/google/disconnect',
  asyncHandler(async (req, res) => {
    const userId = req.body?.user_id || null;
    if (userId) {
      await execute("DELETE FROM oauth_tokens WHERE provider = 'google' AND user_id = ?", [userId]);
    } else {
      await execute("DELETE FROM oauth_tokens WHERE provider = 'google'");
    }
    res.json({ disconnected: true });
  })
);

// GET /api/focus/gcal/calendars
router.get(
  '/gcal/calendars',
  asyncHandler(async (req, res) => {
    const authCtx = await getAuthorizedCalendar(req.query.user_id || null);
    if (!authCtx) {
      return res.json([]);
    }

    try {
      const list = await authCtx.calendar.calendarList.list();
      const items = (list.data.items || [])
        .filter((c) => c.accessRole === 'owner' || c.accessRole === 'writer')
        .map((c) => ({
          id: c.id,
          summary: c.summary,
          primary: Boolean(c.primary),
          backgroundColor: c.backgroundColor || null,
        }));
      res.json(items);
    } catch (err) {
      console.warn('[latuq] Failed to list Google Calendars:', err.message);
      res.json([]);
    }
  })
);

// POST /api/focus/gcal/calendar
router.post(
  '/gcal/calendar',
  asyncHandler(async (req, res) => {
    const { calendar_id, create_latuq, user_id = null } = req.body;
    const authCtx = await getAuthorizedCalendar(user_id);
    if (!authCtx) {
      return res.status(400).json({ error: 'Google Calendar is not connected' });
    }

    let chosenId = calendar_id || 'primary';
    let chosenName = chosenId === 'primary' ? 'Primary Calendar' : chosenId;

    if (create_latuq) {
      // Reuse existing "Latuq" calendar if present, otherwise create one
      const list = await authCtx.calendar.calendarList.list();
      const existing = (list.data.items || []).find(
        (c) => c.summary?.toLowerCase() === 'latuq' && (c.accessRole === 'owner' || c.accessRole === 'writer')
      );
      if (existing) {
        chosenId = existing.id;
        chosenName = existing.summary;
      } else {
        const created = await authCtx.calendar.calendars.insert({
          requestBody: {
            summary: 'Latuq',
            description: 'Focused work blocks synced from Latuq',
            timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
          },
        });
        chosenId = created.data.id;
        chosenName = created.data.summary || 'Latuq';
      }
    } else if (chosenId !== 'primary') {
      const cal = await authCtx.calendar.calendars.get({ calendarId: chosenId });
      chosenName = cal.data.summary || chosenId;
    }

    await execute('UPDATE oauth_tokens SET target_calendar_id = ? WHERE id = ?', [
      chosenId,
      authCtx.tokenRow.id,
    ]);

    res.json({
      target_calendar_id: chosenId,
      calendar_name: chosenName,
    });
  })
);

// GET /api/focus/gcal/events?start=YYYY-MM-DD&end=YYYY-MM-DD
router.get(
  '/gcal/events',
  asyncHandler(async (req, res) => {
    const start = req.query.start || new Date().toISOString().slice(0, 10);
    const end = req.query.end || start;
    const userId = req.query.user_id || null;

    if (!DATE_RE.test(start) || !DATE_RE.test(end)) {
      return res.status(400).json({ error: 'start and end must be YYYY-MM-DD' });
    }

    const authCtx = await getAuthorizedCalendar(userId);
    if (!authCtx) {
      return res.json([]);
    }

    try {
      const timeMin = `${start}T00:00:00Z`;
      const timeMax = `${end}T23:59:59Z`;

      const linkedRows = await queryAll(
        'SELECT gcal_event_id FROM schedules WHERE gcal_event_id IS NOT NULL'
      );
      const knownIds = new Set(linkedRows.map((r) => r.gcal_event_id));

      const calendarIds = ['primary'];
      if (authCtx.targetCalendarId && authCtx.targetCalendarId !== 'primary') {
        calendarIds.push(authCtx.targetCalendarId);
      }

      const events = [];
      const seenEventIds = new Set();

      for (const calId of calendarIds) {
        const resp = await authCtx.calendar.events.list({
          calendarId: calId,
          timeMin,
          timeMax,
          singleEvents: true,
          orderBy: 'startTime',
        });

        for (const ev of resp.data.items || []) {
          if (!ev.id || knownIds.has(ev.id) || seenEventIds.has(ev.id)) continue;
          seenEventIds.add(ev.id);

          // Skip all-day events without dateTime on the hourly grid, or flag them
          const startDt = ev.start?.dateTime;
          const endDt = ev.end?.dateTime;
          if (!startDt || !endDt) continue;

          events.push({
            id: ev.id,
            calendar_id: calId,
            summary: ev.summary || '(Busy)',
            date: startDt.slice(0, 10),
            start_time: startDt.slice(11, 16),
            end_time: endDt.slice(11, 16),
            html_link: ev.htmlLink || null,
          });
        }
      }

      res.json(events);
    } catch (err) {
      console.warn('[latuq] Failed to fetch Google Calendar events:', err.message);
      res.json([]);
    }
  })
);

export default router;
