const AUTH_TOKEN_STORAGE_KEY = 'carpark-auth-token';
const AUTH_USER_ID_STORAGE_KEY = 'carpark-auth-user';

const canUseStorage = () => typeof window !== 'undefined' && Boolean(window.localStorage);
//test
const readStoredValue = (storageKey) => {
  if (!canUseStorage()) {
    return null;
  }

  const storedValue = window.localStorage.getItem(storageKey);
  if (typeof storedValue !== 'string' || !storedValue.trim()) {
    return null;
  }

  return storedValue.trim();
};
// test
const writeStoredValue = (storageKey, value) => {
  if (!canUseStorage()) {
    return;
  }

  if (value) {
    window.localStorage.setItem(storageKey, value);
    return;
  }

  window.localStorage.removeItem(storageKey);
};

let authToken = readStoredValue(AUTH_TOKEN_STORAGE_KEY);
let authUserId = readStoredValue(AUTH_USER_ID_STORAGE_KEY);

const authTokenStore = {
  setAuthSession(token, user = null) {
    authToken = typeof token === 'string' && token.trim() ? token.trim() : null;

    if (user && (user._id || user.id)) {
      authUserId = String(user._id || user.id);
    } else if (!authToken) {
      authUserId = null;
    }

    writeStoredValue(AUTH_TOKEN_STORAGE_KEY, authToken);
    writeStoredValue(AUTH_USER_ID_STORAGE_KEY, authUserId);
  },

  clearAuthSession() {
    authToken = null;
    authUserId = null;
    writeStoredValue(AUTH_TOKEN_STORAGE_KEY, null);
    writeStoredValue(AUTH_USER_ID_STORAGE_KEY, null);
  },

  getAuthToken() {
    return authToken;
  },

  getAuthUserId() {
    return authUserId;
  },

  hasAuthSession() {
    return Boolean(authToken || authUserId);
  },
};

export default authTokenStore;
