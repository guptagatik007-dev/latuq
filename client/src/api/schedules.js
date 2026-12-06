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

export const schedulesApi = {
  getSchedules: (date) =>
    request(`/schedules?date=${encodeURIComponent(date)}`),
  getSchedulesRange: (startDate, endDate) =>
    request(
      `/schedules?start_date=${encodeURIComponent(startDate)}&end_date=${encodeURIComponent(endDate)}`
    ),
  createSchedule: (payload) =>
    request('/schedules', { method: 'POST', body: JSON.stringify(payload) }),
  updateSchedule: (id, payload) =>
    request(`/schedules/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }),
  deleteSchedule: (id) =>
    request(`/schedules/${id}`, { method: 'DELETE' }),
  rollover: (payload) =>
    request('/schedules/rollover', { method: 'POST', body: JSON.stringify(payload) }),
};
