const DEVICE_ID_STORAGE_KEY = 'carpark-device-id';

function normalizeDeviceId(value) {
  if (typeof value !== 'string') {
    return null;
  }

  const trimmedValue = value.trim();
  if (!trimmedValue || trimmedValue === 'undefined' || trimmedValue === 'null') {
    return null;
  }

  return trimmedValue;
}

function canUseStorage() {
  return typeof window !== 'undefined' && Boolean(window.localStorage);
}

function readStoredDeviceId() {
  if (!canUseStorage()) {
    return null;
  }

  const storedDeviceId = normalizeDeviceId(window.localStorage.getItem(DEVICE_ID_STORAGE_KEY));

  if (!storedDeviceId) {
    window.localStorage.removeItem(DEVICE_ID_STORAGE_KEY);
  }

  return storedDeviceId;
}

function generateDeviceId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }

  return `device-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function writeStoredDeviceId(deviceId) {
  if (!canUseStorage()) {
    return;
  }

  const normalizedDeviceId = normalizeDeviceId(deviceId);
  if (!normalizedDeviceId) {
    window.localStorage.removeItem(DEVICE_ID_STORAGE_KEY);
    return;
  }

  window.localStorage.setItem(DEVICE_ID_STORAGE_KEY, normalizedDeviceId);
}

let deviceId = readStoredDeviceId();

if (!deviceId) {
  deviceId = generateDeviceId();
  writeStoredDeviceId(deviceId);
}

const deviceIdentityStore = {
  getDeviceId() {
    if (!deviceId) {
      deviceId = generateDeviceId();
      writeStoredDeviceId(deviceId);
    }

    return deviceId;
  },
};

export default deviceIdentityStore;