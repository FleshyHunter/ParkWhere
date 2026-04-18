import authTokenStore from './authTokenStore';
import httpService from './httpService';

const API_BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:3000';

function buildReviewPayload(payload) {
  const formData = new FormData();

  Object.entries(payload || {}).forEach(([key, value]) => {
    if (value === undefined || value === null) {
      return;
    }

    if (key === 'tags' && Array.isArray(value)) {
      value.forEach((tag) => {
        formData.append('tags', tag);
      });
      return;
    }

    if (key === 'image') {
      if (value instanceof File) {
        formData.append('image', value);
      }
      return;
    }

    if (typeof value === 'boolean') {
      formData.append(key, value ? 'true' : 'false');
      return;
    }

    formData.append(key, value);
  });

  return formData;
}

const reviewService = {
  listForCarpark: async ({ carparkId, carparkSource, carparkName }) => {
    const params = new URLSearchParams({ carparkId, carparkSource });
    if (carparkName) params.append('carparkName', carparkName);
    const result = await httpService.request({
      url: `${API_BASE_URL}/api/review?${params.toString()}`,
      method: 'GET',
      headers: {
        ...httpService.buildBearerAuthHeaders(authTokenStore.getAuthToken()),
      },
    });
    return result.data;
  },

  listMine: async (params = {}) => {
    const query = new URLSearchParams();
    Object.entries(params).forEach(([key, value]) => {
      if (value !== undefined && value !== null && `${value}`.trim() !== '') {
        query.set(key, value);
      }
    });

    const queryString = query.toString();
    const result = await httpService.request({
      url: `${API_BASE_URL}/api/review/me${queryString ? `?${queryString}` : ''}`,
      method: 'GET',
      headers: {
        ...httpService.buildBearerAuthHeaders(authTokenStore.getAuthToken()),
      },
    });
    return result.data;
  },

  create: async (payload) => {
    const result = await httpService.request({
      url: `${API_BASE_URL}/api/review`,
      method: 'POST',
      headers: {
        ...httpService.buildBearerAuthHeaders(authTokenStore.getAuthToken()),
      },
      payload: buildReviewPayload(payload),
    });
    return result.data;
  },

  update: async (id, payload) => {
    const result = await httpService.request({
      url: `${API_BASE_URL}/api/review/${id}`,
      method: 'PATCH',
      headers: {
        ...httpService.buildBearerAuthHeaders(authTokenStore.getAuthToken()),
      },
      payload: buildReviewPayload(payload),
    });
    return result.data;
  },

  remove: async (id) => {
    const result = await httpService.request({
      url: `${API_BASE_URL}/api/review/${id}`,
      method: 'DELETE',
      headers: {
        ...httpService.buildBearerAuthHeaders(authTokenStore.getAuthToken()),
      },
    });
    return result.data;
  },

  // Admin
  adminListAll: async (params = {}) => {
    const query = new URLSearchParams();
    Object.entries(params).forEach(([key, value]) => {
      if (value !== undefined && value !== null && `${value}`.trim() !== '') {
        query.set(key, value);
      }
    });

    const queryString = query.toString();
    const result = await httpService.request({
      url: `${API_BASE_URL}/api/admin/review${queryString ? `?${queryString}` : ''}`,
      method: 'GET',
      headers: {
        ...httpService.buildBearerAuthHeaders(authTokenStore.getAuthToken()),
      },
    });
    return result.data;
  },

  adminFlag: async (id) => {
    const result = await httpService.request({
      url: `${API_BASE_URL}/api/admin/review/${id}/flag`,
      method: 'PATCH',
      headers: {
        ...httpService.buildBearerAuthHeaders(authTokenStore.getAuthToken()),
      },
    });
    return result.data;
  },

  adminUnflag: async (id) => {
    const result = await httpService.request({
      url: `${API_BASE_URL}/api/admin/review/${id}/unflag`,
      method: 'PATCH',
      headers: {
        ...httpService.buildBearerAuthHeaders(authTokenStore.getAuthToken()),
      },
    });
    return result.data;
  },

  adminDelete: async (id) => {
    const result = await httpService.request({
      url: `${API_BASE_URL}/api/admin/review/${id}`,
      method: 'DELETE',
      headers: {
        ...httpService.buildBearerAuthHeaders(authTokenStore.getAuthToken()),
      },
    });
    return result.data;
  },
};

export default reviewService;
