import { requestJson } from './requestJson';
import { clearAuthSession, getAuthToken, setAuthSession } from './authTokenStore';

const API_ROOT = import.meta.env.VITE_API_URL || 'http://localhost:3000';
const USER_API_BASE = `${API_ROOT}/api/user`;

function getAuthHeaders() {
  const token = getAuthToken();
  return token ? { Authorization: `Bearer ${token}` } : {};
}

async function requestUserApi(endpoint, method, payload = {}) {
  return requestJson({
    baseUrl: USER_API_BASE,
    endpoint,
    payload,
    method,
    headers: getAuthHeaders(),
  }).then((result) => result.data);
}

function postJson(endpoint, payload = {}) {
  return requestUserApi(endpoint, 'POST', payload);
}

export async function loginUser({ email, password }) {
  const data = await postJson('/login', { email, password });
  setAuthSession(data?.token, data?.user || null);
  return data;
}

export async function logoutUser() {
  const data = await postJson('/logout');
  clearAuthSession();
  return data;
}

export function requestPasswordReset({ email }) {
  return postJson('/forgetpassword', { email });
}

export function createUser({ name, email, password, confirmPassword }) {
  return postJson('/', {
    name,
    email,
    password,
    confirmPassword,
  });
}

export function updateUserProfile({ name, email, password = '', confirmPassword = '' }) {
  return requestUserApi('/', 'PATCH', {
    name,
    email,
    password,
    confirmPassword,
  });
}

export function getUserProfile() {
  return requestUserApi('/', 'GET');
}

export async function hydrateAuthSession() {
  try {
    const data = await getUserProfile();
    setAuthSession(null, data?.user || null);
    return data;
  } catch {
    clearAuthSession();
    return null;
  }
}

export function resetPassword({ userId, token, newPassword, confirmPassword }) {
  if (!userId || !token) {
    throw new Error('Reset link is missing required user id or token. Please request a new link.');
  }

  const encodedUserId = encodeURIComponent(userId);
  const encodedToken = encodeURIComponent(token);

  return (async () => {
    const result = await requestJson({
      baseUrl: USER_API_BASE,
      endpoint: `/resetpassword/${encodedUserId}/${encodedToken}`,
      payload: {
        password: newPassword,
        confirmPassword,
      },
      method: 'POST',
      allow404: true,
      headers: getAuthHeaders(),
    });

    if (!result.notFound) {
      return result.data;
    }

    throw new Error('Reset password API route was not found. Please verify your backend reset endpoint path and method.');
  })();
}

export function validateResetPasswordLink({ userId, token }) {
  if (!userId || !token) {
    throw new Error('Reset link is missing required user id or token. Please request a new reset link.');
  }

  const encodedUserId = encodeURIComponent(userId);
  const encodedToken = encodeURIComponent(token);

  return (async () => {
    const result = await requestJson({
      baseUrl: USER_API_BASE,
      endpoint: `/resetpassword/${encodedUserId}/${encodedToken}`,
      method: 'GET',
      allow404: true,
      headers: getAuthHeaders(),
    });

    if (!result.notFound) {
      return result.data;
    }

    throw new Error('Reset link is invalid or has expired. Please request a new link.');
  })();
}

export function changeEmail({ userId, token }) {
  if (!userId || !token) {
    throw new Error('Change email link is missing required user id or token. Please request a new link.');
  }

  const encodedUserId = encodeURIComponent(userId);
  const encodedToken = encodeURIComponent(token);

  return requestJson({
    baseUrl: USER_API_BASE,
    endpoint: `/changeemail/${encodedUserId}/${encodedToken}`,
    method: 'GET',
    allow404: true,
    headers: getAuthHeaders(),
  }).then((result) => {
    if (result.notFound) {
      throw new Error('Change email link is invalid or has expired. Please request a new link.');
    }

    return result.data;
  });
}
