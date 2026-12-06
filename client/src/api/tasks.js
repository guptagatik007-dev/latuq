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

export const tasksApi = {
  getTasks: () => request('/tasks'),
  createTask: (payload) =>
    request('/tasks', { method: 'POST', body: JSON.stringify(payload) }),
  updateTask: (id, payload) =>
    request(`/tasks/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }),
  deleteTask: (id) =>
    request(`/tasks/${id}`, { method: 'DELETE' }),

  addSegment: (taskId, payload) =>
    request(`/tasks/${taskId}/segments`, { method: 'POST', body: JSON.stringify(payload) }),
  updateSegment: (segmentId, payload) =>
    request(`/segments/${segmentId}`, { method: 'PATCH', body: JSON.stringify(payload) }),
  deleteSegment: (segmentId) =>
    request(`/segments/${segmentId}`, { method: 'DELETE' }),
  reorderSegments: (taskId, segmentIds) =>
    request(`/tasks/${taskId}/segments/reorder`, {
      method: 'PATCH',
      body: JSON.stringify({ segment_ids: segmentIds }),
    }),
};
