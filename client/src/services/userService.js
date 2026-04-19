import authTokenStore from './authTokenStore';
import deviceIdentityStore from './deviceIdentityStore';
import httpService from './httpService';

const API_BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:3000';

function isUnauthorizedError(error) {
  return error instanceof httpService.ApiRequestError && error.status === 401;
}

function buildDeviceHeaders() {
  return {
    'X-Device-Id': deviceIdentityStore.getDeviceId(),
  };
}

// Module-level cache for carpark listings. Browsing away and back within the
// TTL window returns instantly instead of re-fetching ~2000 rows over the
// network. Keep the window short so live availability doesn't get too stale.
const CARPARK_LISTINGS_TTL_MS = 60_000;
let carparkListingsCache = null;

const userService = {
  // Admin user CRUD
  getAllUsers: async (params = {}) => {
    const query = new URLSearchParams();
    Object.entries(params).forEach(([key, value]) => {
      if (value !== undefined && value !== null && `${value}`.trim() !== '') {
        query.set(key, value);
      }
    });

    const queryString = query.toString();
    const url = `${API_BASE_URL}/api/admin/user${queryString ? `?${queryString}` : ''}`;

    const result = await httpService.request({
      url,
      method: 'GET',
      headers: { ...httpService.buildBearerAuthHeaders(authTokenStore.getAuthToken()) },
    });

    return result.data;
  },

  getUserById: async (id) => {
    const result = await httpService.request({
      url: `${API_BASE_URL}/api/admin/user/${id}`,
      method: 'GET',
      headers: { ...httpService.buildBearerAuthHeaders(authTokenStore.getAuthToken()) },
    });
    const data = result.data;
    return data?.user;
  },

  getUserDevices: async (id) => {
    const result = await httpService.request({
      url: `${API_BASE_URL}/api/admin/user/${id}/devices`,
      method: 'GET',
      headers: { ...httpService.buildBearerAuthHeaders(authTokenStore.getAuthToken()) },
    });

    return result.data;
  },

  deleteUserDevice: async (id, deviceId) => {
    const result = await httpService.request({
      url: `${API_BASE_URL}/api/admin/user/${id}/devices/${deviceId}`,
      method: 'DELETE',
      headers: { ...httpService.buildBearerAuthHeaders(authTokenStore.getAuthToken()) },
    });

    return result.data;
  },

  sendUserNotification: async (id, payload) => {
    const result = await httpService.request({
      url: `${API_BASE_URL}/api/admin/user/${id}/notifications`,
      method: 'POST',
      headers: { ...httpService.buildBearerAuthHeaders(authTokenStore.getAuthToken()) },
      payload,
    });

    return result.data;
  },

  createUser: async (userData) => {
    const result = await httpService.request({
      url: `${API_BASE_URL}/api/admin/user`,
      method: 'POST',
      headers: {
        ...httpService.buildBearerAuthHeaders(authTokenStore.getAuthToken()),
      },
      payload: userData,
    });
    return result.data;
  },

  updateUser: async (id, userData) => {
    const result = await httpService.request({
      url: `${API_BASE_URL}/api/admin/user/${id}`,
      method: 'PUT',
      headers: {
        ...httpService.buildBearerAuthHeaders(authTokenStore.getAuthToken()),
      },
      payload: userData,
    });
    return result.data;
  },

  deleteUser: async (id) => {
    const result = await httpService.request({
      url: `${API_BASE_URL}/api/admin/user/${id}`,
      method: 'DELETE',
      headers: {
        ...httpService.buildBearerAuthHeaders(authTokenStore.getAuthToken()),
      },
    });
    return result.data;
  },

  // Auth and self-service user APIs
  register: async (payload) => {
    const result = await httpService.request({
      url: `${API_BASE_URL}/api/user`,
      method: 'POST',
      payload,
    });
    return result.data;
  },

  login: async (payload) => {
    const result = await httpService.request({
      url: `${API_BASE_URL}/api/user/login`,
      method: 'POST',
      payload,
    });
    const data = result.data;
    authTokenStore.setAuthSession(data?.token, data?.user || null);
    return data;
  },

  hydrateAuthSession: async () => {
    try {
      const data = await userService.getProfile();
      authTokenStore.setAuthSession(authTokenStore.getAuthToken(), data?.user || null);
      return data;
    } catch (error) {
      if (!isUnauthorizedError(error)) {
        throw error;
      }

      authTokenStore.clearAuthSession();
      return null;
    }
  },

  getAuthSessionStatus: async () => {
    const hasLocalSession = authTokenStore.hasAuthSession();

    try {
      const data = await userService.hydrateAuthSession();

      if (!data?.user) {
        return { isAuthenticated: false, user: null };
      }

      return {
        isAuthenticated: Boolean(data?.user?.id || data?.user?._id),
        user: data?.user || null,
      };
    } catch {
      if (!hasLocalSession) {
        return { isAuthenticated: false, user: null };
      }

      const storedUserId = authTokenStore.getAuthUserId();
      return {
        isAuthenticated: true,
        user: storedUserId ? { id: storedUserId, _id: storedUserId } : null,
      };
    }
  },

  getProfile: async () => {
    const result = await httpService.request({
      url: `${API_BASE_URL}/api/user/profile`,
      method: 'GET',
      headers: { ...httpService.buildBearerAuthHeaders(authTokenStore.getAuthToken()) },
    });
    return result.data;
  },

  updateProfile: async (payload) => {
    const result = await httpService.request({
      url: `${API_BASE_URL}/api/user`,
      method: 'PATCH',
      headers: { ...httpService.buildBearerAuthHeaders(authTokenStore.getAuthToken()) },
      payload,
    });
    return result.data;
  },

  logout: async () => {
    const result = await httpService.request({
      url: `${API_BASE_URL}/api/user/logout`,
      method: 'POST',
      headers: { ...httpService.buildBearerAuthHeaders(authTokenStore.getAuthToken()) },
    });
    const data = result.data;
    authTokenStore.clearAuthSession();
    return data;
  },

  forgetPassword: async (email) => {
    const result = await httpService.request({
      url: `${API_BASE_URL}/api/user/forgetpassword`,
      method: 'POST',
      payload: { email },
    });
    return result.data;
  },

  validateResetLink: async (id, token) => {
    const response = await fetch(`${API_BASE_URL}/api/user/resetpassword/${id}/${token}`, {
      method: 'GET',
      credentials: 'include',
    });

    if (response.status === 204) {
      return { valid: true };
    }

    await httpService.parseApiResponse(response);
    return { valid: false };
  },

  resetPassword: async (id, token, password, confirmPassword) => {
    const result = await httpService.request({
      url: `${API_BASE_URL}/api/user/resetpassword/${id}/${token}`,
      method: 'POST',
      payload: { password, confirmPassword },
    });
    return result.data;
  },

  changeEmail: async ({ userId, token }) => {
    if (!userId || !token) {
      throw new Error('Change email link is missing required user id or token. Please request a new link.');
    }

    const encodedUserId = encodeURIComponent(userId);
    const encodedToken = encodeURIComponent(token);

    const result = await httpService.request({
      url: `${API_BASE_URL}/api/user/changeemail/${encodedUserId}/${encodedToken}`,
      method: 'GET',
      headers: { ...httpService.buildBearerAuthHeaders(authTokenStore.getAuthToken()) },
    });

    return result.data;
  },

  verifyEmail: async ({ userId, token }) => {
    if (!userId || !token) {
      throw new Error('Verification link is missing required user id or token. Please request a new link.');
    }
    const encodedUserId = encodeURIComponent(userId);
    const encodedToken = encodeURIComponent(token);
    const result = await httpService.request({
      url: `${API_BASE_URL}/api/user/verifyemail/${encodedUserId}/${encodedToken}`,
      method: 'GET',
    });
    return result.data;
  },

  resendVerifyEmail: async () => {
    const result = await httpService.request({
      url: `${API_BASE_URL}/api/user/resendverifyemail`,
      method: 'POST',
      headers: { ...httpService.buildBearerAuthHeaders(authTokenStore.getAuthToken()) },
    });
    return result.data;
  },

  getMappedDevices: async () => {
    const result = await httpService.request({
      url: `${API_BASE_URL}/api/user/mapped-devices`,
      method: 'GET',
      headers: { ...httpService.buildBearerAuthHeaders(authTokenStore.getAuthToken()) },
    });
    return result.data;
  },

  deleteMappedDevice: async (mappedDeviceId) => {
    const result = await httpService.request({
      url: `${API_BASE_URL}/api/user/mapped-devices/${encodeURIComponent(mappedDeviceId)}`,
      method: 'DELETE',
      headers: { ...httpService.buildBearerAuthHeaders(authTokenStore.getAuthToken()) },
    });
    return result.data;
  },

  getNotificationHistory: async (params = {}) => {
    const query = new URLSearchParams();
    Object.entries(params).forEach(([key, value]) => {
      if (value !== undefined && value !== null && `${value}`.trim() !== '') {
        query.set(key, value);
      }
    });

    const queryString = query.toString();
    const result = await httpService.request({
      url: `${API_BASE_URL}/api/user/notifications${queryString ? `?${queryString}` : ''}`,
      method: 'GET',
      headers: {
        ...buildDeviceHeaders(),
        ...httpService.buildBearerAuthHeaders(authTokenStore.getAuthToken()),
      },
    });

    return result.data;
  },

  setNotificationReadState: async (notificationId, isRead) => {
    const result = await httpService.request({
      url: `${API_BASE_URL}/api/user/notifications/${encodeURIComponent(notificationId)}/read`,
      method: 'PATCH',
      headers: {
        ...buildDeviceHeaders(),
        ...httpService.buildBearerAuthHeaders(authTokenStore.getAuthToken()),
      },
      payload: { isRead },
    });

    return result.data;
  },

  sendArrivalReviewPrompt: async ({ source, code, title, endpoint } = {}) => {
    const result = await httpService.request({
      url: `${API_BASE_URL}/api/user/notifications/review-arrival`,
      method: 'POST',
      headers: {
        ...buildDeviceHeaders(),
        ...httpService.buildBearerAuthHeaders(authTokenStore.getAuthToken()),
      },
      payload: {
        source,
        code,
        title,
        endpoint,
      },
    });

    return result.data;
  },

  sendArrivalEVPrompt: async ({ locationId, name, endpoint } = {}) => {
    const result = await httpService.request({
      url: `${API_BASE_URL}/api/user/notifications/ev-arrival`,
      method: 'POST',
      headers: {
        ...buildDeviceHeaders(),
        ...httpService.buildBearerAuthHeaders(authTokenStore.getAuthToken()),
      },
      payload: {
        locationId,
        name,
        endpoint,
      },
    });

    return result.data;
  },

  savePushSubscription: async (subscription) => {
    const result = await httpService.request({
      url: `${API_BASE_URL}/api/user/push-subscription`,
      method: 'POST',
      headers: {
        ...buildDeviceHeaders(),
        ...httpService.buildBearerAuthHeaders(authTokenStore.getAuthToken()),
      },
      payload: { subscription },
    });
    return result.data;
  },

  deletePushSubscription: async (endpoint) => {
    const result = await httpService.request({
      url: `${API_BASE_URL}/api/user/push-subscription`,
      method: 'DELETE',
      headers: {
        ...buildDeviceHeaders(),
        ...httpService.buildBearerAuthHeaders(authTokenStore.getAuthToken()),
      },
      payload: { endpoint },
    });
    return result.data;
  },

  sendPushSubscriptionTest: async (endpoint, delaySeconds = 0) => {
    const result = await httpService.request({
      url: `${API_BASE_URL}/api/user/push-subscription/test`,
      method: 'POST',
      headers: {
        ...buildDeviceHeaders(),
        ...httpService.buildBearerAuthHeaders(authTokenStore.getAuthToken()),
      },
      payload: { endpoint, delaySeconds },
    });
    return result.data;
  },

  // Carpark APIs
  getLTALiveCarparkAvailability: async () => {
    const result = await httpService.request({
      url: `${API_BASE_URL}/api/carpark/LTALiveCarparkAvailability`,
      method: 'GET',
    });
    return result.data;
  },

  getHDBCarparkInformation: async () => {
    const result = await httpService.request({
      url: `${API_BASE_URL}/api/carpark/HDBCarparkInformation`,
      method: 'GET',
    });
    return result.data;
  },

  getLTARawCarparkRates: async () => {
    const result = await httpService.request({
      url: `${API_BASE_URL}/api/carpark/rates/raw/lta`,
      method: 'GET',
    });
    return result.data;
  },

  getURARawCarparkRates: async () => {
    const result = await httpService.request({
      url: `${API_BASE_URL}/api/carpark/rates/raw/ura`,
      method: 'GET',
    });
    return result.data;
  },

  getURAParkingPlacesDB: async () => {
    const result = await httpService.request({
      url: `${API_BASE_URL}/api/carpark/URAParkingPlaces`,
      method: 'GET',
    });
    return result.data;
  },

  getEVChargingPoints: async () => {
    const result = await httpService.request({
      url: `${API_BASE_URL}/api/ev-charging`,
      method: 'GET',
    });
    return result.data;
  },

  getCarparkListings: async ({ bypassCache = false } = {}) => {
    const now = Date.now();
    if (
      !bypassCache
      && carparkListingsCache
      && (now - carparkListingsCache.fetchedAt) < CARPARK_LISTINGS_TTL_MS
    ) {
      return carparkListingsCache.data;
    }

    const result = await httpService.request({
      url: `${API_BASE_URL}/api/carpark/listings`,
      method: 'GET',
    });
    carparkListingsCache = { data: result.data, fetchedAt: now };
    return result.data;
  },

  getCarparkDetails: async (source, code) => {
    const result = await httpService.request({
      url: `${API_BASE_URL}/api/carpark/details/${encodeURIComponent(source)}/${encodeURIComponent(code)}`,
      method: 'GET',
    });
    return result.data;
  },

  // Admin carpark CRUD — backs the Carpark Management screens. All routes
  // are behind ensureApiAdminAuthenticated on the server.
  getCustomCarparks: async () => {
    const result = await httpService.request({
      url: `${API_BASE_URL}/api/admin/carpark`,
      method: 'GET',
      headers: { ...httpService.buildBearerAuthHeaders(authTokenStore.getAuthToken()) },
    });
    return result.data;
  },

  getCustomCarparkFieldOptions: async () => {
    const result = await httpService.request({
      url: `${API_BASE_URL}/api/admin/carpark/field-options`,
      method: 'GET',
      headers: { ...httpService.buildBearerAuthHeaders(authTokenStore.getAuthToken()) },
    });
    return result.data;
  },

  checkCustomCarparkDuplicate: async ({ address, name }) => {
    const result = await httpService.request({
      url: `${API_BASE_URL}/api/admin/carpark/check-duplicate`,
      method: 'POST',
      headers: { ...httpService.buildBearerAuthHeaders(authTokenStore.getAuthToken()) },
      payload: { address, name },
    });
    return result.data;
  },

  downloadCustomCarparkExport: async () => {
    const token = authTokenStore.getAuthToken();
    const response = await fetch(`${API_BASE_URL}/api/admin/carpark/export`, {
      method: 'GET',
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      credentials: 'include',
    });
    if (!response.ok) {
      throw new Error(`Export failed (${response.status}).`);
    }
    const blob = await response.blob();
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `parkwhere-custom-carparks-${Date.now()}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.URL.revokeObjectURL(url);
  },

  getCustomCarparkById: async (id) => {
    const result = await httpService.request({
      url: `${API_BASE_URL}/api/admin/carpark/${encodeURIComponent(id)}`,
      method: 'GET',
      headers: { ...httpService.buildBearerAuthHeaders(authTokenStore.getAuthToken()) },
    });
    return result.data;
  },

  createCustomCarpark: async (payload) => {
    const result = await httpService.request({
      url: `${API_BASE_URL}/api/admin/carpark`,
      method: 'POST',
      headers: { ...httpService.buildBearerAuthHeaders(authTokenStore.getAuthToken()) },
      payload,
    });
    // Invalidate the carpark-listings cache so the new row is visible without
    // waiting out the TTL.
    carparkListingsCache = null;
    return result.data;
  },

  updateCustomCarpark: async (id, payload) => {
    const result = await httpService.request({
      url: `${API_BASE_URL}/api/admin/carpark/${encodeURIComponent(id)}`,
      method: 'PUT',
      headers: { ...httpService.buildBearerAuthHeaders(authTokenStore.getAuthToken()) },
      payload,
    });
    carparkListingsCache = null;
    return result.data;
  },

  deleteCustomCarpark: async (id) => {
    const result = await httpService.request({
      url: `${API_BASE_URL}/api/admin/carpark/${encodeURIComponent(id)}`,
      method: 'DELETE',
      headers: { ...httpService.buildBearerAuthHeaders(authTokenStore.getAuthToken()) },
    });
    carparkListingsCache = null;
    return result.data;
  },

  // Unified "All Carparks" admin listing — HDB, URA, LTA, CUSTOM in one
  // response. Supports pagination, free-text search, and source/status filters.
  getAllCarparks: async ({ page = 1, limit = 50, q = '', source = '', status = '' } = {}) => {
    const query = new URLSearchParams();
    query.set('page', String(page));
    query.set('limit', String(limit));
    if (q) query.set('q', q);
    if (source) query.set('source', source);
    if (status) query.set('status', status);
    const result = await httpService.request({
      url: `${API_BASE_URL}/api/admin/carpark/all?${query.toString()}`,
      method: 'GET',
      headers: { ...httpService.buildBearerAuthHeaders(authTokenStore.getAuthToken()) },
    });
    return result.data;
  },

  softDeleteCarpark: async (source, id) => {
    const result = await httpService.request({
      url: `${API_BASE_URL}/api/admin/carpark/source/${encodeURIComponent(source)}/${encodeURIComponent(id)}`,
      method: 'DELETE',
      headers: { ...httpService.buildBearerAuthHeaders(authTokenStore.getAuthToken()) },
    });
    carparkListingsCache = null;
    return result.data;
  },

  restoreCarpark: async (source, id) => {
    const result = await httpService.request({
      url: `${API_BASE_URL}/api/admin/carpark/source/${encodeURIComponent(source)}/${encodeURIComponent(id)}/restore`,
      method: 'POST',
      headers: { ...httpService.buildBearerAuthHeaders(authTokenStore.getAuthToken()) },
    });
    carparkListingsCache = null;
    return result.data;
  },

  setCarparkPublished: async (source, id, published, inactiveReason = null) => {
    const result = await httpService.request({
      url: `${API_BASE_URL}/api/admin/carpark/source/${encodeURIComponent(source)}/${encodeURIComponent(id)}/publish`,
      method: 'PATCH',
      headers: { ...httpService.buildBearerAuthHeaders(authTokenStore.getAuthToken()) },
      payload: { published: Boolean(published), inactiveReason: inactiveReason || null },
    });
    carparkListingsCache = null;
    return result.data;
  },

  getSourceCarpark: async (source, id) => {
    const result = await httpService.request({
      url: `${API_BASE_URL}/api/admin/carpark/source/${encodeURIComponent(source)}/${encodeURIComponent(id)}`,
      method: 'GET',
      headers: { ...httpService.buildBearerAuthHeaders(authTokenStore.getAuthToken()) },
    });
    return result.data;
  },

  updateSourceCarpark: async (source, id, payload) => {
    const result = await httpService.request({
      url: `${API_BASE_URL}/api/admin/carpark/source/${encodeURIComponent(source)}/${encodeURIComponent(id)}`,
      method: 'PUT',
      headers: { ...httpService.buildBearerAuthHeaders(authTokenStore.getAuthToken()) },
      payload,
    });
    carparkListingsCache = null;
    return result.data;
  },

  getTrafficIncidents: async ({ lat, lng, limit = 5 } = {}) => {
    const query = new URLSearchParams();
    if (Number.isFinite(lat) && Number.isFinite(lng)) {
      query.set('lat', String(lat));
      query.set('lng', String(lng));
    }
    query.set('limit', String(limit));

    const result = await httpService.request({
      url: `${API_BASE_URL}/api/traffic/incidents?${query.toString()}`,
      method: 'GET',
    });
    return result.data;
  },
};

export default userService;
