import authTokenStore from './authTokenStore';
import httpService from './httpService';

const API_BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:3000';

const reviewService = {
  listForCarpark: async ({ carparkId, carparkSource, carparkName }) => {
    const params = new URLSearchParams({ carparkId, carparkSource });
    if (carparkName) params.append('carparkName', carparkName);
    const result = await httpService.request({
      url: `${API_BASE_URL}/api/review?${params.toString()}`,
      method: 'GET',
    });
    return result.data;
  },

  listMine: async () => {
    const result = await httpService.request({
      url: `${API_BASE_URL}/api/review/me`,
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
      payload,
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
      payload,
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
  adminListAll: async () => {
    const result = await httpService.request({
      url: `${API_BASE_URL}/api/admin/review`,
      method: 'GET',
      headers: {
        ...httpService.buildBearerAuthHeaders(authTokenStore.getAuthToken()),
      },
    });
    const data = result.data;
    return data?.reviews || [];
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
