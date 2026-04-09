const API_BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:3000';
import { clearAuthSession, getAuthToken, setAuthSession } from '../api/authTokenStore';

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

const userService = {
  // Admin user CRUD
  getAllUsers: async () => {
    const response = await fetch(`${API_BASE_URL}/api/admin/user`);
    const data = await parseResponse(response);
    return data?.users || [];
  },

  getUserById: async (id) => {
    const response = await fetch(`${API_BASE_URL}/api/admin/user/${id}`);
    const data = await parseResponse(response);
    return data?.user;
  },

  createUser: async (userData) => {
    const response = await fetch(`${API_BASE_URL}/api/admin/user`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(userData),
    });
    return parseResponse(response);
  },

  updateUser: async (id, userData) => {
    const response = await fetch(`${API_BASE_URL}/api/admin/user/${id}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(userData),
    });
    return parseResponse(response);
  },

  deleteUser: async (id) => {
    const response = await fetch(`${API_BASE_URL}/api/admin/user/${id}`, {
      method: 'DELETE',
    });
    return parseResponse(response);
  },

  // Auth and self-service user APIs
  register: async (payload) => {
    const response = await fetch(`${API_BASE_URL}/api/user`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    return parseResponse(response);
  },

  login: async (payload) => {
    const response = await fetch(`${API_BASE_URL}/api/user/login`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await parseResponse(response);
    setAuthSession(data?.token, data?.user || null);
    return data;
  },

  getProfile: async () => {
    const response = await fetch(`${API_BASE_URL}/api/user/profile`, {
      method: 'GET',
      credentials: 'include',
      headers: { ...getAuthHeaders() },
    });
    return parseResponse(response);
  },

  updateProfile: async (id, payload) => {
    const response = await fetch(`${API_BASE_URL}/api/user/${id}`, {
      method: 'PATCH',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
      body: JSON.stringify(payload),
    });
    return parseResponse(response);
  },

  logout: async () => {
    const response = await fetch(`${API_BASE_URL}/api/user/logout`, {
      method: 'POST',
      credentials: 'include',
      headers: { ...getAuthHeaders() },
    });
    const data = await parseResponse(response);
    clearAuthSession();
    return data;
  },

  forgetPassword: async (email) => {
    const response = await fetch(`${API_BASE_URL}/api/user/forgetpassword`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email }),
    });
    return parseResponse(response);
  },

  validateResetLink: async (id, token) => {
    const response = await fetch(`${API_BASE_URL}/api/user/resetpassword/${id}/${token}`, {
      method: 'GET',
      credentials: 'include',
    });

    if (response.status === 204) {
      return { valid: true };
    }

    await parseResponse(response);
    return { valid: false };
  },

  resetPassword: async (id, token, password, confirmPassword) => {
    const response = await fetch(`${API_BASE_URL}/api/user/resetpassword/${id}/${token}`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password, confirmPassword }),
    });
    return parseResponse(response);
  },

  // Carpark APIs
  getLTALiveCarparkAvailability: async () => {
    const response = await fetch(`${API_BASE_URL}/api/carpark/LTALiveCarparkAvailability`);
    return parseResponse(response);
  },

  getURAParkingPlaces: async () => {
    const response = await fetch(`${API_BASE_URL}/api/carpark/URAParkingPlaces`);
    return parseResponse(response);
  },
};

export default userService;
