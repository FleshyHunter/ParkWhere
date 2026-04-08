const API_BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:3000';
const AUTH_USER_STORAGE_KEY = 'carpark-auth-user';

function getAuthenticatedUserId() {
  return localStorage.getItem(AUTH_USER_STORAGE_KEY);
}

function getAuthHeaders() {
  const userId = getAuthenticatedUserId();
  return userId ? { 'x-user-id': userId } : {};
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
      headers: { ...getAuthHeaders() },
    });
    return parseResponse(response);
  },

  create: async (payload) => {
    const response = await fetch(`${API_BASE_URL}/api/review`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
      body: JSON.stringify(payload),
    });
    return parseResponse(response);
  },

  update: async (id, payload) => {
    const response = await fetch(`${API_BASE_URL}/api/review/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
      body: JSON.stringify(payload),
    });
    return parseResponse(response);
  },

  remove: async (id) => {
    const response = await fetch(`${API_BASE_URL}/api/review/${id}`, {
      method: 'DELETE',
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
