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

export const sessionsApi = {
  getActiveSession: () => request('/sessions/active'),
  startSession: (payload) =>
    request('/sessions/start', { method: 'POST', body: JSON.stringify(payload) }),
  pauseSession: (id) =>
    request(`/sessions/${id}/pause`, { method: 'PATCH' }),
  resumeSession: (id) =>
    request(`/sessions/${id}/resume`, { method: 'PATCH' }),
  completeSession: (id, status = 'completed', scheduleId = null) =>
    request(`/sessions/${id}/complete`, {
      method: 'PATCH',
      body: JSON.stringify({ status, schedule_id: scheduleId }),
    }),
  getSummary: (date) =>
    request(`/sessions/summary?date=${encodeURIComponent(date)}`),
};
