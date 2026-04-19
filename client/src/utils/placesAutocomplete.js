function toFiniteNumber(value) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

export async function searchSingaporeLocations(query, { limit = 5, signal } = {}) {
  const normalizedQuery = String(query || '').trim();
  if (!normalizedQuery) {
    return [];
  }

  const safeLimit = Math.max(1, Math.min(Number(limit) || 5, 10));
  const endpoint = `https://nominatim.openstreetmap.org/search?format=jsonv2&countrycodes=sg&limit=${safeLimit}&q=${encodeURIComponent(normalizedQuery)}`;

  const response = await fetch(endpoint, {
    headers: {
      Accept: 'application/json',
    },
    signal,
  });

  if (!response.ok) {
    throw new Error('Unable to search for that location right now.');
  }

  const payload = await response.json();
  if (!Array.isArray(payload)) {
    return [];
  }

  return payload
    .map((item) => {
      const lat = toFiniteNumber(item?.lat);
      const lng = toFiniteNumber(item?.lon);
      const displayName = String(item?.display_name || 'Unknown location').trim();
      const displayNameParts = displayName
        .split(',')
        .map((part) => part.trim())
        .filter(Boolean);
      const name = String(item?.name || displayNameParts[0] || 'Unknown location').trim();
      const address = displayNameParts.length > 1 ? displayNameParts.slice(1).join(', ') : displayName;

      if (lat === null || lng === null) {
        return null;
      }

      return {
        id: String(item?.place_id || `${lat}-${lng}`),
        label: displayName,
        name,
        address,
        lat,
        lng,
      };
    })
    .filter(Boolean);
}
