export function getErrorMessage(responseData, fallbackMessage) {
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

export async function requestJson({
  baseUrl = '',
  endpoint,
  payload = {},
  method = 'GET',
  allow404 = false,
  credentials,
  headers = {},
}) {
  const normalizedMethod = method.toUpperCase();
  const requestOptions = {
    method: normalizedMethod,
    headers: { ...headers },
  };

  if (credentials) {
    requestOptions.credentials = credentials;
  }

  if (normalizedMethod !== 'GET') {
    requestOptions.headers['Content-Type'] = 'application/json';
    requestOptions.body = JSON.stringify(payload);
  }

  const response = await fetch(`${baseUrl}${endpoint}`, requestOptions);
  const text = await response.text();
  let parsed = {};

  if (text) {
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = { message: text };
    }
  }

  if (!response.ok) {
    if (allow404 && response.status === 404) {
      return { notFound: true, data: null };
    }

    throw new Error(getErrorMessage(parsed, `Request failed with status ${response.status}`));
  }

  return { notFound: false, data: parsed };
}
