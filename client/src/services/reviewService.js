const API_BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:3000';
import { getAuthToken } from '../api/authTokenStore';

function getAuthHeaders() {
  const token = getAuthToken();
  return token ? { Authorization: `Bearer ${token}` } : {};
}

async function parseResponse(response) {
  let payload = null;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }

  if (!response.ok) {
    const message =
      payload?.message ||
      (Array.isArray(payload?.errors) ? payload.errors.join(' ') : null) ||
      `Request failed with status ${response.status}`;
    throw new Error(message);
  }

  return payload;
}

const reviewService = {
  listForCarpark: async ({ carparkId, carparkSource, carparkName }) => {
    const params = new URLSearchParams({ carparkId, carparkSource });
    if (carparkName) params.append('carparkName', carparkName);
    const response = await fetch(`${API_BASE_URL}/api/review?${params.toString()}`);
    return parseResponse(response);
  },

  listMine: async () => {
    const response = await fetch(`${API_BASE_URL}/api/review/me`, {
      credentials: 'include',
      headers: { ...getAuthHeaders() },
    });
    return parseResponse(response);
  },

  create: async (payload) => {
    const response = await fetch(`${API_BASE_URL}/api/review`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
      body: JSON.stringify(payload),
    });
    return parseResponse(response);
  },

  update: async (id, payload) => {
    const response = await fetch(`${API_BASE_URL}/api/review/${id}`, {
      method: 'PATCH',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
      body: JSON.stringify(payload),
    });
    return parseResponse(response);
  },

  remove: async (id) => {
    const response = await fetch(`${API_BASE_URL}/api/review/${id}`, {
      method: 'DELETE',
      credentials: 'include',
      headers: { ...getAuthHeaders() },
    });
    return parseResponse(response);
  },

  // Admin
  adminListAll: async () => {
    const response = await fetch(`${API_BASE_URL}/api/admin/review`);
    const data = await parseResponse(response);
    return data?.reviews || [];
  },

  adminDelete: async (id) => {
    const response = await fetch(`${API_BASE_URL}/api/admin/review/${id}`, {
      method: 'DELETE',
    });
    return parseResponse(response);
  },
};

export default reviewService;
