import authTokenStore from './authTokenStore';
import httpService from './httpService';

const API_BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:3000';

function resolveAdImageUrl(imageUrl) {
  const value = String(imageUrl || '').trim();
  if (!value) {
    return '';
  }

  if (/^https?:\/\//i.test(value) || /^data:/i.test(value) || /^blob:/i.test(value)) {
    return value;
  }

  if (value.startsWith('/')) {
    return `${API_BASE_URL}${value}`;
  }

  return `${API_BASE_URL}/${value}`;
}

const adService = {
  getActiveAds: async ({ lat, lng, limit = 10, targetedOnly = false } = {}) => {
    const params = new URLSearchParams();
    if (Number.isFinite(lat)) params.set('lat', String(lat));
    if (Number.isFinite(lng)) params.set('lng', String(lng));
    params.set('limit', String(limit));
    if (targetedOnly) params.set('targetedOnly', 'true');

    const result = await httpService.request({
      url: `${API_BASE_URL}/api/ad/active?${params.toString()}`,
      method: 'GET',
    });

    return result.data?.items || [];
  },

  listMyAds: async () => {
    const result = await httpService.request({
      url: `${API_BASE_URL}/api/business/ad`,
      method: 'GET',
      headers: {
        ...httpService.buildBearerAuthHeaders(authTokenStore.getAuthToken()),
      },
    });

    return result.data?.items || [];
  },

  createAdAndCheckout: async (payload) => {
    const result = await httpService.request({
      url: `${API_BASE_URL}/api/business/ad`,
      method: 'POST',
      headers: {
        ...httpService.buildBearerAuthHeaders(authTokenStore.getAuthToken()),
      },
      payload,
    });

    return result.data;
  },

  uploadAdImage: async (file) => {
    const formData = new FormData();
    formData.append('image', file);

    const response = await fetch(`${API_BASE_URL}/api/business/ad/upload-image`, {
      method: 'POST',
      credentials: 'include',
      headers: {
        ...httpService.buildBearerAuthHeaders(authTokenStore.getAuthToken()),
      },
      body: formData,
    });

    const parsed = await httpService.parseApiResponse(response);
    return parsed.data;
  },

  createCheckoutSession: async (adId, billingPlan = undefined) => {
    const payload = {};
    if (billingPlan) {
      payload.billingPlan = billingPlan;
    }

    const result = await httpService.request({
      url: `${API_BASE_URL}/api/business/ad/${encodeURIComponent(adId)}/checkout`,
      method: 'POST',
      headers: {
        ...httpService.buildBearerAuthHeaders(authTokenStore.getAuthToken()),
      },
      payload,
    });

    return result.data;
  },

  verifyCheckout: async (sessionId) => {
    const result = await httpService.request({
      url: `${API_BASE_URL}/api/business/ad/verify-checkout`,
      method: 'POST',
      headers: {
        ...httpService.buildBearerAuthHeaders(authTokenStore.getAuthToken()),
      },
      payload: { sessionId },
    });

    return result.data;
  },

  adminListAds: async (params = {}) => {
    const query = new URLSearchParams();
    Object.entries(params).forEach(([key, value]) => {
      if (value !== undefined && value !== null && `${value}`.trim() !== '') {
        query.set(key, String(value));
      }
    });

    const result = await httpService.request({
      url: `${API_BASE_URL}/api/admin/ad${query.toString() ? `?${query.toString()}` : ''}`,
      method: 'GET',
      headers: {
        ...httpService.buildBearerAuthHeaders(authTokenStore.getAuthToken()),
      },
    });

    return result.data?.items || [];
  },

  adminApproveAd: async (adId) => {
    const result = await httpService.request({
      url: `${API_BASE_URL}/api/admin/ad/${encodeURIComponent(adId)}/approve`,
      method: 'POST',
      headers: {
        ...httpService.buildBearerAuthHeaders(authTokenStore.getAuthToken()),
      },
      payload: {},
    });

    return result.data;
  },

  adminUpdateAdStatus: async (adId, status) => {
    const result = await httpService.request({
      url: `${API_BASE_URL}/api/admin/ad/${encodeURIComponent(adId)}/status`,
      method: 'POST',
      headers: {
        ...httpService.buildBearerAuthHeaders(authTokenStore.getAuthToken()),
      },
      payload: { status },
    });

    return result.data;
  },

  adminRejectAd: async (adId, payload) => {
    const requestPayload = {
      reason: payload?.reason,
      issueRefund: payload?.issueRefund,
    };

    const result = await httpService.request({
      url: `${API_BASE_URL}/api/admin/ad/${encodeURIComponent(adId)}/reject`,
      method: 'POST',
      headers: {
        ...httpService.buildBearerAuthHeaders(authTokenStore.getAuthToken()),
      },
      payload: requestPayload,
    });

    return result.data;
  },

  adminCancelAd: async (adId, payload) => {
    const requestPayload = {
      reason: payload?.reason,
      issueRefund: payload?.issueRefund,
    };

    const result = await httpService.request({
      url: `${API_BASE_URL}/api/admin/ad/${encodeURIComponent(adId)}/cancel`,
      method: 'POST',
      headers: {
        ...httpService.buildBearerAuthHeaders(authTokenStore.getAuthToken()),
      },
      payload: requestPayload,
    });

    return result.data;
  },

  resolveAdImageUrl,
};

export default adService;