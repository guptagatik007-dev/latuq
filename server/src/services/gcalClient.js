import { google } from 'googleapis';
import { createId, execute, queryGet } from '../db.js';

export const GCAL_SCOPE = 'https://www.googleapis.com/auth/calendar';

export function isGcalConfigured() {
  return Boolean(
    process.env.GOOGLE_CLIENT_ID?.trim() && process.env.GOOGLE_CLIENT_SECRET?.trim()
  );
}

export function createOAuthClient() {
  const clientId = process.env.GOOGLE_CLIENT_ID?.trim();
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim();
  const redirectUri =
    process.env.GOOGLE_REDIRECT_URI?.trim() ||
    'http://localhost:3001/api/focus/auth/google/callback';

  return new google.auth.OAuth2(clientId, clientSecret, redirectUri);
}

export async function getStoredToken(userId = null) {
  if (userId) {
    return queryGet(
      "SELECT * FROM oauth_tokens WHERE provider = 'google' AND user_id = ? LIMIT 1",
      [userId]
    );
  }
  return queryGet("SELECT * FROM oauth_tokens WHERE provider = 'google' LIMIT 1");
}

export async function saveTokens(tokens, userId = null) {
  const existing = await getStoredToken(userId);
  if (existing) {
    await execute(
      `UPDATE oauth_tokens
       SET access_token = COALESCE(?, access_token),
           refresh_token = COALESCE(?, refresh_token),
           expiry_date = COALESCE(?, expiry_date)
       WHERE id = ?`,
      [
        tokens.access_token ?? null,
        tokens.refresh_token ?? null,
        tokens.expiry_date ?? null,
        existing.id,
      ]
    );
    return existing.id;
  }

  const id = createId();
  await execute(
    `INSERT INTO oauth_tokens (id, provider, access_token, refresh_token, expiry_date, target_calendar_id, user_id)
     VALUES (?, 'google', ?, ?, ?, 'primary', ?)`,
    [
      id,
      tokens.access_token ?? null,
      tokens.refresh_token ?? null,
      tokens.expiry_date ?? null,
      userId,
    ]
  );
  return id;
}

export async function getAuthorizedCalendar(userId = null) {
  if (!isGcalConfigured()) return null;
  const tokenRow = await getStoredToken(userId);
  if (!tokenRow || (!tokenRow.access_token && !tokenRow.refresh_token)) {
    return null;
  }

  const oauth2Client = createOAuthClient();
  oauth2Client.setCredentials({
    access_token: tokenRow.access_token || undefined,
    refresh_token: tokenRow.refresh_token || undefined,
    expiry_date: tokenRow.expiry_date ? Number(tokenRow.expiry_date) : undefined,
  });

  oauth2Client.on('tokens', (newTokens) => {
    saveTokens(newTokens, userId).catch((err) => {
      console.error('[latuq] Failed to persist refreshed Google tokens:', err);
    });
  });

  const calendar = google.calendar({ version: 'v3', auth: oauth2Client });
  return {
    calendar,
    oauth2Client,
    tokenRow,
    targetCalendarId: tokenRow.target_calendar_id || 'primary',
  };
}

function buildEventBody(schedule, { taskTitle, segmentTitle } = {}) {
  const summary = segmentTitle
    ? `${segmentTitle} (${taskTitle || 'Latuq'})`
    : taskTitle || 'Latuq Focus Block';
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';

  return {
    summary,
    description: `Planned in Latuq (${schedule.planned_mins || 25}m)`,
    start: {
      dateTime: `${schedule.date}T${schedule.start_time}:00`,
      timeZone,
    },
    end: {
      dateTime: `${schedule.date}T${schedule.end_time}:00`,
      timeZone,
    },
  };
}

export async function createGcalEvent(schedule, meta = {}) {
  try {
    const authCtx = await getAuthorizedCalendar(meta.userId || schedule.user_id || null);
    if (!authCtx) return { gcal_synced: false };

    const res = await authCtx.calendar.events.insert({
      calendarId: authCtx.targetCalendarId,
      requestBody: buildEventBody(schedule, meta),
    });

    return {
      gcal_synced: true,
      gcal_event_id: res.data.id || null,
      gcal_calendar_id: authCtx.targetCalendarId,
    };
  } catch (err) {
    console.warn('[latuq] Google Calendar create event failed (kept local):', err.message);
    return { gcal_synced: false };
  }
}

export async function updateGcalEvent(schedule, meta = {}) {
  if (!schedule.gcal_event_id) return { gcal_synced: false };
  try {
    const authCtx = await getAuthorizedCalendar(meta.userId || schedule.user_id || null);
    if (!authCtx) return { gcal_synced: false };

    await authCtx.calendar.events.patch({
      calendarId: schedule.gcal_calendar_id || authCtx.targetCalendarId,
      eventId: schedule.gcal_event_id,
      requestBody: buildEventBody(schedule, meta),
    });

    return { gcal_synced: true };
  } catch (err) {
    console.warn('[latuq] Google Calendar update event failed (kept local):', err.message);
    return { gcal_synced: false };
  }
}

export async function deleteGcalEvent(gcalEventId, gcalCalendarId = null, userId = null) {
  if (!gcalEventId) return { gcal_synced: false };
  try {
    const authCtx = await getAuthorizedCalendar(userId);
    if (!authCtx) return { gcal_synced: false };

    await authCtx.calendar.events.delete({
      calendarId: gcalCalendarId || authCtx.targetCalendarId,
      eventId: gcalEventId,
    });

    return { gcal_synced: true };
  } catch (err) {
    console.warn('[latuq] Google Calendar delete event failed (kept local):', err.message);
    return { gcal_synced: false };
  }
}
