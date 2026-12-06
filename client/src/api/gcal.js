const API_BASE = `${import.meta.env.VITE_API_URL || ''}/api/focus`;

async function request(path, options = {}) {
  const res = await fetch(`${API_BASE}${path}`, {
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
    ...options,
  });

  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    try {
      const body = await res.json();
      if (body.error) message = body.error;
    } catch {
      // ignore non-JSON error body
    }
    throw new Error(message);
  }
  return res.json();
}

export const gcalApi = {
  getAuthUrl: () => `${API_BASE}/auth/google`,
  getStatus: () => request('/auth/google/status'),
  disconnect: () => request('/auth/google/disconnect', { method: 'POST' }),
  getCalendars: () => request('/gcal/calendars'),
  selectCalendar: (payload) =>
    request('/gcal/calendar', { method: 'POST', body: JSON.stringify(payload) }),
  getEvents: (start, end) =>
    request(`/gcal/events?start=${encodeURIComponent(start)}&end=${encodeURIComponent(end)}`),
};
