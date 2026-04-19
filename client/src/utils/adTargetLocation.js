export const AD_TARGET_LOCATION_STORAGE_KEY = 'parkwhere-ad-target-location';
export const AD_TARGET_LOCATION_EVENT_NAME = 'parkwhere:location-updated';

export function persistAdTargetLocation(nextLocation) {
  if (typeof window === 'undefined' || !window.localStorage) {
    return;
  }

  const lat = Number(nextLocation?.lat);
  const lng = Number(nextLocation?.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    return;
  }

  const payload = {
    lat,
    lng,
    label: nextLocation?.label || null,
    source: nextLocation?.source || 'search',
    updatedAt: Date.now(),
  };

  window.localStorage.setItem(AD_TARGET_LOCATION_STORAGE_KEY, JSON.stringify(payload));
  window.dispatchEvent(new CustomEvent(AD_TARGET_LOCATION_EVENT_NAME, { detail: payload }));
}
