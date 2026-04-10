let authToken = null;
let authUserId = null;

const authTokenStore = {
  setAuthSession(token, user = null) {
    authToken = typeof token === 'string' && token.trim() ? token.trim() : null;

    if (user && (user._id || user.id)) {
      authUserId = String(user._id || user.id);
    } else if (!authToken) {
      authUserId = null;
    }
  },

  clearAuthSession() {
    authToken = null;
    authUserId = null;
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
