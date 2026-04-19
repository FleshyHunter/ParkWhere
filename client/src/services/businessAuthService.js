import authTokenStore from './authTokenStore';
import httpService from './httpService';

const API_BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:3000';

const businessAuthService = {
  login: async (payload) => {
    const result = await httpService.request({
      url: `${API_BASE_URL}/api/business/auth/login`,
      method: 'POST',
      payload,
    });

    const data = result.data;
    authTokenStore.setAuthSession(data?.token, data?.user || null);
    return data;
  },

  getProfile: async () => {
    const result = await httpService.request({
      url: `${API_BASE_URL}/api/business/auth/profile`,
      method: 'GET',
      headers: {
        ...httpService.buildBearerAuthHeaders(authTokenStore.getAuthToken()),
      },
    });

    return result.data;
  },
};

export default businessAuthService;