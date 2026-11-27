/**
 * FORGE-X API client.
 * Uses the same relative base URL as the rest of the app so the Vite proxy applies.
 */

const BASE = '/api/forgex';

async function request(path, options = {}) {
  const response = await fetch(`${BASE}${path}`, {
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
    ...options,
  });

  let payload = null;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }

  if (!response.ok) {
    const message = payload?.message || `Request failed with status ${response.status}`;
    throw new Error(message);
  }
  return payload;
}

export const getOverview = () => request('/overview');

export const getEvents = (params = {}) => {
  const query = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '') query.set(key, value);
  });
  const suffix = query.toString();
  return request(`/events${suffix ? `?${suffix}` : ''}`);
};

export const getEvent = (eventId) => request(`/events/${encodeURIComponent(eventId)}`);

export const getPerformance = () => request('/model/performance');

/** Live tracked objects: CelesTrak GP elements propagated with SGP4. */
export const getLive = () => request('/live');

export const getScene = (eventId) =>
  request(`/scene${eventId ? `?event_id=${encodeURIComponent(eventId)}` : ''}`);

export const getDataset = () => request('/dataset');

export const simulateManeuver = (body) =>
  request('/maneuver/simulate', { method: 'POST', body: JSON.stringify(body) });

export const optimizeManeuver = (body) =>
  request('/maneuver/optimize', { method: 'POST', body: JSON.stringify(body) });

export const retrainModel = () => request('/model/retrain', { method: 'POST' });

export async function uploadCdm(file) {
  const form = new FormData();
  form.append('file', file);
  const response = await fetch(`${BASE}/cdm/upload`, { method: 'POST', body: form });
  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(payload?.message || `Upload failed with status ${response.status}`);
  }
  return payload;
}
