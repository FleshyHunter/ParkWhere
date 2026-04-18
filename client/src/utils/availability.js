export function getCarAvailability(item) {
  if (!item) {
    return { lots: null, total: null, status: 'none' };
  }

  const lots = item.availableCarLots ?? item.availableLots ?? null;
  const total = item.totalCarLots ?? item.totalLots ?? null;
  const status = item.lotAvailabilityStatus?.car || item.availabilityStatus || 'none';

  return { lots, total, status };
}

// Single source of truth for availability buckets used by both the Nearby
// cards and the A–Z table. Thresholds: 0-10 red, 11-29 yellow, 30+ green,
// unknown grey.
export function getAvailabilityTier(item) {
  const { lots } = getCarAvailability(item);

  if (typeof lots !== 'number') {
    return { tier: 'unknown', color: 'secondary', label: 'No live data' };
  }

  if (lots === 0) {
    return { tier: 'none', color: 'danger', label: 'No Lots' };
  }

  if (lots <= 10) {
    return { tier: 'few', color: 'danger', label: 'Few Lots' };
  }

  if (lots <= 29) {
    return { tier: 'limited', color: 'warning', label: 'Limited Lots' };
  }

  return { tier: 'many', color: 'success', label: 'Many Lots' };
}

export function carAvailabilityBadgeClass(item) {
  return `text-bg-${getAvailabilityTier(item).color}`;
}

export function formatCarLots(item) {
  const { lots, total, status } = getCarAvailability(item);

  if (status === 'none' && lots == null && total == null) {
    return 'No live data';
  }

  if (lots == null && total == null) {
    return 'No live data';
  }

  if (lots != null && total != null) {
    return `${lots} / ${total} lots`;
  }

  if (lots != null) {
    return `${lots} lots`;
  }

  return `${total} lots (total)`;
}

export function formatCarLotsCompact(item) {
  const { lots } = getCarAvailability(item);
  if (typeof lots === 'number') return String(lots);
  return '—';
}
