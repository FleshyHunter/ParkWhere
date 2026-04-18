const SERVICE_WORKER_URL = '/push-notifications-sw.js';

export async function registerAppServiceWorker() {
  if (!import.meta.env.PROD || typeof window === 'undefined' || !('serviceWorker' in navigator)) {
    return null;
  }

  try {
    return await navigator.serviceWorker.register(SERVICE_WORKER_URL);
  } catch (error) {
    console.error('Failed to register app service worker:', error);
    return null;
  }
}