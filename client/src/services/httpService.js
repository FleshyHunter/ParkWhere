class ApiRequestError extends Error {
  constructor(message, status, data) {
    super(message);
    this.name = 'ApiRequestError';
    this.status = status;
    this.data = data;
  }
}

function getErrorMessage(responseData, fallbackMessage) {
  if (responseData && typeof responseData === 'object') {
    if (Array.isArray(responseData.errors) && responseData.errors.length > 0) {
      const messages = responseData.errors
        .filter((errorMessage) => typeof errorMessage === 'string' && errorMessage.trim())
        .join(' ');

      if (messages) {
        return messages;
      }
    }

    if (typeof responseData.message === 'string' && responseData.message.trim()) {
      return responseData.message;
    }

    if (typeof responseData.error === 'string' && responseData.error.trim()) {
      return responseData.error;
    }
  }

  return fallbackMessage;
}

function buildBearerAuthHeaders(token) {
  if (!token || (typeof token === 'string' && !token.trim())) {
    return {};
  }

  return { Authorization: `Bearer ${token}` };
}

async function parseApiResponse(response, { allow404 = false, ErrorClass = ApiRequestError } = {}) {
  const text = await response.text();
  let payload = {};

  if (text) {
    try {
      payload = JSON.parse(text);
    } catch {
      payload = { message: text };
    }
  }

  if (!response.ok) {
    if (allow404 && response.status === 404) {
      return { notFound: true, data: null };
    }

    throw new ErrorClass(
      getErrorMessage(payload, `Request failed with status ${response.status}`),
      response.status,
      payload,
    );
  }

  return { notFound: false, data: payload };
}

async function request({
  url,
  method = 'GET',
  payload,
  headers = {},
  credentials = 'include',
  allow404 = false,
  ErrorClass = ApiRequestError,
}) {
  const normalizedMethod = method.toUpperCase();
  const options = {
    method: normalizedMethod,
    credentials,
    headers: { ...headers },
  };

  if (normalizedMethod !== 'GET' && typeof payload !== 'undefined') {
    if (payload instanceof FormData) {
      options.body = payload;
    } else {
      options.headers = {
        'Content-Type': 'application/json',
        ...options.headers,
      };
      options.body = JSON.stringify(payload);
    }
  }

  const response = await fetch(url, options);
  return parseApiResponse(response, { allow404, ErrorClass });
}

const httpService = {
  ApiRequestError,
  buildBearerAuthHeaders,
  getErrorMessage,
  parseApiResponse,
  request,
};

export default httpService;
