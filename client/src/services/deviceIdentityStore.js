const DEVICE_ID_STORAGE_KEY = 'carpark-device-id';

function canUseStorage() {
  return typeof window !== 'undefined' && Boolean(window.localStorage);
}

function readStoredDeviceId() {
  if (!canUseStorage()) {
    return null;
  }

  const storedDeviceId = window.localStorage.getItem(DEVICE_ID_STORAGE_KEY);
  return typeof storedDeviceId === 'string' && storedDeviceId.trim() ? storedDeviceId.trim() : null;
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

  window.localStorage.setItem(DEVICE_ID_STORAGE_KEY, deviceId);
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