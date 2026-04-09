let authToken = null;
let authUserId = null;

export function setAuthSession(token, user = null) {
  authToken = typeof token === 'string' && token.trim() ? token.trim() : null;

  if (user && (user._id || user.id)) {
    authUserId = String(user._id || user.id);
  } else if (!authToken) {
    authUserId = null;
  }
}

export function clearAuthSession() {
  authToken = null;
  authUserId = null;
}

export function getAuthToken() {
  return authToken;
}

export function getAuthUserId() {
  return authUserId;
}

export function hasAuthSession() {
  return Boolean(authToken || authUserId);
}
