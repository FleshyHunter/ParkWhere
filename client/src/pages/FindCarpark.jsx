import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import userService from '../services/userService';
import carparkMarkerRedUrl from '../assets/carpark-marker-red.svg';
import carparkMarkerBlueUrl from '../assets/carpark-marker-blue.svg';

const AD_TARGET_LOCATION_STORAGE_KEY = 'parkwhere-ad-target-location';
const AD_TARGET_LOCATION_EVENT_NAME = 'parkwhere:location-updated';
const DEFAULT_SINGAPORE_CENTER = { lat: 1.3521, lng: 103.8198 };
const INITIAL_VISIBLE_MAP_POINTS = 30;
const MAP_POINTS_REVEAL_STEP = 10;
const MAX_VISIBLE_MAP_POINTS = 180;
const ARRIVAL_REVIEW_DISTANCE_METERS = 150;
const OSRM_ROUTE_ENDPOINTS = {
  driving: [
    'https://router.project-osrm.org',
    'https://routing.openstreetmap.de/routed-car',
  ],
  foot: [
    'https://router.project-osrm.org',
    'https://routing.openstreetmap.de/routed-foot',
  ],
};
const OSRM_TABLE_ENDPOINTS = [
  'https://router.project-osrm.org',
  'https://routing.openstreetmap.de/routed-car',
];

const carparkMarkerRedIcon = L.icon({
  iconUrl: carparkMarkerRedUrl,
  iconSize: [36, 48],
  iconAnchor: [18, 46],
  popupAnchor: [0, -40],
});

const carparkMarkerBlueIcon = L.icon({
  iconUrl: carparkMarkerBlueUrl,
  iconSize: [36, 48],
  iconAnchor: [18, 46],
  popupAnchor: [0, -40],
});

// Muted grey pin used for inactive carparks. Drawn inline as a div so we
// don't have to ship another SVG asset, and overlaid with a small dashed
// circle so drivers can tell at a glance that the pin isn't available.
const carparkMarkerInactiveIcon = L.divIcon({
  className: '',
  iconSize: [36, 48],
  iconAnchor: [18, 46],
  popupAnchor: [0, -40],
  html: `
    <div style="position:relative;width:36px;height:48px;opacity:0.85;">
      <div style="position:absolute;left:50%;top:4px;width:26px;height:26px;background:#9aa0a6;border:2px solid #ffffff;border-radius:50% 50% 50% 0;transform:translateX(-50%) rotate(-45deg);box-shadow:0 2px 8px rgba(0,0,0,0.24);"></div>
      <div style="position:absolute;left:50%;top:11px;transform:translateX(-50%);width:14px;height:14px;border-radius:999px;background:#ffffff;display:flex;align-items:center;justify-content:center;">
        <i class="bi bi-x-lg" style="font-size:10px;color:#5f6368;line-height:1;font-weight:700;"></i>
      </div>
    </div>
  `,
});

function createEVChargingPinIcon({ pinColor, boltColor = '#1a73e8', centerBackground = '#ffffff' }) {
  return L.divIcon({
    className: '',
    iconSize: [34, 46],
    iconAnchor: [17, 44],
    popupAnchor: [0, -38],
    html: `
      <div style="position:relative;width:34px;height:46px;">
        <div style="position:absolute;left:50%;top:2px;width:24px;height:24px;background:${pinColor};border:2px solid #ffffff;border-radius:50% 50% 50% 0;transform:translateX(-50%) rotate(-45deg);box-shadow:0 2px 8px rgba(0,0,0,0.24);"></div>
        <div style="position:absolute;left:50%;top:8px;transform:translateX(-50%);width:14px;height:14px;border-radius:999px;background:${centerBackground};display:flex;align-items:center;justify-content:center;">
          <i class="bi bi-lightning-charge-fill" style="font-size:9px;color:${boltColor};line-height:1;"></i>
        </div>
      </div>
    `,
  });
}

const evChargingPinBlueIcon = createEVChargingPinIcon({
  pinColor: '#1a9bff',
  boltColor: '#1a73e8',
  centerBackground: '#ffffff',
});
const evChargingPinRedIcon = createEVChargingPinIcon({
  pinColor: '#dc3545',
  boltColor: '#dc3545',
  centerBackground: '#ffffff',
});
const evChargingPinSelectedIcon = createEVChargingPinIcon({
  pinColor: '#1a9bff',
  boltColor: '#ffffff',
  centerBackground: '#1a9bff',
});

function EVLegendPin({ pinColor, boltColor, centerBackground }) {
  return (
    <span
      aria-hidden="true"
      style={{
        position: 'relative',
        display: 'inline-block',
        width: '18px',
        height: '24px',
      }}
    >
      <span
        style={{
          position: 'absolute',
          left: '50%',
          top: '2px',
          width: '14px',
          height: '14px',
          background: pinColor,
          border: '1px solid #ffffff',
          borderRadius: '50% 50% 50% 0',
          transform: 'translateX(-50%) rotate(-45deg)',
          boxShadow: '0 1px 4px rgba(0, 0, 0, 0.22)',
        }}
      ></span>
      <span
        style={{
          position: 'absolute',
          left: '50%',
          top: '6px',
          transform: 'translateX(-50%)',
          width: '8px',
          height: '8px',
          borderRadius: '999px',
          background: centerBackground,
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <i className="bi bi-lightning-charge-fill" style={{ fontSize: '6px', color: boltColor, lineHeight: 1 }}></i>
      </span>
    </span>
  );
}

function toFiniteNumber(value) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function toViewportBounds(bounds) {
  if (!bounds) {
    return null;
  }

  return {
    north: Number(bounds.getNorth()),
    south: Number(bounds.getSouth()),
    east: Number(bounds.getEast()),
    west: Number(bounds.getWest()),
  };
}

function isPointWithinViewport(point, viewport) {
  if (!point || !viewport) {
    return true;
  }

  const lat = Number(point.lat);
  const lng = Number(point.lng);

  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    return false;
  }

  const withinLatitude = lat <= viewport.north && lat >= viewport.south;
  const crossesDateLine = viewport.west > viewport.east;
  const withinLongitude = crossesDateLine
    ? (lng >= viewport.west || lng <= viewport.east)
    : (lng >= viewport.west && lng <= viewport.east);

  return withinLatitude && withinLongitude;
}

function normalizeKey(value) {
  return String(value || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function matchesCarparkQuery(carpark, query) {
  const normalizedQuery = normalizeKey(query);
  if (!normalizedQuery) {
    return true;
  }

  const candidates = [carpark?.title, carpark?.code, carpark?.address, carpark?.area]
    .map((value) => normalizeKey(value))
    .filter(Boolean);

  return candidates.some((candidate) => candidate.includes(normalizedQuery));
}

function matchesEVChargerQuery(item, query) {
  const normalizedQuery = normalizeKey(query);
  if (!normalizedQuery) {
    return true;
  }

  const operators = Array.isArray(item?.operators) ? item.operators : [];
  const candidates = [item?.name, item?.address, ...operators]
    .map((value) => normalizeKey(value))
    .filter(Boolean);

  return candidates.some((candidate) => candidate.includes(normalizedQuery));
}

function toRadians(value) {
  return (value * Math.PI) / 180;
}

function calculateDistanceKm(from, to) {
  const earthRadiusKm = 6371;
  const deltaLat = toRadians(to.lat - from.lat);
  const deltaLng = toRadians(to.lng - from.lng);
  const fromLat = toRadians(from.lat);
  const toLat = toRadians(to.lat);

  const a = Math.sin(deltaLat / 2) ** 2
    + Math.cos(fromLat) * Math.cos(toLat) * Math.sin(deltaLng / 2) ** 2;

  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return earthRadiusKm * c;
}

function formatDistance(distanceKm) {
  if (!Number.isFinite(distanceKm)) {
    return 'N/A';
  }

  if (distanceKm < 1) {
    return `${Math.round(distanceKm * 1000)} m`;
  }

  return `${distanceKm.toFixed(2)} km`;
}

function formatValue(value, fallback = 'N/A') {
  if (value === null || value === undefined || value === '') {
    return fallback;
  }

  return String(value);
}

function parsePriceNumber(value) {
  const raw = String(value || '').trim();
  if (!raw) {
    return null;
  }

  const parsed = Number(raw.replace(/[^0-9.-]/g, ''));
  return Number.isFinite(parsed) ? parsed : null;
}

function formatPriceWithDollar(value) {
  const parsed = parsePriceNumber(value);
  if (parsed === null) {
    return '';
  }

  return `$${parsed.toFixed(2)}`;
}

function normalizeCostFilterValue(value) {
  const parsed = parsePriceNumber(value);
  if (parsed === null) {
    return '';
  }

  return parsed.toFixed(2);
}

function resolveCostRangeKey(value) {
  const parsed = parsePriceNumber(value);
  if (parsed === null) {
    return '';
  }

  if (parsed <= 0.6) {
    return 'low';
  }

  if (parsed <= 0.8) {
    return 'mid';
  }

  return 'high';
}

function getLotStatusMeta(availableLots, totalLots) {
  const available = Number(availableLots);

  if (!Number.isFinite(available) || available < 0) {
    return { label: 'Unknown', className: 'text-secondary' };
  }

  if (available < 10) {
    return { label: 'Low lots', className: 'text-danger' };
  }

  if (available < 30) {
    return { label: 'Moderate lots', className: 'text-warning' };
  }

  return { label: 'Plenty of lots', className: 'text-success' };
}

function getLotStatusIndicator(availableLots) {
  const available = Number(availableLots);

  if (!Number.isFinite(available) || available < 0) {
    return { label: 'Unknown', color: '#6c757d' };
  }

  if (available < 10) {
    return { label: 'Low lots', color: '#dc3545' };
  }

  if (available < 30) {
    return { label: 'Moderate lots', color: '#ffc107' };
  }

  return { label: 'Plenty of lots', color: '#198754' };
}

function formatDistanceFromMeters(distanceMeters) {
  if (!Number.isFinite(distanceMeters)) {
    return 'N/A';
  }

  if (distanceMeters < 1000) {
    return `${Math.round(distanceMeters)} m`;
  }

  return `${(distanceMeters / 1000).toFixed(2)} km`;
}

function formatDuration(durationSeconds) {
  if (!Number.isFinite(durationSeconds)) {
    return 'N/A';
  }

  const totalMinutes = Math.round(durationSeconds / 60);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;

  if (hours === 0) {
    return `${minutes} min`;
  }

  if (minutes === 0) {
    return `${hours} hr`;
  }

  return `${hours} hr ${minutes} min`;
}

function capitalize(value) {
  const text = String(value || '').trim();
  if (!text) {
    return '';
  }

  return `${text.charAt(0).toUpperCase()}${text.slice(1)}`;
}

function buildStepInstruction(step) {
  const maneuverType = step?.maneuver?.type;
  const modifier = step?.maneuver?.modifier;
  const roadName = String(step?.name || '').trim();

  let action = 'Continue';

  if (maneuverType === 'depart') {
    action = 'Start';
  } else if (maneuverType === 'arrive') {
    action = 'Arrive';
  } else if (maneuverType === 'turn') {
    action = modifier ? `Turn ${modifier}` : 'Turn';
  } else if (maneuverType === 'new name' || maneuverType === 'continue') {
    action = 'Continue';
  } else if (maneuverType === 'merge') {
    action = modifier ? `Merge ${modifier}` : 'Merge';
  } else if (maneuverType === 'fork') {
    action = modifier ? `Keep ${modifier}` : 'Keep';
  } else if (maneuverType === 'on ramp') {
    action = modifier ? `Take ramp ${modifier}` : 'Take ramp';
  } else if (maneuverType === 'off ramp') {
    action = modifier ? `Exit ${modifier}` : 'Take exit';
  } else if (maneuverType === 'roundabout' || maneuverType === 'rotary') {
    const exit = step?.maneuver?.exit;
    action = exit ? `At roundabout, take exit ${exit}` : 'Enter roundabout';
  } else if (maneuverType === 'roundabout turn') {
    action = 'Turn at roundabout';
  } else if (maneuverType === 'end of road') {
    action = modifier ? `At end of road, turn ${modifier}` : 'At end of road, turn';
  }

  if (maneuverType === 'arrive') {
    return 'Arrive at destination';
  }

  if (roadName) {
    return `${capitalize(action)} onto ${roadName}`;
  }

  return capitalize(action);
}

function toRouteLatLngs(geometry) {
  return (Array.isArray(geometry) ? geometry : [])
    .map((coordinate) => {
      if (!Array.isArray(coordinate) || coordinate.length < 2) {
        return null;
      }

      const lng = Number(coordinate[0]);
      const lat = Number(coordinate[1]);
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
        return null;
      }

      return [lat, lng];
    })
    .filter(Boolean);
}

function createPointKey(point) {
  if (!point || !Number.isFinite(point.lat) || !Number.isFinite(point.lng)) {
    return 'default';
  }

  return `${point.lat.toFixed(6)},${point.lng.toFixed(6)}`;
}

function pickDistanceMapForTargets(distancesById, targets) {
  return targets.reduce((accumulator, target) => {
    if (Object.prototype.hasOwnProperty.call(distancesById, target.id)) {
      accumulator[target.id] = distancesById[target.id];
    }

    return accumulator;
  }, {});
}

function areDistanceMapsEqual(left, right) {
  const leftKeys = Object.keys(left || {});
  const rightKeys = Object.keys(right || {});

  if (leftKeys.length !== rightKeys.length) {
    return false;
  }

  return leftKeys.every((key) => left[key] === right[key]);
}

function areViewportsEqual(left, right) {
  if (left === right) {
    return true;
  }

  if (!left || !right) {
    return false;
  }

  return left.north === right.north
    && left.south === right.south
    && left.east === right.east
    && left.west === right.west;
}

function getRoutingProfile(routeMode) {
  return routeMode === 'walking' ? 'foot' : 'driving';
}

async function fetchJSONWithFallback(urls, signal, errorMessage, perUrlTimeoutMs = 8000) {
  let lastError = null;

  for (const url of urls) {
    if (signal?.aborted) {
      throw new DOMException('Aborted', 'AbortError');
    }

    const localController = new AbortController();
    const timeoutId = setTimeout(() => localController.abort(), perUrlTimeoutMs);
    const onExternalAbort = () => localController.abort();
    signal?.addEventListener('abort', onExternalAbort, { once: true });

    try {
      const response = await fetch(url, { signal: localController.signal });
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }

      return await response.json();
    } catch (error) {
      if (signal?.aborted) {
        throw error;
      }

      lastError = error;
    } finally {
      clearTimeout(timeoutId);
      signal?.removeEventListener('abort', onExternalAbort);
    }
  }

  if (lastError) {
    throw new Error(errorMessage);
  }

  throw new Error(errorMessage);
}

function buildOSRMRouteURLs({ profile, from, to }) {
  const coordinates = `${from.lng},${from.lat};${to.lng},${to.lat}`;
  const query = 'overview=full&geometries=geojson&steps=true&alternatives=true';
  const endpoints = OSRM_ROUTE_ENDPOINTS[profile] || OSRM_ROUTE_ENDPOINTS.driving;

  return endpoints.map((baseUrl) => `${baseUrl}/route/v1/${profile}/${coordinates}?${query}`);
}

function buildOSRMTableURLs({ coordinates, destinations }) {
  const query = `sources=0&destinations=${destinations}&annotations=distance`;

  return OSRM_TABLE_ENDPOINTS.map((baseUrl) => (
    `${baseUrl}/table/v1/driving/${coordinates}?${query}`
  ));
}

async function fetchRoutingDistanceOnly({ from, to, routeMode, signal }) {
  const coordinates = `${from.lng},${from.lat};${to.lng},${to.lat}`;
  const destinations = '1';
  const tableUrls = buildOSRMTableURLs({ coordinates, destinations });
  const payload = await fetchJSONWithFallback(tableUrls, signal, 'Unable to retrieve directions right now.');
  const distanceMeters = Number(Array.isArray(payload?.distances?.[0]) ? payload.distances[0][0] : null);

  if (!Number.isFinite(distanceMeters)) {
    throw new Error('Unable to retrieve directions right now.');
  }

  const averageSpeedMetersPerSecond = routeMode === 'walking' ? 1.4 : 11.1;
  const estimatedDurationSeconds = Math.max(60, Math.round(distanceMeters / averageSpeedMetersPerSecond));
  const fallbackInstruction = routeMode === 'walking'
    ? 'Walk directly toward the destination.'
    : 'Drive toward the destination using the most suitable roads.';

  return [{
    distanceMeters,
    durationSeconds: estimatedDurationSeconds,
    geometry: [
      [from.lng, from.lat],
      [to.lng, to.lat],
    ],
    steps: [{
      id: 'approximate-route',
      instruction: fallbackInstruction,
      distanceMeters,
      durationSeconds: estimatedDurationSeconds,
    }],
    isApproximate: true,
  }];
}

async function fetchDirections({ from, to, routeMode, signal }) {
  const profile = getRoutingProfile(routeMode);
  const routeUrls = buildOSRMRouteURLs({ profile, from, to });
  try {
    const payload = await fetchJSONWithFallback(routeUrls, signal, 'Unable to retrieve directions right now.');
    const routes = Array.isArray(payload?.routes) ? payload.routes : [];

    if (!routes.length) {
      throw new Error('No route found for this destination and mode.');
    }

    return routes.map((route) => {
      const firstLeg = Array.isArray(route?.legs) ? route.legs[0] : null;
      const rawSteps = Array.isArray(firstLeg?.steps) ? firstLeg.steps : [];

      return {
        distanceMeters: Number(route?.distance) || 0,
        durationSeconds: Number(route?.duration) || 0,
        geometry: Array.isArray(route?.geometry?.coordinates) ? route.geometry.coordinates : [],
        steps: rawSteps.map((step, index) => ({
          id: `${index}-${step?.name || 'step'}`,
          instruction: buildStepInstruction(step),
          distanceMeters: Number(step?.distance) || 0,
          durationSeconds: Number(step?.duration) || 0,
        })),
        isApproximate: false,
      };
    });
  } catch (err) {
    if (signal?.aborted) {
      throw err;
    }

    return fetchRoutingDistanceOnly({ from, to, routeMode, signal });
  }
}

async function fetchDrivingDistanceByPoints({ from, points, signal }) {
  if (!from || !Array.isArray(points) || points.length === 0) {
    return {};
  }

  const chunkSize = 25;
  const distancesById = {};

  for (let startIndex = 0; startIndex < points.length; startIndex += chunkSize) {
    if (signal?.aborted) {
      break;
    }

    const chunk = points.slice(startIndex, startIndex + chunkSize);
    const coordinates = [
      `${from.lng},${from.lat}`,
      ...chunk.map((point) => `${point.lng},${point.lat}`),
    ].join(';');

    const destinations = chunk.map((_, index) => String(index + 1)).join(';');
    const tableUrls = buildOSRMTableURLs({ coordinates, destinations });
    const payload = await fetchJSONWithFallback(tableUrls, signal, 'Unable to retrieve driving distances right now.');
    const distances = Array.isArray(payload?.distances?.[0]) ? payload.distances[0] : [];

    chunk.forEach((point, index) => {
      const distanceMeters = Number(distances[index]);
      distancesById[point.id] = Number.isFinite(distanceMeters) ? distanceMeters : null;
    });
  }

  return distancesById;
}

async function fetchDrivingDistanceByCarpark({ from, carparks, signal }) {
  return fetchDrivingDistanceByPoints({ from, points: carparks, signal });
}

async function fetchDrivingDistanceByEV({ from, chargingPoints, signal }) {
  return fetchDrivingDistanceByPoints({ from, points: chargingPoints, signal });
}

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function createPopupHtml(item, distanceLabel) {
  const resolvedDistanceLabel = distanceLabel || formatDistance(item.distanceKm);
  const isInactive = Boolean(item?.inactive);
  const lotIndicator = getLotStatusIndicator(item.availableCarLots);
  const availableLotsLabel = formatValue(item.availableCarLots);

  const lines = [
    `<div style="min-width:220px">`,
    `<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:4px">`,
    `<div style="font-weight:700">${escapeHtml(item.title || item.code)}</div>`,
  ];

  if (isInactive) {
    const reason = item.inactiveReason || 'Inactive';
    lines.push(
      `<span title="${escapeHtml(reason)}" style="display:inline-flex;align-items:center;gap:4px;font-size:11px;font-weight:600;color:#856404;background:#fff3cd;border:1px solid #ffeeba;border-radius:999px;padding:2px 8px;flex-shrink:0">⚠ ${escapeHtml(reason)}</span>`
    );
  } else {
    lines.push(
      `<span title="${escapeHtml(lotIndicator.label)}" style="display:inline-block;width:10px;height:10px;border-radius:999px;background:${escapeHtml(lotIndicator.color)};flex-shrink:0"></span>`
    );
  }

  lines.push(
    `</div>`,
    `<div style="font-size:12px;color:#6c757d;margin-bottom:6px">${escapeHtml(item.source)} ${escapeHtml(item.code)}</div>`,
    `<div><strong>Distance:</strong> ${escapeHtml(resolvedDistanceLabel)}</div>`,
  );

  if (isInactive) {
    lines.push(
      `<div style="margin-top:4px;font-size:12px;color:#856404">Live availability hidden — carpark currently unavailable.</div>`
    );
  } else {
    lines.push(`<div><strong>Car lots:</strong> ${escapeHtml(availableLotsLabel)}</div>`);
  }

  lines.push(
    `<button type="button" data-directions-carpark-id="${escapeHtml(item.id)}" style="margin-top:8px;border:1px solid #0d6efd;background:#fff;color:#0d6efd;border-radius:8px;padding:6px 10px;font-size:12px;font-weight:600;display:inline-flex;align-items:center;gap:6px;cursor:pointer">`,
    `<i class="bi bi-sign-turn-right"></i>`,
    `<span>Directions</span>`,
    `</button>`,
    '</div>',
  );

  return lines.join('');
}

function isEVAvailableStatus(value) {
  return String(value || '').trim() === '1';
}

function isEVOccupiedStatus(value) {
  return String(value || '').trim() === '0';
}

function getEVPointStatusMeta(value) {
  if (isEVAvailableStatus(value)) {
    return {
      label: 'Available',
      color: '#198754',
      background: '#e8f6ee',
      border: '#b9e7ca',
    };
  }

  if (isEVOccupiedStatus(value)) {
    return {
      label: 'Occupied',
      color: '#dc3545',
      background: '#fdecef',
      border: '#f3c2c8',
    };
  }

  return {
    label: 'Unknown',
    color: '#6c757d',
    background: '#f1f3f5',
    border: '#d8dde2',
  };
}

function getEVPointTypeLabel(point) {
  const plugTypes = Array.isArray(point?.plugTypes) ? point.plugTypes : [];
  if (plugTypes.length === 0) {
    return 'N/A';
  }

  const labels = plugTypes
    .map((plugType) => {
      const type = String(plugType?.plugType || '').trim();
      const chargingSpeed = String(plugType?.chargingSpeed || '').trim();
      const powerRating = String(plugType?.powerRating || '').trim();

      if (type && chargingSpeed && powerRating) {
        return `${type} (${powerRating}, ${chargingSpeed} kW)`;
      }

      if (type && chargingSpeed) {
        return `${type} (${chargingSpeed} kW)`;
      }

      return type || 'N/A';
    })
    .filter(Boolean);

  return labels.length > 0 ? labels.join(', ') : 'N/A';
}

function getEVPointCostLabel(point) {
  const plugTypes = Array.isArray(point?.plugTypes) ? point.plugTypes : [];
  if (plugTypes.length === 0) {
    return 'N/A';
  }

  const labels = plugTypes
    .map((plugType) => {
      const price = formatPriceWithDollar(plugType?.price);
      const priceType = String(plugType?.priceType || '').trim();

      if (price && priceType) {
        return `${price} / ${priceType}`;
      }

      return price || 'N/A';
    })
    .filter(Boolean);

  return labels.length > 0 ? labels.join(', ') : 'N/A';
}

function createEVChargingPopupHtml(item) {
  const addressLabel = item.address || 'N/A';
  const chargingPoints = Array.isArray(item.chargingPoints) ? item.chargingPoints : [];

  const chargingPointDetails = chargingPoints.length > 0
    ? chargingPoints
      .map((point, index) => {
        const operatorLabel = String(point?.operator || '').trim() || 'Unknown operator';
        const typeLabel = getEVPointTypeLabel(point);
        const costLabel = getEVPointCostLabel(point);
        const positionLabel = String(point?.position || '').trim() || 'N/A';
        const statusMeta = getEVPointStatusMeta(point?.status);

        return [
          `<div style="margin-top:8px;padding:8px;border:1px solid #e2e8f0;border-radius:8px;background:#f8fafc;">`,
          `<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:4px">`,
          `<div style="font-weight:700">${escapeHtml(operatorLabel)}</div>`,
          `<span style="display:inline-flex;align-items:center;justify-content:center;padding:2px 8px;border-radius:999px;border:1px solid ${escapeHtml(statusMeta.border)};background:${escapeHtml(statusMeta.background)};color:${escapeHtml(statusMeta.color)};font-size:11px;font-weight:700;">${escapeHtml(statusMeta.label)}</span>`,
          `</div>`,
          `<div><strong>Type:</strong> ${escapeHtml(typeLabel)}</div>`,
          `<div><strong>Cost:</strong> ${escapeHtml(costLabel)}</div>`,
          `<div><strong>Position:</strong> ${escapeHtml(positionLabel)}</div>`,
          `</div>`,
        ].join('');
      })
      .join('')
    : '<div style="margin-top:8px;color:#6c757d;font-size:12px">No charging point details available.</div>';

  const lines = [
    `<div style="min-width:260px">`,
    `<div style="display:flex;align-items:center;gap:8px;margin-bottom:4px">`,
    `<div style="font-weight:700">${escapeHtml(item.name || 'EV Charging Point')}</div>`,
    `<i class="bi bi-lightning-charge-fill" style="color:#1a73e8;"></i>`,
    `</div>`,
    `<div style="font-size:12px;color:#6c757d;margin-bottom:6px">${escapeHtml(addressLabel)}</div>`,
    chargingPointDetails,
  ];

  lines.push('</div>');

  return lines.join('');
}

function persistAdTargetLocation(point) {
  if (!point || !Number.isFinite(point.lat) || !Number.isFinite(point.lng)) {
    return;
  }

  const payload = {
    lat: point.lat,
    lng: point.lng,
    label: point.label || '',
    updatedAt: Date.now(),
  };

  if (typeof window !== 'undefined') {
    window.localStorage.setItem(AD_TARGET_LOCATION_STORAGE_KEY, JSON.stringify(payload));
    window.dispatchEvent(new CustomEvent(AD_TARGET_LOCATION_EVENT_NAME, { detail: payload }));
  }
}

async function searchSingaporeLocations(query) {
  const endpoint = `https://nominatim.openstreetmap.org/search?format=jsonv2&countrycodes=sg&limit=5&q=${encodeURIComponent(query)}`;
  const response = await fetch(endpoint, {
    headers: {
      Accept: 'application/json',
    },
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

function FindCarpark() {
  const location = useLocation();
  const [listingsData, setListingsData] = useState({ lastUpdated: null, items: [] });
  const [evChargingData, setEvChargingData] = useState({ lastUpdated: null, items: [] });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [referencePoint, setReferencePoint] = useState(null);
  const [locationError, setLocationError] = useState('');
  const [isLocating, setIsLocating] = useState(false);

  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState([]);
  const [searchError, setSearchError] = useState('');
  const [isSearching, setIsSearching] = useState(false);
  const [isSearchInputFocused, setIsSearchInputFocused] = useState(false);
  const [isAutocompleteLoading, setIsAutocompleteLoading] = useState(false);
  const [isRoutePlannerVisible, setIsRoutePlannerVisible] = useState(false);
  const [nearbySortMode, setNearbySortMode] = useState('distance');
  const [mapLayerFilter, setMapLayerFilter] = useState('carparks');
  const [evOperatorFilter, setEvOperatorFilter] = useState('all');
  const [evTypeFilter, setEvTypeFilter] = useState('all');
  const [evCostFilter, setEvCostFilter] = useState('all');
  const [endCarparkQuery, setEndCarparkQuery] = useState('');
  const [destinationSearchResults, setDestinationSearchResults] = useState([]);
  const [isDestinationAutocompleteLoading, setIsDestinationAutocompleteLoading] = useState(false);
  const [isEndCarparkInputFocused, setIsEndCarparkInputFocused] = useState(false);

  const [selectedCarparkId, setSelectedCarparkId] = useState('');
  const [routeDestinationType, setRouteDestinationType] = useState('carpark');
  const [selectedEVRouteId, setSelectedEVRouteId] = useState('');
  const [customRouteDestination, setCustomRouteDestination] = useState(null);
  const [selectedMapPoint, setSelectedMapPoint] = useState(null);
  const [hasUserSelectedCarpark, setHasUserSelectedCarpark] = useState(false);
  const routeMode = 'driving';
  const [routeOptions, setRouteOptions] = useState([]);
  const [activeRouteIndex, setActiveRouteIndex] = useState(0);
  const [routeLoading, setRouteLoading] = useState(false);
  const [routeError, setRouteError] = useState('');
  const [drivingDistanceByCarparkId, setDrivingDistanceByCarparkId] = useState({});
  const [drivingDistanceByEVId, setDrivingDistanceByEVId] = useState({});
  const [expandedEVDetailsById, setExpandedEVDetailsById] = useState({});
  const isEVMapFilterActive = mapLayerFilter === 'ev';
  const currentMapViewLabel = isEVMapFilterActive ? 'EV Chargers Map View' : 'Carparks Map View';
  const currentSearchLabel = isEVMapFilterActive ? 'Search EV Chargers' : 'Search Carparks';
  const currentMapLabel = isEVMapFilterActive ? 'EV Chargers Map' : 'Carparks Map';
  const hasSearchQuery = searchQuery.trim().length > 0;
  const hasEndCarparkQuery = endCarparkQuery.trim().length > 0;
  const shouldShowSearchClearIcon = isSearchInputFocused && hasSearchQuery;
  const shouldShowEndClearIcon = isEndCarparkInputFocused && hasEndCarparkQuery;
  const shouldShowSearchControlIcon = isSearchInputFocused || !hasSearchQuery;
  const shouldShowEndControlIcon = isEndCarparkInputFocused || !hasEndCarparkQuery;

  const mapContainerRef = useRef(null);
  const mapRef = useRef(null);
  const markerLayerRef = useRef(null);
  const routeLayerRef = useRef(null);
  const markerByIdRef = useRef(new Map());
  const markerMetaByIdRef = useRef(new Map());
  const drivingDistanceCarparkCacheRef = useRef({ referenceKey: 'default', values: {} });
  const drivingDistanceEVCacheRef = useRef({ referenceKey: 'default', values: {} });
  const searchInputWrapperRef = useRef(null);
  const endCarparkInputWrapperRef = useRef(null);
  const searchInputRef = useRef(null);
  const endCarparkInputRef = useRef(null);
  const arrivalReviewInFlightRef = useRef(false);
  const arrivalReviewTriggeredKeysRef = useRef(new Set());

  // Accept hand-off from the carpark details page: if the URL carries
  // lat/lng (and optionally a label), center the map on that point and
  // pre-fill the search box — skipping Nominatim entirely.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const lat = Number.parseFloat(params.get('lat'));
    const lng = Number.parseFloat(params.get('lng'));
    const label = params.get('label') || params.get('q') || '';

    if (Number.isFinite(lat) && Number.isFinite(lng)) {
      setReferencePoint({
        lat,
        lng,
        label: label || `${lat.toFixed(5)}, ${lng.toFixed(5)}`,
        source: 'detail',
      });
      if (label) setSearchQuery(label);
    } else if (label) {
      setSearchQuery(label);
    }
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const filter = String(params.get('filter') || '').trim().toLowerCase();

    if (filter === 'ev') {
      setMapLayerFilter('ev');
      return;
    }

    if (filter === 'carparks') {
      setMapLayerFilter('carparks');
    }
  }, [location.search]);

  useEffect(() => {
    let isMounted = true;

    const loadData = async () => {
      setLoading(true);
      setError('');

      try {
        const listingsResponse = await userService.getCarparkListings();
        let evResponse = null;

        try {
          evResponse = await userService.getEVChargingPoints();
        } catch {
          evResponse = null;
        }

        if (!isMounted) {
          return;
        }

        setListingsData({
          lastUpdated: listingsResponse?.lastUpdated || null,
          items: Array.isArray(listingsResponse?.items) ? listingsResponse.items : [],
        });

        setEvChargingData({
          lastUpdated: evResponse?.lastStatusSyncAt || evResponse?.lastFullSyncAt || null,
          items: Array.isArray(evResponse?.items) ? evResponse.items : [],
        });
      } catch (err) {
        if (isMounted) {
          setError(err instanceof Error ? err.message : 'Unable to load carpark map data.');
        }
      } finally {
        if (isMounted) {
          setLoading(false);
        }
      }
    };

    loadData();

    return () => {
      isMounted = false;
    };
  }, []);

  useEffect(() => {
    if (!navigator.geolocation) {
      return;
    }

    let isCancelled = false;

    navigator.geolocation.getCurrentPosition(
      (position) => {
        if (isCancelled) {
          return;
        }

        const nextReferencePoint = {
          lat: position.coords.latitude,
          lng: position.coords.longitude,
          label: 'Current location',
          source: 'current',
        };

        persistAdTargetLocation(nextReferencePoint);

        setReferencePoint((current) => {
          if (current) {
            return current;
          }
          return nextReferencePoint;
        });
      },
      () => {
        // Keep Singapore center default if geolocation is unavailable or denied.
      },
      {
        enableHighAccuracy: false,
        timeout: 8000,
        maximumAge: 300000,
      },
    );

    return () => {
      isCancelled = true;
    };
  }, []);

  const mapCarparks = useMemo(() => {
    return listingsData.items
      .map((item) => {
        const lat = toFiniteNumber(item?.latitude);
        const lng = toFiniteNumber(item?.longitude);

        if (lat === null || lng === null) {
          return null;
        }

        return {
          source: String(item?.source || ''),
          code: String(item?.code || ''),
          id: `${String(item?.source || '')}-${String(item?.code || '')}`,
          title: String(item?.title || item?.code || 'Unknown carpark'),
          address: item?.address || null,
          area: item?.area || item?.subtitle || null,
          lat,
          lng,
          availableCarLots: item?.availableCarLots ?? item?.availableLots ?? null,
          totalCarLots: item?.totalCarLots ?? item?.totalLots ?? null,
          availableMotorcycleLots: item?.availableMotorcycleLots ?? null,
          totalMotorcycleLots: item?.totalMotorcycleLots ?? null,
          availableHeavyCarLots: item?.availableHeavyCarLots ?? null,
          totalHeavyCarLots: item?.totalHeavyCarLots ?? null,
          attributes: item?.attributes || {},
          inactive: Boolean(item?.inactive),
          inactiveReason: item?.inactiveReason || null,
        };
      })
      .filter(Boolean);
  }, [listingsData.items]);

  const mapEVChargingPoints = useMemo(() => {
    const items = Array.isArray(evChargingData.items) ? evChargingData.items : [];

    return items
      .map((item, index) => {
        const lat = toFiniteNumber(item?.latitude);
        const lng = toFiniteNumber(item?.longitude);

        if (lat === null || lng === null) {
          return null;
        }

        const chargingPoints = Array.isArray(item?.chargingPoints) ? item.chargingPoints : [];
        const availableChargingPoints = chargingPoints.filter((point) => isEVAvailableStatus(point?.status)).length;
        const occupiedChargingPoints = chargingPoints.filter((point) => isEVOccupiedStatus(point?.status)).length;
        const totalChargingPoints = chargingPoints.length;
        const isOccupied = totalChargingPoints > 0 && occupiedChargingPoints === totalChargingPoints;

        const operatorSet = new Set();
        const connectorTypeSet = new Set();
        const costValueSet = new Set();

        chargingPoints.forEach((point) => {
          const operatorLabel = String(point?.operator || '').trim();
          if (operatorLabel) {
            operatorSet.add(operatorLabel);
          }

          const plugTypes = Array.isArray(point?.plugTypes) ? point.plugTypes : [];
          plugTypes.forEach((plugType) => {
            const connectorType = String(plugType?.plugType || '').trim();
            if (connectorType) {
              connectorTypeSet.add(connectorType);
            }

            const costValue = normalizeCostFilterValue(plugType?.price);
            if (costValue) {
              costValueSet.add(costValue);
            }

            const costRangeKey = resolveCostRangeKey(plugType?.price);
            if (costRangeKey) {
              costValueSet.add(costValue);
            }
          });
        });

        const costRangeKeySet = new Set();
        chargingPoints.forEach((point) => {
          const plugTypes = Array.isArray(point?.plugTypes) ? point.plugTypes : [];
          plugTypes.forEach((plugType) => {
            const costRangeKey = resolveCostRangeKey(plugType?.price);
            if (costRangeKey) {
              costRangeKeySet.add(costRangeKey);
            }
          });
        });

        return {
          id: `ev-${String(item?.locationId || index)}`,
          locationId: String(item?.locationId || index),
          name: String(item?.name || item?.address || 'EV Charging Point'),
          address: String(item?.address || ''),
          status: String(item?.status || ''),
          availableChargingPoints,
          occupiedChargingPoints,
          totalChargingPoints,
          chargingPoints,
          operators: [...operatorSet].sort((left, right) => left.localeCompare(right)),
          connectorTypes: [...connectorTypeSet].sort((left, right) => left.localeCompare(right)),
          costValues: [...costValueSet].sort((left, right) => Number(left) - Number(right)),
          costRangeKeys: [...costRangeKeySet],
          isOccupied,
          lat,
          lng,
        };
      })
      .filter(Boolean);
  }, [evChargingData.items]);

  const evFilterOptions = useMemo(() => {
    const operatorSet = new Set();
    const connectorTypeSet = new Set();

    mapEVChargingPoints.forEach((item) => {
      item.operators.forEach((operatorLabel) => operatorSet.add(operatorLabel));
      item.connectorTypes.forEach((connectorType) => connectorTypeSet.add(connectorType));
    });

    return {
      operators: [...operatorSet].sort((left, right) => left.localeCompare(right)),
      connectorTypes: [...connectorTypeSet].sort((left, right) => left.localeCompare(right)),
    };
  }, [mapEVChargingPoints]);

  const filteredEVChargingPoints = useMemo(() => {
    return mapEVChargingPoints.filter((item) => {
      const matchesOperator = evOperatorFilter === 'all' || item.operators.includes(evOperatorFilter);
      const matchesConnectorType = evTypeFilter === 'all' || item.connectorTypes.includes(evTypeFilter);
      const matchesCost = evCostFilter === 'all' || item.costRangeKeys.includes(evCostFilter);

      return matchesOperator && matchesConnectorType && matchesCost;
    });
  }, [evCostFilter, evOperatorFilter, evTypeFilter, mapEVChargingPoints]);

  const distanceOrigin = referencePoint || DEFAULT_SINGAPORE_CENTER;

  const rankedCarparksForMap = useMemo(() => {
    return mapCarparks
      .map((item) => ({
        ...item,
        distanceKm: calculateDistanceKm(distanceOrigin, item),
      }))
      .sort((left, right) => left.distanceKm - right.distanceKm);
  }, [distanceOrigin, mapCarparks]);

  const rankedEVChargingPointsForMap = useMemo(() => {
    return filteredEVChargingPoints
      .map((item) => ({
        ...item,
        distanceKm: calculateDistanceKm(distanceOrigin, item),
      }))
      .sort((left, right) => left.distanceKm - right.distanceKm);
  }, [distanceOrigin, filteredEVChargingPoints]);

  const [mapViewport, setMapViewport] = useState(null);
  const [visibleMapPointsLimit, setVisibleMapPointsLimit] = useState(INITIAL_VISIBLE_MAP_POINTS);
  const hasProcessedViewportMoveRef = useRef(false);

  const showCarparkMarkers = mapLayerFilter === 'carparks';
  const showEVMarkers = mapLayerFilter === 'ev';

  const nearestCarparks = useMemo(() => {
    if (!referencePoint) {
      return [];
    }

    return mapCarparks
      .map((item) => {
        const distanceKm = calculateDistanceKm(referencePoint, item);
        return {
          ...item,
          distanceKm,
        };
      })
      .sort((left, right) => left.distanceKm - right.distanceKm)
      .slice(0, 15);
  }, [mapCarparks, referencePoint]);

  const nearestEVChargingPoints = useMemo(() => {
    if (!referencePoint) {
      return [];
    }

    return filteredEVChargingPoints
      .map((item) => ({
        ...item,
        distanceKm: calculateDistanceKm(referencePoint, item),
      }))
      .sort((left, right) => left.distanceKm - right.distanceKm)
      .slice(0, 15);
  }, [filteredEVChargingPoints, referencePoint]);

  const carparkPointsInViewport = useMemo(() => {
    const source = rankedCarparksForMap;
    if (!mapViewport) {
      return source;
    }

    return source.filter((item) => isPointWithinViewport(item, mapViewport));
  }, [mapViewport, rankedCarparksForMap]);

  const evPointsInViewport = useMemo(() => {
    const source = rankedEVChargingPointsForMap;
    if (!mapViewport) {
      return source;
    }

    return source.filter((item) => isPointWithinViewport(item, mapViewport));
  }, [mapViewport, rankedEVChargingPointsForMap]);

  const carparksForMap = useMemo(
    () => (showCarparkMarkers ? carparkPointsInViewport.slice(0, visibleMapPointsLimit) : []),
    [carparkPointsInViewport, showCarparkMarkers, visibleMapPointsLimit],
  );

  const evChargingPointsForMap = useMemo(
    () => (showEVMarkers ? evPointsInViewport.slice(0, visibleMapPointsLimit) : []),
    [evPointsInViewport, showEVMarkers, visibleMapPointsLimit],
  );

  const mapMarkerSummary = useMemo(() => {
    const parts = [];

    if (showCarparkMarkers) {
      parts.push(`${carparksForMap.length} / ${carparkPointsInViewport.length} carparks in view`);
    }

    if (showEVMarkers) {
      parts.push(`${evChargingPointsForMap.length} / ${evPointsInViewport.length} EV charging points in view`);
    }

    return parts.length > 0 ? parts.join(' • ') : 'No markers selected';
  }, [
    carparkPointsInViewport.length,
    carparksForMap.length,
    evChargingPointsForMap.length,
    evPointsInViewport.length,
    showCarparkMarkers,
    showEVMarkers,
  ]);

  const referencePointKey = useMemo(() => createPointKey(referencePoint), [referencePoint]);

  const carparksForTable = useMemo(() => {
    const byDistanceMeters = (left, right) => {
      const leftDriving = drivingDistanceByCarparkId[left.id];
      const rightDriving = drivingDistanceByCarparkId[right.id];

      const leftMeters = Number.isFinite(leftDriving) ? leftDriving : left.distanceKm * 1000;
      const rightMeters = Number.isFinite(rightDriving) ? rightDriving : right.distanceKm * 1000;

      return leftMeters - rightMeters;
    };

    if (nearbySortMode === 'lots') {
      return [...carparksForMap].sort((left, right) => {
        const leftLots = Number.isFinite(Number(left.availableCarLots)) ? Number(left.availableCarLots) : -1;
        const rightLots = Number.isFinite(Number(right.availableCarLots)) ? Number(right.availableCarLots) : -1;

        if (rightLots !== leftLots) {
          return rightLots - leftLots;
        }

        return byDistanceMeters(left, right);
      });
    }

    return [...carparksForMap].sort(byDistanceMeters);
  }, [carparksForMap, drivingDistanceByCarparkId, nearbySortMode]);

  const evChargingPointsForTable = useMemo(() => {
    const byDistanceMeters = (left, right) => {
      const leftDriving = drivingDistanceByEVId[left.id];
      const rightDriving = drivingDistanceByEVId[right.id];

      const leftMeters = Number.isFinite(leftDriving) ? leftDriving : left.distanceKm * 1000;
      const rightMeters = Number.isFinite(rightDriving) ? rightDriving : right.distanceKm * 1000;

      return leftMeters - rightMeters;
    };

    return [...evChargingPointsForMap].sort(byDistanceMeters);
  }, [drivingDistanceByEVId, evChargingPointsForMap]);

  const sortedNearestCarparks = useMemo(() => {
    const byDistanceMeters = (left, right) => {
      const leftDriving = drivingDistanceByCarparkId[left.id];
      const rightDriving = drivingDistanceByCarparkId[right.id];

      const leftMeters = Number.isFinite(leftDriving) ? leftDriving : left.distanceKm * 1000;
      const rightMeters = Number.isFinite(rightDriving) ? rightDriving : right.distanceKm * 1000;

      return leftMeters - rightMeters;
    };

    if (nearbySortMode === 'lots') {
      return [...nearestCarparks].sort((left, right) => {
        const leftLots = Number.isFinite(Number(left.availableCarLots)) ? Number(left.availableCarLots) : -1;
        const rightLots = Number.isFinite(Number(right.availableCarLots)) ? Number(right.availableCarLots) : -1;

        if (rightLots !== leftLots) {
          return rightLots - leftLots;
        }

        return byDistanceMeters(left, right);
      });
    }

    return [...nearestCarparks].sort(byDistanceMeters);
  }, [drivingDistanceByCarparkId, nearbySortMode, nearestCarparks]);

  const selectedCarpark = useMemo(() => {
    if (!selectedCarparkId) {
      return sortedNearestCarparks[0] || null;
    }

    const nearbySelectedCarpark = sortedNearestCarparks.find((item) => item.id === selectedCarparkId);
    if (nearbySelectedCarpark) {
      return nearbySelectedCarpark;
    }

    const selectedCarparkFromAll = mapCarparks.find((item) => item.id === selectedCarparkId);
    if (!selectedCarparkFromAll) {
      return sortedNearestCarparks[0] || null;
    }

    return {
      ...selectedCarparkFromAll,
      distanceKm: calculateDistanceKm(distanceOrigin, selectedCarparkFromAll),
    };
  }, [distanceOrigin, mapCarparks, selectedCarparkId, sortedNearestCarparks]);

  const selectedCarparkPoint = useMemo(() => {
    if (selectedMapPoint?.type !== 'carpark') {
      return null;
    }

    return mapCarparks.find((item) => item.id === selectedMapPoint.id) || null;
  }, [mapCarparks, selectedMapPoint]);

  const selectedEVPoint = useMemo(() => {
    if (selectedMapPoint?.type !== 'ev') {
      return null;
    }

    return mapEVChargingPoints.find((item) => item.id === selectedMapPoint.id) || null;
  }, [mapEVChargingPoints, selectedMapPoint]);

  const selectedEVRoutePoint = useMemo(() => {
    if (!selectedEVRouteId) {
      return null;
    }

    return mapEVChargingPoints.find((item) => item.id === selectedEVRouteId) || null;
  }, [mapEVChargingPoints, selectedEVRouteId]);

  const routeDestination = useMemo(() => {
    if (routeDestinationType === 'ev') {
      return selectedEVRoutePoint || null;
    }

    if (routeDestinationType === 'custom') {
      return customRouteDestination || null;
    }

    return selectedCarpark;
  }, [customRouteDestination, routeDestinationType, selectedEVRoutePoint, selectedCarpark]);

  const routeDestinationLabel = useMemo(() => {
    if (routeDestinationType === 'ev') {
      return selectedEVRoutePoint?.name || selectedEVRoutePoint?.address || '';
    }

    if (routeDestinationType === 'custom') {
      return customRouteDestination?.label || customRouteDestination?.name || customRouteDestination?.address || '';
    }

    if (!selectedCarpark) {
      return '';
    }

    return selectedCarpark.title || selectedCarpark.code || 'Selected carpark';
  }, [customRouteDestination, routeDestinationType, selectedCarpark, selectedEVRoutePoint]);

  const selectedMapPointDistanceKm = useMemo(() => {
    const selectedPoint = selectedCarparkPoint || selectedEVPoint;
    if (!selectedPoint) {
      return null;
    }

    return calculateDistanceKm(distanceOrigin, selectedPoint);
  }, [distanceOrigin, selectedCarparkPoint, selectedEVPoint]);

  const endCarparkSuggestions = useMemo(() => {
    const sourceItems = sortedNearestCarparks.length > 0
      ? sortedNearestCarparks
      : mapCarparks;

    const filtered = sourceItems.filter((item) => matchesCarparkQuery(item, endCarparkQuery));
    return filtered.slice(0, 10);
  }, [endCarparkQuery, mapCarparks, sortedNearestCarparks]);

  const endEVChargerSuggestions = useMemo(() => {
    const sourceItems = evChargingPointsForTable.length > 0
      ? evChargingPointsForTable
      : rankedEVChargingPointsForMap;

    const filtered = sourceItems.filter((item) => matchesEVChargerQuery(item, endCarparkQuery));
    return filtered.slice(0, 10);
  }, [endCarparkQuery, evChargingPointsForTable, rankedEVChargingPointsForMap]);

  const carparkAutocompleteSuggestions = useMemo(() => {
    const sourceItems = sortedNearestCarparks.length > 0
      ? sortedNearestCarparks
      : rankedCarparksForMap;

    const filtered = sourceItems.filter((item) => matchesCarparkQuery(item, searchQuery));
    return filtered.slice(0, 10);
  }, [rankedCarparksForMap, searchQuery, sortedNearestCarparks]);

  const evAutocompleteSuggestions = useMemo(() => {
    const sourceItems = nearestEVChargingPoints.length > 0
      ? nearestEVChargingPoints
      : rankedEVChargingPointsForMap;

    const filtered = sourceItems.filter((item) => matchesEVChargerQuery(item, searchQuery));
    return filtered.slice(0, 10);
  }, [nearestEVChargingPoints, rankedEVChargingPointsForMap, searchQuery]);

  const activeRoute = useMemo(() => {
    if (!routeOptions.length) {
      return null;
    }

    return routeOptions[activeRouteIndex] || routeOptions[0] || null;
  }, [activeRouteIndex, routeOptions]);

  useEffect(() => {
    if (selectedMapPoint?.type !== 'ev') {
      return;
    }

    if (!filteredEVChargingPoints.some((item) => item.id === selectedMapPoint.id)) {
      setSelectedMapPoint(null);
    }
  }, [filteredEVChargingPoints, selectedMapPoint]);

  useEffect(() => {
    setVisibleMapPointsLimit(INITIAL_VISIBLE_MAP_POINTS);
    hasProcessedViewportMoveRef.current = false;
  }, [mapLayerFilter, referencePoint]);

  useEffect(() => {
    setSelectedMapPoint(null);
  }, [mapLayerFilter]);

  const handleLocateMe = () => {
    if (!navigator.geolocation) {
      setLocationError('Geolocation is not supported by your browser.');
      return;
    }

    setIsLocating(true);
    setLocationError('');

    navigator.geolocation.getCurrentPosition(
      (position) => {
        const nextReferencePoint = {
          lat: position.coords.latitude,
          lng: position.coords.longitude,
          label: 'Current location',
          source: 'current',
        };

        setHasUserSelectedCarpark(false);
        setSelectedCarparkId('');
        setReferencePoint(nextReferencePoint);
        persistAdTargetLocation(nextReferencePoint);
        setIsLocating(false);
      },
      (geoError) => {
        setLocationError(geoError.message || 'Unable to access your current location.');
        setIsLocating(false);
      },
      {
        enableHighAccuracy: true,
        timeout: 10000,
        maximumAge: 60000,
      },
    );
  };

  const handleClearSearchQuery = () => {
    setSearchQuery('');
    setSearchResults([]);
    setSearchError('');
  };

  const focusDestinationInput = () => {
    window.setTimeout(() => {
      if (endCarparkInputRef.current) {
        endCarparkInputRef.current.focus();
      }
      setIsEndCarparkInputFocused(true);
      setIsSearchInputFocused(false);
    }, 0);
  };

  const handleUseCurrentLocationSuggestion = () => {
    setSearchQuery('Your location');
    setSearchResults([]);
    setSearchError('');
    handleLocateMe();

    if (isRoutePlannerVisible) {
      focusDestinationInput();
    } else {
      setIsSearchInputFocused(false);
    }
  };

  const handlePickNearbyCarparkSuggestion = (carpark) => {
    if (!carpark) {
      return;
    }

    setSearchQuery(carpark.title || carpark.code || 'Selected carpark');
    setSearchResults([]);
    setSearchError('');
    setSelectedMapPoint({ type: 'carpark', id: carpark.id });
    setHasUserSelectedCarpark(true);
    setSelectedCarparkId(carpark.id);
    setRouteDestinationType('carpark');
    setSelectedEVRouteId('');
    setCustomRouteDestination(null);
    setIsSearchInputFocused(false);

    if (mapRef.current) {
      const nextZoom = Math.max(mapRef.current.getZoom(), 15);
      mapRef.current.setView([carpark.lat, carpark.lng], nextZoom, { animate: true });
    }
  };

  const handlePickNearbyEVSuggestion = (evPoint) => {
    if (!evPoint) {
      return;
    }

    setSearchQuery(evPoint.name || evPoint.address || 'Selected EV charger');
    setSearchResults([]);
    setSearchError('');
    setSelectedMapPoint({ type: 'ev', id: evPoint.id });
    setIsSearchInputFocused(false);

    if (mapRef.current) {
      const nextZoom = Math.max(mapRef.current.getZoom(), 15);
      mapRef.current.setView([evPoint.lat, evPoint.lng], nextZoom, { animate: true });
    }
  };

  const handleOpenDirectionsToEV = (evPoint) => {
    if (!evPoint) {
      return;
    }

    if (!referencePoint) {
      handleLocateMe();
    }

    setIsRoutePlannerVisible(true);
    setRouteDestinationType('ev');
    setSelectedEVRouteId(evPoint.id);
    setCustomRouteDestination(null);
    setSelectedMapPoint({ type: 'ev', id: evPoint.id });
    setEndCarparkQuery(evPoint.name || evPoint.address || 'Selected EV charging point');
    setIsEndCarparkInputFocused(false);

    if (mapRef.current) {
      const nextZoom = Math.max(mapRef.current.getZoom(), 15);
      mapRef.current.setView([evPoint.lat, evPoint.lng], nextZoom, { animate: true });
    }
  };

  const handleClearEndCarparkQuery = () => {
    setEndCarparkQuery('');
    setSelectedCarparkId('');
    setSelectedEVRouteId('');
    setCustomRouteDestination(null);
    setRouteDestinationType(isEVMapFilterActive ? 'ev' : 'carpark');
    setHasUserSelectedCarpark(false);
    setDestinationSearchResults([]);
  };

  const handleSearch = async (event) => {
    event.preventDefault();

    const normalizedQuery = searchQuery.trim();
    if (!normalizedQuery) {
      return;
    }

    if (!isRoutePlannerVisible) {
      if (isEVMapFilterActive) {
        const firstMatch = evAutocompleteSuggestions[0] || null;
        if (!firstMatch) {
          setSearchError('No matching EV charger found nearby.');
          return;
        }

        handlePickNearbyEVSuggestion(firstMatch);
        return;
      }

      const firstMatch = carparkAutocompleteSuggestions[0] || null;
      if (!firstMatch) {
        setSearchError('No matching carpark found nearby.');
        return;
      }

      handlePickNearbyCarparkSuggestion(firstMatch);
      return;
    }

    setIsSearching(true);
    setSearchError('');

    try {
      const results = await searchSingaporeLocations(normalizedQuery);
      setSearchResults(results);

      if (results.length === 0) {
        setSearchError('No matching location found in Singapore.');
        return;
      }

      const first = results[0];
      const nextReferencePoint = {
        lat: first.lat,
        lng: first.lng,
        label: first.label,
        source: 'search',
      };

      setHasUserSelectedCarpark(false);
      setSelectedCarparkId('');
      setReferencePoint(nextReferencePoint);
      persistAdTargetLocation(nextReferencePoint);

      if (isRoutePlannerVisible) {
        focusDestinationInput();
      }
    } catch (err) {
      setSearchError(err instanceof Error ? err.message : 'Unable to search location.');
    } finally {
      setIsSearching(false);
    }
  };

  const handlePickSearchResult = (result) => {
    const nextReferencePoint = {
      lat: result.lat,
      lng: result.lng,
      label: result.label,
      source: 'search',
    };

    setHasUserSelectedCarpark(false);
    setSelectedCarparkId('');
    setSearchError('');
    setSearchQuery(result.label);
    setSearchResults([]);
    setReferencePoint(nextReferencePoint);
    persistAdTargetLocation(nextReferencePoint);

    if (isRoutePlannerVisible) {
      focusDestinationInput();
      return;
    }

    setIsSearchInputFocused(false);
  };

  const handlePickEndCarpark = (carpark) => {
    if (!carpark) {
      return;
    }

    setHasUserSelectedCarpark(true);
    setSelectedCarparkId(carpark.id);
    setRouteDestinationType('carpark');
    setSelectedEVRouteId('');
    setCustomRouteDestination(null);
    setEndCarparkQuery(carpark.title || carpark.code || 'Selected carpark');
    setIsEndCarparkInputFocused(false);
    persistAdTargetLocation({
      lat: carpark.lat,
      lng: carpark.lng,
      label: carpark.title || carpark.code || 'Selected carpark',
      source: 'carpark',
    });
  };

  const handlePickEndEVCharger = (evPoint) => {
    if (!evPoint) {
      return;
    }

    setRouteDestinationType('ev');
    setSelectedEVRouteId(evPoint.id);
    setCustomRouteDestination(null);
    setEndCarparkQuery(evPoint.name || evPoint.address || 'Selected EV charging point');
    setIsEndCarparkInputFocused(false);
    setSelectedMapPoint({ type: 'ev', id: evPoint.id });
    persistAdTargetLocation({
      lat: evPoint.lat,
      lng: evPoint.lng,
      label: evPoint.name || evPoint.address || 'Selected EV charging point',
      source: 'ev',
    });

    if (mapRef.current) {
      const nextZoom = Math.max(mapRef.current.getZoom(), 15);
      mapRef.current.setView([evPoint.lat, evPoint.lng], nextZoom, { animate: true });
    }
  };

  const handlePickEndSearchResult = (result) => {
    if (!result) {
      return;
    }

    const nextDestination = {
      id: `custom-${result.id}`,
      name: result.name,
      address: result.address,
      label: result.label,
      lat: result.lat,
      lng: result.lng,
    };

    setRouteDestinationType('custom');
    setSelectedCarparkId('');
    setSelectedEVRouteId('');
    setCustomRouteDestination(nextDestination);
    setEndCarparkQuery(result.label);
    setDestinationSearchResults([]);
    setIsEndCarparkInputFocused(false);
    setSelectedMapPoint(null);

    persistAdTargetLocation({
      lat: result.lat,
      lng: result.lng,
      label: result.label,
      source: 'search',
    });

    if (mapRef.current) {
      const nextZoom = Math.max(mapRef.current.getZoom(), 15);
      mapRef.current.setView([result.lat, result.lng], nextZoom, { animate: true });
    }
  };

  const handleToggleRoutePlanner = () => {
    setIsRoutePlannerVisible((current) => !current);
    setIsSearchInputFocused(false);
    setIsEndCarparkInputFocused(false);
  };

  const handleSwapRouteEndpoints = () => {
    if (!referencePoint || !selectedCarpark) {
      return;
    }

    setRouteDestinationType('carpark');
    setSelectedEVRouteId('');
    setCustomRouteDestination(null);

    const previousStartPoint = referencePoint;
    const nextStartPoint = {
      lat: selectedCarpark.lat,
      lng: selectedCarpark.lng,
      label: selectedCarpark.title || selectedCarpark.code || 'Selected carpark',
      source: 'carpark',
    };

    const isSameCoordinate = (leftLat, leftLng, rightLat, rightLng) => {
      return Math.abs(leftLat - rightLat) < 0.000001 && Math.abs(leftLng - rightLng) < 0.000001;
    };

    const exactMatchCarpark = mapCarparks.find((item) => (
      isSameCoordinate(item.lat, item.lng, previousStartPoint.lat, previousStartPoint.lng)
    ));

    const nearestCarparkToPreviousStart = exactMatchCarpark || mapCarparks.reduce((nearest, candidate) => {
      const candidateDistanceKm = calculateDistanceKm(previousStartPoint, candidate);

      if (!nearest || candidateDistanceKm < nearest.distanceKm) {
        return {
          item: candidate,
          distanceKm: candidateDistanceKm,
        };
      }

      return nearest;
    }, null)?.item || null;

    setReferencePoint(nextStartPoint);
    setSearchQuery(nextStartPoint.label);
    setSearchResults([]);
    setSearchError('');
    persistAdTargetLocation(nextStartPoint);

    if (nearestCarparkToPreviousStart) {
      setHasUserSelectedCarpark(true);
      setSelectedCarparkId(nearestCarparkToPreviousStart.id);
      setEndCarparkQuery(nearestCarparkToPreviousStart.title || nearestCarparkToPreviousStart.code || 'Selected carpark');
    } else {
      setHasUserSelectedCarpark(false);
      setSelectedCarparkId('');
      setEndCarparkQuery('');
    }

    setIsSearchInputFocused(false);
    setIsEndCarparkInputFocused(false);
  };

  useEffect(() => {
    if (!isSearchInputFocused) {
      setIsAutocompleteLoading(false);
      return undefined;
    }

    const normalizedQuery = searchQuery.trim();
    if (normalizedQuery.length < 2) {
      setSearchResults([]);
      setIsAutocompleteLoading(false);
      return undefined;
    }

    let isCancelled = false;
    const timeoutId = setTimeout(async () => {
      setIsAutocompleteLoading(true);

      try {
        const results = await searchSingaporeLocations(normalizedQuery);
        if (!isCancelled) {
          setSearchResults(results);
        }
      } catch {
        if (!isCancelled) {
          setSearchResults([]);
        }
      } finally {
        if (!isCancelled) {
          setIsAutocompleteLoading(false);
        }
      }
    }, 300);

    return () => {
      isCancelled = true;
      clearTimeout(timeoutId);
    };
  }, [isSearchInputFocused, searchQuery]);

  useEffect(() => {
    if (!isRoutePlannerVisible || !isEndCarparkInputFocused) {
      setIsDestinationAutocompleteLoading(false);
      return undefined;
    }

    const normalizedQuery = endCarparkQuery.trim();
    if (normalizedQuery.length < 2) {
      setDestinationSearchResults([]);
      setIsDestinationAutocompleteLoading(false);
      return undefined;
    }

    let isCancelled = false;
    const timeoutId = setTimeout(async () => {
      setIsDestinationAutocompleteLoading(true);

      try {
        const results = await searchSingaporeLocations(normalizedQuery);
        if (!isCancelled) {
          setDestinationSearchResults(results);
        }
      } catch {
        if (!isCancelled) {
          setDestinationSearchResults([]);
        }
      } finally {
        if (!isCancelled) {
          setIsDestinationAutocompleteLoading(false);
        }
      }
    }, 300);

    return () => {
      isCancelled = true;
      clearTimeout(timeoutId);
    };
  }, [endCarparkQuery, isEndCarparkInputFocused, isRoutePlannerVisible]);

  useEffect(() => {
    const handleClickOutside = (event) => {
      if (searchInputWrapperRef.current && !searchInputWrapperRef.current.contains(event.target)) {
        setIsSearchInputFocused(false);
      }

      if (endCarparkInputWrapperRef.current && !endCarparkInputWrapperRef.current.contains(event.target)) {
        setIsEndCarparkInputFocused(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, []);

  useEffect(() => {
    if (!selectedCarpark || isEndCarparkInputFocused || routeDestinationType === 'ev' || routeDestinationType === 'custom') {
      return;
    }

    setEndCarparkQuery(selectedCarpark.title || selectedCarpark.code || '');
  }, [isEndCarparkInputFocused, routeDestinationType, selectedCarpark]);

  useEffect(() => {
    if (!referencePoint) {
      setDrivingDistanceByCarparkId((current) => (Object.keys(current).length === 0 ? current : {}));
      return undefined;
    }
    setDrivingDistanceByCarparkId((current) => (Object.keys(current).length === 0 ? current : {}));
    return undefined;
  }, [referencePoint, referencePointKey]);

  useEffect(() => {
    if (!referencePoint) {
      setDrivingDistanceByEVId((current) => (Object.keys(current).length === 0 ? current : {}));
      return undefined;
    }
    setDrivingDistanceByEVId((current) => (Object.keys(current).length === 0 ? current : {}));
    return undefined;
  }, [referencePoint, referencePointKey]);

  useEffect(() => {
    if (!mapContainerRef.current || mapRef.current) {
      return undefined;
    }

    const map = L.map(mapContainerRef.current, {
      zoomControl: true,
    }).setView([DEFAULT_SINGAPORE_CENTER.lat, DEFAULT_SINGAPORE_CENTER.lng], 11);

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
    }).addTo(map);

    markerLayerRef.current = L.layerGroup().addTo(map);
    routeLayerRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;

    const handleViewportChanged = () => {
      const nextViewport = toViewportBounds(map.getBounds());
      setMapViewport((current) => (areViewportsEqual(current, nextViewport) ? current : nextViewport));

      if (hasProcessedViewportMoveRef.current) {
        setVisibleMapPointsLimit((current) => Math.min(current + MAP_POINTS_REVEAL_STEP, MAX_VISIBLE_MAP_POINTS));
      } else {
        hasProcessedViewportMoveRef.current = true;
      }
    };

    map.on('moveend', handleViewportChanged);
    map.on('zoomend', handleViewportChanged);
    handleViewportChanged();

    return () => {
      map.off('moveend', handleViewportChanged);
      map.off('zoomend', handleViewportChanged);
      map.remove();
      mapRef.current = null;
      markerLayerRef.current = null;
      routeLayerRef.current = null;
      markerByIdRef.current.clear();
      markerMetaByIdRef.current.clear();
    };
  }, []);

  useEffect(() => {
    if (!mapRef.current) {
      return;
    }

    const target = referencePoint || DEFAULT_SINGAPORE_CENTER;
    const targetZoom = referencePoint ? 13 : 11;

    mapRef.current.setView([target.lat, target.lng], targetZoom, {
      animate: Boolean(referencePoint),
    });
    const nextViewport = toViewportBounds(mapRef.current.getBounds());
    setMapViewport((current) => (areViewportsEqual(current, nextViewport) ? current : nextViewport));
  }, [referencePoint]);

  useEffect(() => {
    if (!mapRef.current || !markerLayerRef.current) {
      return;
    }

    const markerLayer = markerLayerRef.current;
    markerLayer.clearLayers();
    markerByIdRef.current.clear();
    markerMetaByIdRef.current.clear();

    if (referencePoint) {
      const referenceMarker = L.circleMarker([referencePoint.lat, referencePoint.lng], {
        radius: 8,
        color: '#ffffff',
        weight: 3,
        fillColor: '#1a73e8',
        fillOpacity: 1,
      })
        .bindPopup(referencePoint.label || 'Reference location')
        .addTo(markerLayer);

      markerByIdRef.current.set('reference', referenceMarker);
      markerMetaByIdRef.current.set('reference', { type: 'reference' });
    }

    if (showCarparkMarkers) {
      carparksForMap.forEach((item) => {
        const isInactive = Boolean(item?.inactive);
        const isSelected = selectedMapPoint?.type === 'carpark' && selectedMapPoint.id === item.id;
        const markerIcon = isInactive
          ? carparkMarkerInactiveIcon
          : (isSelected ? carparkMarkerRedIcon : carparkMarkerBlueIcon);

        const marker = L.marker([item.lat, item.lng], {
          icon: markerIcon,
        })
          .on('click', () => {
            setSelectedMapPoint({ type: 'carpark', id: item.id });
            setHasUserSelectedCarpark(true);
            setSelectedCarparkId(item.id);
            setRouteDestinationType('carpark');
            setSelectedEVRouteId('');
            setCustomRouteDestination(null);
            mapRef.current?.panTo([item.lat, item.lng], { animate: true });
          })
          .addTo(markerLayer);

        markerByIdRef.current.set(item.id, marker);
        markerMetaByIdRef.current.set(item.id, {
          type: 'carpark',
          isOccupied: false,
          isInactive,
        });
      });
    }

    if (showEVMarkers) {
      evChargingPointsForMap.forEach((item) => {
        const marker = L.marker([item.lat, item.lng], {
          icon: selectedMapPoint?.type === 'ev' && selectedMapPoint.id === item.id
            ? evChargingPinSelectedIcon
            : (item.isOccupied ? evChargingPinRedIcon : evChargingPinBlueIcon),
        })
          .on('click', () => {
            setSelectedMapPoint({ type: 'ev', id: item.id });
            if (!referencePoint) {
              handleLocateMe();
            }
            setIsRoutePlannerVisible(true);
            setRouteDestinationType('ev');
            setSelectedEVRouteId(item.id);
            setCustomRouteDestination(null);
            setEndCarparkQuery(item.name || item.address || 'Selected EV charging point');
            setIsEndCarparkInputFocused(false);
            mapRef.current?.panTo([item.lat, item.lng], { animate: true });
          })
          .addTo(markerLayer);

        markerByIdRef.current.set(item.id, marker);
        markerMetaByIdRef.current.set(item.id, {
          type: 'ev',
          isOccupied: item.isOccupied,
        });
      });
    }
  }, [
    carparksForMap,
    evChargingPointsForMap,
    referencePoint,
    showCarparkMarkers,
    showEVMarkers,
  ]);

  useEffect(() => {
    markerMetaByIdRef.current.forEach((meta, markerId) => {
      if (meta.type === 'reference') {
        return;
      }

      const marker = markerByIdRef.current.get(markerId);
      if (!marker) {
        return;
      }

      if (meta.type === 'carpark') {
        const isSelected = selectedMapPoint?.type === 'carpark' && selectedMapPoint.id === markerId;
        const nextIcon = meta.isInactive
          ? carparkMarkerInactiveIcon
          : (isSelected ? carparkMarkerRedIcon : carparkMarkerBlueIcon);
        marker.setIcon(nextIcon);
        return;
      }

      const nextIcon = selectedMapPoint?.type === 'ev' && selectedMapPoint.id === markerId
        ? evChargingPinSelectedIcon
        : (meta.isOccupied ? evChargingPinRedIcon : evChargingPinBlueIcon);
      marker.setIcon(nextIcon);
    });
  }, [selectedMapPoint]);

  useEffect(() => {
    if (!isRoutePlannerVisible || !referencePoint || !routeDestination) {
      setRouteOptions([]);
      setActiveRouteIndex(0);
      setRouteError('');
      setRouteLoading(false);
      return undefined;
    }

    const controller = new AbortController();

    const loadRoute = async () => {
      setRouteLoading(true);
      setRouteError('');

      try {
        const options = await fetchDirections({
          from: referencePoint,
          to: routeDestination,
          routeMode,
          signal: controller.signal,
        });

        setRouteOptions(options);
        setActiveRouteIndex(0);
      } catch (err) {
        if (controller.signal.aborted) {
          return;
        }

        setRouteOptions([]);
        setActiveRouteIndex(0);
        setRouteError(err instanceof Error ? err.message : 'Unable to load directions.');
      } finally {
        if (!controller.signal.aborted) {
          setRouteLoading(false);
        }
      }
    };

    loadRoute();

    return () => {
      controller.abort();
    };
  }, [isRoutePlannerVisible, referencePoint, routeDestination, routeMode]);

  useEffect(() => {
    if (
      !isRoutePlannerVisible
      || routeDestinationType !== 'carpark'
      || !selectedCarpark
      || !navigator.geolocation
    ) {
      return undefined;
    }

    const targetKey = selectedCarpark.id;
    let isDisposed = false;

    const watchId = navigator.geolocation.watchPosition(
      (position) => {
        if (isDisposed) {
          return;
        }

        if (arrivalReviewInFlightRef.current || arrivalReviewTriggeredKeysRef.current.has(targetKey)) {
          return;
        }

        const currentPoint = {
          lat: position.coords.latitude,
          lng: position.coords.longitude,
        };

        const distanceMeters = calculateDistanceKm(currentPoint, selectedCarpark) * 1000;
        if (!Number.isFinite(distanceMeters) || distanceMeters > ARRIVAL_REVIEW_DISTANCE_METERS) {
          return;
        }

        arrivalReviewInFlightRef.current = true;

        userService.sendArrivalReviewPrompt({
          source: selectedCarpark.source,
          code: selectedCarpark.code,
          title: selectedCarpark.title,
        })
          .catch(() => {
            // Arrival-triggered review notification is best-effort.
          })
          .finally(() => {
            arrivalReviewTriggeredKeysRef.current.add(targetKey);
            arrivalReviewInFlightRef.current = false;
          });
      },
      () => {
        // Ignore geolocation watch errors here. The route UI already handles location feedback.
      },
      {
        enableHighAccuracy: true,
        timeout: 10000,
        maximumAge: 15000,
      },
    );

    return () => {
      isDisposed = true;
      navigator.geolocation.clearWatch(watchId);
    };
  }, [isRoutePlannerVisible, routeDestinationType, selectedCarpark]);

  useEffect(() => {
    if (
      !isRoutePlannerVisible
      || routeDestinationType !== 'ev'
      || !selectedEVRoutePoint
      || !navigator.geolocation
    ) {
      return undefined;
    }

    const targetKey = selectedEVRoutePoint.id;
    let isDisposed = false;

    const watchId = navigator.geolocation.watchPosition(
      (position) => {
        if (isDisposed) {
          return;
        }

        if (arrivalReviewInFlightRef.current || arrivalReviewTriggeredKeysRef.current.has(targetKey)) {
          return;
        }

        const currentPoint = {
          lat: position.coords.latitude,
          lng: position.coords.longitude,
        };

        const distanceMeters = calculateDistanceKm(currentPoint, selectedEVRoutePoint) * 1000;
        if (!Number.isFinite(distanceMeters) || distanceMeters > ARRIVAL_REVIEW_DISTANCE_METERS) {
          return;
        }

        arrivalReviewInFlightRef.current = true;

        userService.sendArrivalEVPrompt({
          locationId: selectedEVRoutePoint.locationId,
          name: selectedEVRoutePoint.name,
        })
          .catch(() => {
            // Arrival-triggered EV notification is best-effort.
          })
          .finally(() => {
            arrivalReviewTriggeredKeysRef.current.add(targetKey);
            arrivalReviewInFlightRef.current = false;
          });
      },
      () => {
        // Ignore geolocation watch errors here. The route UI already handles location feedback.
      },
      {
        enableHighAccuracy: true,
        timeout: 10000,
        maximumAge: 15000,
      },
    );

    return () => {
      isDisposed = true;
      navigator.geolocation.clearWatch(watchId);
    };
  }, [isRoutePlannerVisible, routeDestinationType, selectedEVRoutePoint]);

  useEffect(() => {
    if (!mapRef.current || !routeLayerRef.current) {
      return;
    }

    const routeLayer = routeLayerRef.current;
    routeLayer.clearLayers();

    if (!routeOptions.length) {
      return;
    }

    const bounds = [];

    routeOptions.forEach((routeOption, index) => {
      const latLngs = toRouteLatLngs(routeOption.geometry);
      latLngs.forEach((latLng) => bounds.push(latLng));

      if (!latLngs.length) {
        return;
      }

      const isActive = index === activeRouteIndex;
      L.polyline(latLngs, {
        color: isActive ? '#4a43b5' : '#6c757d',
        weight: isActive ? 6 : 4,
        opacity: isActive ? 0.9 : 0.45,
        dashArray: isActive ? null : '6 8',
      })
        .on('click', () => {
          setActiveRouteIndex(index);
        })
        .addTo(routeLayer);
    });

    if (bounds.length > 0) {
      mapRef.current.fitBounds(bounds, {
        padding: [24, 24],
        maxZoom: 15,
      });
    }
  }, [activeRouteIndex, routeOptions]);

  useEffect(() => {
    if (!mapRef.current) {
      return undefined;
    }

    const activeRouteLatLngs = toRouteLatLngs(activeRoute?.geometry);
    const animationFrameId = window.requestAnimationFrame(() => {
      if (!mapRef.current) {
        return;
      }

      mapRef.current.invalidateSize();

      if (activeRouteLatLngs.length) {
        mapRef.current.fitBounds(activeRouteLatLngs, {
          padding: [24, 24],
          maxZoom: 15,
        });
      }
    });

    return () => {
      window.cancelAnimationFrame(animationFrameId);
    };
  }, [activeRoute, isRoutePlannerVisible, routeDestination]);

  useEffect(() => {
    if (!selectedCarpark || !mapRef.current || selectedMapPoint?.type === 'ev') {
      return;
    }

    const marker = markerByIdRef.current.get(selectedCarpark.id);
    if (!marker) {
      return;
    }

    mapRef.current.panTo([selectedCarpark.lat, selectedCarpark.lng], { animate: true });
  }, [selectedCarpark, selectedMapPoint]);

  useEffect(() => {
    if (!mapCarparks.length) {
      setSelectedCarparkId('');
      return;
    }

    if (!sortedNearestCarparks.length) {
      if (!hasUserSelectedCarpark) {
        setSelectedCarparkId('');
      }
      return;
    }

    if (!hasUserSelectedCarpark && selectedCarparkId !== sortedNearestCarparks[0].id) {
      setSelectedCarparkId(sortedNearestCarparks[0].id);
      return;
    }

    if (hasUserSelectedCarpark) {
      if (selectedCarparkId && !mapCarparks.some((item) => item.id === selectedCarparkId)) {
        setSelectedCarparkId(sortedNearestCarparks[0].id);
      }
      return;
    }

    if (!sortedNearestCarparks.some((item) => item.id === selectedCarparkId)) {
      setSelectedCarparkId(sortedNearestCarparks[0].id);
    }
  }, [hasUserSelectedCarpark, mapCarparks, selectedCarparkId, sortedNearestCarparks]);

  return (
    <section className="py-4">
      <div className="d-flex flex-column flex-lg-row justify-content-between align-items-start align-items-lg-center gap-3 mb-4">
        <div>
          <h1 className="mb-1">{currentMapViewLabel}</h1>
          <p className="text-muted mb-0">
            {isEVMapFilterActive
              ? 'Search nearby EV chargers and switch to route planner whenever you need navigation.'
              : 'Search nearby carparks and switch to route planner whenever you need navigation.'}
          </p>
        </div>
        <div className="d-flex flex-wrap align-items-center gap-2">
          <span className="badge text-bg-light border">
            Listings updated: {formatValue(listingsData.lastUpdated ? new Date(listingsData.lastUpdated).toLocaleString() : null, 'Unknown')}
          </span>
        </div>
      </div>

      {error && (
        <div className="alert alert-danger" role="alert">
          <strong>Error:</strong> {error}
        </div>
      )}

      <div className="card shadow-sm mb-4">
        <div className="card-body">
          <div className="d-flex justify-content-between align-items-center gap-2 mb-3">
            <div className="fw-semibold">{currentSearchLabel}</div>
            <button
              type="button"
              className={`btn btn-sm ${isRoutePlannerVisible ? 'btn-primary' : 'btn-outline-primary'}`}
              onClick={handleToggleRoutePlanner}
            >
              <i className="bi bi-sign-turn-right me-1"></i>
              {isRoutePlannerVisible ? 'Hide Route Planner' : 'Show Route Planner'}
            </button>
          </div>

          {!isRoutePlannerVisible && (
            <form className="row g-2 align-items-end" onSubmit={handleSearch}>
              <div className="col-12">
                <div className="position-relative" ref={searchInputWrapperRef}>
                  <input
                    ref={searchInputRef}
                    className="form-control form-control-lg rounded-4 pe-5"
                    value={searchQuery}
                    onChange={(event) => {
                      setSearchQuery(event.target.value);
                      setSearchError('');
                    }}
                    onFocus={() => setIsSearchInputFocused(true)}
                    placeholder={isEVMapFilterActive ? 'Search nearby EV chargers' : 'Search nearby carparks'}
                  />
                  {shouldShowSearchControlIcon && (
                    <button
                      type="button"
                      className="btn btn-link text-secondary position-absolute top-50 end-0 translate-middle-y me-3 p-0"
                      onClick={() => {
                        if (shouldShowSearchClearIcon) {
                          handleClearSearchQuery();
                          return;
                        }

                        setIsSearchInputFocused(true);
                        searchInputRef.current?.focus();
                      }}
                      disabled={isSearching || loading}
                      aria-label={shouldShowSearchClearIcon ? 'Clear location search' : 'Search location'}
                    >
                      <i className={`bi ${shouldShowSearchClearIcon ? 'bi-x-lg' : 'bi-search'} fs-5`}></i>
                    </button>
                  )}
                  {isSearchInputFocused && (
                    <div className="position-absolute top-100 start-0 end-0 mt-1" style={{ zIndex: 1060 }}>
                      <div className="list-group shadow-sm">
                        <button
                          type="button"
                          className="list-group-item list-group-item-action text-start"
                          onClick={handleUseCurrentLocationSuggestion}
                          disabled={isLocating || loading}
                        >
                          <div className="fw-semibold">Your location</div>
                          <div className="small text-muted">Use your current location</div>
                        </button>
                        {isAutocompleteLoading && searchQuery.trim().length >= 2 && (
                          <div className="list-group-item text-muted small">Searching locations...</div>
                        )}
                        {!isAutocompleteLoading && searchQuery.trim().length >= 2 && searchResults.map((result) => (
                          <button
                            key={result.id}
                            type="button"
                            className="list-group-item list-group-item-action text-start"
                            onClick={() => handlePickSearchResult(result)}
                          >
                            <div className="fw-semibold">{result.name}</div>
                            <div className="small text-muted">{result.address}</div>
                          </button>
                        ))}
                        {!isAutocompleteLoading && searchQuery.trim().length >= 2 && searchResults.length === 0 && (
                          <div className="list-group-item text-muted small">No matching location found in Singapore.</div>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </form>
          )}

          {isRoutePlannerVisible && (
            <form onSubmit={handleSearch}>
              <div className="border rounded-4 p-3 bg-light-subtle">
                <div className="d-flex align-items-stretch gap-2">
                  <div className="d-flex flex-column align-items-center text-secondary pt-2" style={{ width: '26px' }}>
                    <span
                      aria-hidden="true"
                      style={{
                        width: '12px',
                        height: '12px',
                        borderRadius: '999px',
                        backgroundColor: '#1a73e8',
                        border: '2px solid #ffffff',
                        boxShadow: '0 0 0 1px rgba(0, 0, 0, 0.2)',
                        marginTop: '2px',
                      }}
                    ></span>
                    <i className="bi bi-three-dots-vertical"></i>
                    <i className="bi bi-geo-alt-fill text-danger"></i>
                  </div>

                  <div className="flex-grow-1 d-flex flex-column gap-2">
                    <div className="position-relative" ref={searchInputWrapperRef}>
                      <input
                        ref={searchInputRef}
                        className="form-control form-control-lg rounded-4 pe-5"
                        value={searchQuery}
                        onChange={(event) => {
                          setSearchQuery(event.target.value);
                          setSearchError('');
                        }}
                        onFocus={() => setIsSearchInputFocused(true)}
                        placeholder="Choose starting point"
                      />
                      {shouldShowSearchControlIcon && (
                        <button
                          type="button"
                          className="btn btn-link text-secondary position-absolute top-50 end-0 translate-middle-y me-3 p-0"
                          onClick={() => {
                            if (shouldShowSearchClearIcon) {
                              handleClearSearchQuery();
                              return;
                            }

                            setIsSearchInputFocused(true);
                            searchInputRef.current?.focus();
                          }}
                          disabled={isSearching || loading}
                          aria-label={shouldShowSearchClearIcon ? 'Clear starting point search' : 'Search starting point'}
                        >
                          <i className={`bi ${shouldShowSearchClearIcon ? 'bi-x-lg' : 'bi-search'} fs-5`}></i>
                        </button>
                      )}
                      {isSearchInputFocused && (
                        <div className="position-absolute top-100 start-0 end-0 mt-1" style={{ zIndex: 1060 }}>
                          <div className="list-group shadow-sm">
                            <button
                              type="button"
                              className="list-group-item list-group-item-action text-start"
                              onClick={handleUseCurrentLocationSuggestion}
                              disabled={isLocating || loading}
                            >
                              <div className="fw-semibold">Your location</div>
                              <div className="small text-muted">Use your current location</div>
                            </button>
                            {isAutocompleteLoading && searchQuery.trim().length >= 2 && (
                              <div className="list-group-item text-muted small">Searching locations...</div>
                            )}
                            {!isAutocompleteLoading && searchQuery.trim().length >= 2 && searchResults.map((result) => (
                              <button
                                key={result.id}
                                type="button"
                                className="list-group-item list-group-item-action text-start"
                                onClick={() => handlePickSearchResult(result)}
                              >
                                <div className="fw-semibold">{result.name}</div>
                                <div className="small text-muted">{result.address}</div>
                              </button>
                            ))}
                            {!isAutocompleteLoading && searchQuery.trim().length >= 2 && searchResults.length === 0 && (
                              <div className="list-group-item text-muted small">No matching location found in Singapore.</div>
                            )}
                          </div>
                        </div>
                      )}
                    </div>

                    <div className="position-relative" ref={endCarparkInputWrapperRef}>
                      <input
                        ref={endCarparkInputRef}
                        className="form-control form-control-lg rounded-4 pe-5"
                        value={endCarparkQuery}
                        onChange={(event) => {
                          setEndCarparkQuery(event.target.value);
                        }}
                        onFocus={() => setIsEndCarparkInputFocused(true)}
                        placeholder="Choose destination"
                      />
                      {shouldShowEndControlIcon && (
                        <button
                          type="button"
                          className="btn btn-link text-secondary position-absolute top-50 end-0 translate-middle-y me-3 p-0"
                          onClick={() => {
                            if (shouldShowEndClearIcon) {
                              handleClearEndCarparkQuery();
                              return;
                            }

                            setIsEndCarparkInputFocused(true);
                            endCarparkInputRef.current?.focus();
                          }}
                          aria-label={shouldShowEndClearIcon ? 'Clear destination search' : 'Search destination'}
                        >
                          <i className={`bi ${shouldShowEndClearIcon ? 'bi-x-lg' : 'bi-search'} fs-5`}></i>
                        </button>
                      )}
                      {isEndCarparkInputFocused && (
                        <div className="position-absolute top-100 start-0 end-0 mt-1" style={{ zIndex: 1060 }}>
                          <div className="list-group shadow-sm">
                            {isEVMapFilterActive ? endEVChargerSuggestions.map((item) => (
                              <button
                                key={item.id}
                                type="button"
                                className="list-group-item list-group-item-action text-start"
                                onClick={() => handlePickEndEVCharger(item)}
                              >
                                <div className="d-flex justify-content-between align-items-center gap-2">
                                  <div className="fw-semibold text-truncate" style={{ maxWidth: '80%' }}>{item.name}</div>
                                  <span className={`badge ${item.isOccupied ? 'text-bg-danger' : 'text-bg-success'}`}>
                                    {item.isOccupied ? 'Occupied' : 'Available'}
                                  </span>
                                </div>
                                <div className="small text-muted text-truncate">{formatValue(item.address)}</div>
                                <div className="small text-muted">
                                  {item.availableChargingPoints}/{item.totalChargingPoints} available chargers
                                </div>
                              </button>
                            )) : endCarparkSuggestions.map((carpark) => {
                              const lotStatusMeta = getLotStatusMeta(carpark.availableCarLots, carpark.totalCarLots);
                              return (
                                <button
                                  key={carpark.id}
                                  type="button"
                                  className="list-group-item list-group-item-action text-start"
                                  onClick={() => handlePickEndCarpark(carpark)}
                                >
                                  <div className="d-flex justify-content-between align-items-center">
                                    <div className="fw-semibold text-truncate" style={{ maxWidth: '80%' }}>{carpark.title}</div>
                                    {carpark.inactive ? (
                                      <span className="badge text-bg-warning" title={carpark.inactiveReason || 'Inactive'}>
                                        Inactive
                                      </span>
                                    ) : (
                                      <i className={`bi bi-circle-fill ${lotStatusMeta.className}`}></i>
                                    )}
                                  </div>
                                  <div className="small text-muted">
                                    {carpark.inactive
                                      ? `Inactive${carpark.inactiveReason ? ` · ${carpark.inactiveReason}` : ''}`
                                      : `${formatValue(carpark.availableCarLots)} available lots`}
                                  </div>
                                </button>
                              );
                            })}
                            {isEVMapFilterActive && endEVChargerSuggestions.length === 0 && (
                              <div className="list-group-item text-muted small">No EV chargers found for this search.</div>
                            )}
                            {!isEVMapFilterActive && endCarparkSuggestions.length === 0 && (
                              <div className="list-group-item text-muted small">No carparks found for this search.</div>
                            )}
                            {endCarparkQuery.trim().length >= 2 && (
                              <div className="list-group-item py-2 bg-light text-muted small fw-semibold">
                                Places in Singapore
                              </div>
                            )}
                            {isDestinationAutocompleteLoading && endCarparkQuery.trim().length >= 2 && (
                              <div className="list-group-item text-muted small">Searching locations...</div>
                            )}
                            {!isDestinationAutocompleteLoading && endCarparkQuery.trim().length >= 2 && destinationSearchResults.map((result) => (
                              <button
                                key={`destination-place-${result.id}`}
                                type="button"
                                className="list-group-item list-group-item-action text-start"
                                onClick={() => handlePickEndSearchResult(result)}
                              >
                                <div className="fw-semibold">{result.name}</div>
                                <div className="small text-muted">{result.address}</div>
                              </button>
                            ))}
                            {!isDestinationAutocompleteLoading && endCarparkQuery.trim().length >= 2 && destinationSearchResults.length === 0 && (
                              <div className="list-group-item text-muted small">No matching location found in Singapore.</div>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="d-flex flex-column justify-content-center">
                    <button
                      type="button"
                      className="btn btn-light border rounded-circle"
                      onClick={handleSwapRouteEndpoints}
                      title="Swap start and destination"
                      style={{ width: '44px', height: '44px' }}
                    >
                      <i className="bi bi-arrow-down-up fs-5"></i>
                    </button>
                  </div>
                </div>
              </div>
            </form>
          )}

          {locationError && (
            <div className="alert alert-warning mt-3 mb-0" role="alert">
              {locationError}
            </div>
          )}

          {searchError && (
            <div className="alert alert-warning mt-3 mb-0" role="alert">
              {searchError}
            </div>
          )}

          {referencePoint && (
            <div className="alert alert-info mt-3 mb-0" role="alert">
              <strong>{isRoutePlannerVisible ? 'Route' : 'Nearby search'}:</strong> {referencePoint.label} {isRoutePlannerVisible && routeDestination ? `→ ${routeDestinationLabel}` : ''}
            </div>
          )}

        </div>
      </div>

      <div className="card shadow-sm mb-4">
        <div className="card-header bg-white d-flex flex-column flex-lg-row justify-content-between align-items-start align-items-lg-center gap-2">
          <strong>{currentMapLabel}</strong>
          <div className="d-flex flex-wrap align-items-center gap-2">
            <label htmlFor="map-layer-filter" className="small text-muted mb-0">Map filter</label>
            <select
              id="map-layer-filter"
              className="form-select form-select-sm"
              value={mapLayerFilter}
              onChange={(event) => setMapLayerFilter(event.target.value)}
              style={{ width: '220px' }}
            >
              <option value="carparks">All Carparks</option>
              <option value="ev">All EV Charging Points</option>
            </select>
            <span className="text-muted small">{mapMarkerSummary}</span>
          </div>
        </div>
        <div className="card-body">
          {!referencePoint && (
            <div className="alert alert-info" role="alert">
              Use your current location or search a location to find nearby carparks.
            </div>
          )}

          <div className="border rounded px-3 py-2 mb-3" style={{ backgroundColor: '#f8fafc' }}>
            <div className="small text-muted fw-semibold mb-2">Map Legend</div>
            <div className="d-flex flex-wrap align-items-center gap-3 small">
              {referencePoint && (
                <div className="d-inline-flex align-items-center gap-2">
                  <span
                    aria-hidden="true"
                    style={{
                      width: '12px',
                      height: '12px',
                      borderRadius: '999px',
                      backgroundColor: '#1a73e8',
                      border: '2px solid #ffffff',
                      boxShadow: '0 0 0 1px rgba(0, 0, 0, 0.2)',
                    }}
                  ></span>
                  <span>Starting Point</span>
                </div>
              )}

              {showCarparkMarkers && (
                <>
                  <div className="d-inline-flex align-items-center gap-2">
                    <img src={carparkMarkerBlueUrl} alt="" style={{ width: '14px', height: '18px', objectFit: 'contain' }} />
                    <span>Carpark Marker</span>
                  </div>
                  <div className="d-inline-flex align-items-center gap-2">
                    <img src={carparkMarkerRedUrl} alt="" style={{ width: '14px', height: '18px', objectFit: 'contain' }} />
                    <span>Selected Carpark</span>
                  </div>
                </>
              )}

              {showEVMarkers && (
                <>
                  <div className="d-inline-flex align-items-center gap-2">
                    <EVLegendPin pinColor="#1a9bff" boltColor="#1a73e8" centerBackground="#ffffff" />
                    <span>EV Charger (All Available)</span>
                  </div>
                  <div className="d-inline-flex align-items-center gap-2">
                    <EVLegendPin pinColor="#dc3545" boltColor="#dc3545" centerBackground="#ffffff" />
                    <span>EV Charger (All Occupied)</span>
                  </div>
                  <div className="d-inline-flex align-items-center gap-2">
                    <EVLegendPin pinColor="#1a9bff" boltColor="#ffffff" centerBackground="#1a9bff" />
                    <span>Selected EV Charger</span>
                  </div>
                </>
              )}
            </div>
          </div>

          <div className="row g-3">
            {isRoutePlannerVisible && routeDestination && (
              <div className="col-12 col-xl-4">
                <div className="border rounded p-3 h-100" style={{ maxHeight: '560px', overflowY: 'auto' }}>
                  <h3 className="h6 mb-3">Directions</h3>
                  <div className="d-flex flex-column gap-2 mb-3">
                    <div className="btn-group" role="group" aria-label="Route mode">
                      <button
                        type="button"
                        className="btn btn-sm btn-primary"
                      >
                        <i className="bi bi-car-front-fill me-1"></i>
                        By Car
                      </button>
                    </div>

                    {referencePoint && (
                      <div className="d-flex flex-wrap gap-2">
                        <a
                          className="btn btn-sm btn-outline-secondary"
                          target="_blank"
                          rel="noreferrer"
                          href={`https://www.google.com/maps/dir/?api=1&origin=${encodeURIComponent(`${referencePoint.lat},${referencePoint.lng}`)}&destination=${encodeURIComponent(`${routeDestination.lat},${routeDestination.lng}`)}&travelmode=driving`}
                        >
                          Google Maps
                        </a>
                        <a
                          className="btn btn-sm btn-outline-secondary"
                          target="_blank"
                          rel="noreferrer"
                          href={`https://www.waze.com/live-map/directions?from=${encodeURIComponent(`ll.${referencePoint.lat},${referencePoint.lng}`)}&to=${encodeURIComponent(`ll.${routeDestination.lat},${routeDestination.lng}`)}&navigate=yes`}
                        >
                          Waze
                        </a>
                      </div>
                    )}
                  </div>

                  {routeLoading && (
                    <div className="text-center py-3">
                      <div className="spinner-border text-primary" role="status">
                        <span className="visually-hidden">Loading directions...</span>
                      </div>
                    </div>
                  )}

                  {routeError && (
                    <div className="alert alert-warning" role="alert">
                      {routeError}
                    </div>
                  )}

                  {!routeLoading && !routeError && activeRoute && (
                    <>
                      <div className="row g-2 mb-3">
                        <div className="col-12">
                          <div className="small text-muted">Estimated Time</div>
                          <div className="fw-semibold">{formatDuration(activeRoute.durationSeconds)}</div>
                        </div>
                        <div className="col-12">
                          <div className="small text-muted">Route Distance</div>
                          <div className="fw-semibold">{formatDistanceFromMeters(activeRoute.distanceMeters)}</div>
                        </div>
                      </div>

                      {activeRoute.isApproximate && (
                        <div className="alert alert-secondary py-2 small" role="alert">
                          Exact turn-by-turn routing is temporarily unavailable. Showing an approximate path and travel estimate.
                        </div>
                      )}

                      {routeOptions.length > 1 && (
                        <div className="mb-3">
                          <div className="small text-muted mb-2">Alternative routes</div>
                          <div className="d-flex flex-wrap gap-2">
                            {routeOptions.map((option, index) => (
                              <button
                                key={`route-option-${index}`}
                                type="button"
                                className={`btn btn-sm ${index === activeRouteIndex ? 'btn-dark' : 'btn-outline-dark'}`}
                                onClick={() => setActiveRouteIndex(index)}
                              >
                                R{index + 1}: {formatDuration(option.durationSeconds)} ({formatDistanceFromMeters(option.distanceMeters)})
                              </button>
                            ))}
                          </div>
                        </div>
                      )}

                      <div>
                        <div className="small text-muted mb-2">Turn-by-turn</div>
                        {activeRoute.steps.length === 0 ? (
                          <p className="text-muted mb-0">No detailed steps available for this route.</p>
                        ) : (
                          <ol className="mb-0 ps-3">
                            {activeRoute.steps.map((step) => (
                              <li key={step.id} className="mb-2">
                                <div>{step.instruction}</div>
                                <div className="small text-muted">
                                  {formatDistanceFromMeters(step.distanceMeters)} • {formatDuration(step.durationSeconds)}
                                </div>
                              </li>
                            ))}
                          </ol>
                        )}
                      </div>
                    </>
                  )}
                </div>
              </div>
            )}

            <div className={isRoutePlannerVisible && routeDestination ? 'col-12 col-xl-8' : 'col-12'}>
              <div
                ref={mapContainerRef}
                className="border"
                style={{
                  height: isRoutePlannerVisible && routeDestination ? '560px' : '460px',
                  borderRadius: '12px',
                  overflow: 'hidden',
                }}
              />
            </div>
          </div>

          {!loading && (selectedCarparkPoint || selectedEVPoint) && (
            <div className="mt-3 border rounded p-3 bg-light-subtle">
              <div className="d-flex flex-column flex-lg-row justify-content-between align-items-start gap-2 mb-2">
                <h3 className="h6 mb-0">
                  {selectedCarparkPoint ? 'Selected Carpark Details' : 'Selected EV Charging Point Details'}
                </h3>
                <span className="small text-muted">
                  Distance: {formatDistance(selectedMapPointDistanceKm)}
                </span>
              </div>

              {selectedCarparkPoint && (
                <div>
                  <div className="d-flex align-items-center gap-2 flex-wrap">
                    <div className="fw-semibold">{selectedCarparkPoint.title}</div>
                    {selectedCarparkPoint.inactive && (
                      <span className="badge text-bg-warning" title={selectedCarparkPoint.inactiveReason || 'Inactive'}>
                        <i className="bi bi-exclamation-triangle me-1" />
                        Inactive{selectedCarparkPoint.inactiveReason ? ` · ${selectedCarparkPoint.inactiveReason}` : ''}
                      </span>
                    )}
                  </div>
                  <div className="small text-muted mb-1">
                    Source: {formatValue(selectedCarparkPoint.source)} {formatValue(selectedCarparkPoint.code, '')}
                  </div>
                  {selectedCarparkPoint.inactive ? (
                    <div className="small text-warning mb-2">
                      <i className="bi bi-info-circle me-1" />
                      Live availability hidden — carpark currently unavailable.
                    </div>
                  ) : (
                    <div className="small text-muted mb-2">
                      Live available lots (LTA API): {formatValue(selectedCarparkPoint.availableCarLots)}
                    </div>
                  )}

                  <div className="d-flex flex-wrap gap-2">
                    <button
                      type="button"
                      className="btn btn-sm btn-primary"
                      onClick={() => {
                        setIsRoutePlannerVisible(true);
                        handlePickEndCarpark(selectedCarparkPoint);
                      }}
                    >
                      <i className="bi bi-sign-turn-right me-1"></i>
                      Directions
                    </button>
                  </div>
                 </div>
              )}

              {selectedEVPoint && (
                <div>
                  <div className="fw-semibold">{selectedEVPoint.name}</div>
                  <div className="small text-muted mb-2">{formatValue(selectedEVPoint.address)}</div>

                  <div className="d-flex flex-column gap-2">
                    {selectedEVPoint.chargingPoints.length > 0 ? selectedEVPoint.chargingPoints.map((point, index) => {
                      const operatorLabel = String(point?.operator || '').trim() || 'Unknown operator';
                      const typeLabel = getEVPointTypeLabel(point);
                      const costLabel = getEVPointCostLabel(point);
                      const positionLabel = String(point?.position || '').trim() || 'N/A';
                      const statusMeta = getEVPointStatusMeta(point?.status);

                      return (
                        <div
                          key={`selected-ev-${selectedEVPoint.id}-${index}`}
                          className="border rounded p-2"
                          style={{ backgroundColor: '#f8fafc' }}
                        >
                          <div className="d-flex align-items-center justify-content-between gap-2 mb-1">
                            <div className="fw-semibold">{operatorLabel}</div>
                            <span
                              className="badge"
                              style={{
                                backgroundColor: statusMeta.background,
                                border: `1px solid ${statusMeta.border}`,
                                color: statusMeta.color,
                              }}
                            >
                              {statusMeta.label}
                            </span>
                          </div>
                          <div><strong>Type:</strong> {typeLabel}</div>
                          <div><strong>Cost:</strong> {costLabel}</div>
                          <div><strong>Position:</strong> {positionLabel}</div>
                        </div>
                      );
                    }) : (
                      <div className="small text-muted">No charging point details available.</div>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          {loading && (
            <div className="text-center py-3">
              <div className="spinner-border text-primary" role="status">
                <span className="visually-hidden">Loading...</span>
              </div>
            </div>
          )}

          {!loading && referencePoint && mapLayerFilter === 'carparks' && carparksForTable.length > 0 && (
            <div className="mt-3">
              <div className="d-flex justify-content-between align-items-center mb-2">
                <h3 className="h6 mb-0">Carparks Nearby</h3>
                <div className="d-flex align-items-center gap-2">
                  <label htmlFor="nearby-sort-mode" className="small text-muted mb-0">Filter by</label>
                  <select
                    id="nearby-sort-mode"
                    className="form-select form-select-sm"
                    value={nearbySortMode}
                    onChange={(event) => setNearbySortMode(event.target.value)}
                    style={{ width: '220px' }}
                  >
                    <option value="distance">Distance (Nearest first)</option>
                    <option value="lots">Lot availability (Highest first)</option>
                  </select>
                </div>
              </div>
              <div className="list-group">
                {carparksForTable.map((item, index) => {
                  const lotStatusMeta = getLotStatusMeta(item.availableCarLots, item.totalCarLots);
                  const distanceLabel = Number.isFinite(drivingDistanceByCarparkId[item.id])
                    ? formatDistanceFromMeters(drivingDistanceByCarparkId[item.id])
                    : formatDistance(item.distanceKm);
                  const isSelected = selectedMapPoint?.type === 'carpark' && selectedMapPoint.id === item.id;

                  return (
                    <div
                      key={item.id}
                      className={`list-group-item ${isSelected ? 'border-primary bg-primary-subtle' : ''}`}
                      style={item.inactive ? { opacity: 0.85 } : undefined}
                    >
                      <div className="d-flex flex-column flex-lg-row justify-content-between align-items-start gap-3">
                        <div className="flex-grow-1">
                          <div className="d-flex align-items-center gap-2 mb-1 flex-wrap">
                            <Link
                              className="fw-semibold text-decoration-none"
                              to={`/carparks/${encodeURIComponent(item.source)}/${encodeURIComponent(item.code)}`}
                            >
                              {index + 1}. {item.title}
                            </Link>
                            {item.inactive ? (
                              <span className="badge text-bg-warning" title={item.inactiveReason || 'Inactive'}>
                                <i className="bi bi-exclamation-triangle me-1" />
                                Inactive{item.inactiveReason ? ` · ${item.inactiveReason}` : ''}
                              </span>
                            ) : (
                              <i className={`bi bi-circle-fill ${lotStatusMeta.className}`} title={lotStatusMeta.label}></i>
                            )}
                          </div>
                          <div className="small text-muted mb-1">
                            Source: {formatValue(item.source)} {formatValue(item.code, '')}
                          </div>
                          <div className="small text-muted mb-1">Distance: {distanceLabel}</div>
                          {item.inactive ? (
                            <div className="small text-warning mb-2">
                              <i className="bi bi-info-circle me-1" />
                              Live availability hidden — carpark currently unavailable.
                            </div>
                          ) : (
                            <div className="small text-muted mb-2">
                              Live available lots (LTA API): {formatValue(item.availableCarLots)}
                            </div>
                          )}
                        </div>

                        <div className="d-flex justify-content-lg-end ms-lg-3">
                          <button
                            type="button"
                            className="btn btn-sm btn-primary"
                            onClick={() => {
                              setIsRoutePlannerVisible(true);
                              handlePickEndCarpark(item);
                            }}
                          >
                            <i className="bi bi-sign-turn-right me-1"></i>
                            Directions
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {!loading && referencePoint && mapLayerFilter === 'ev' && (
            <div className="mt-3">
              <div className="d-flex flex-column gap-2 mb-2">
                <div className="d-flex justify-content-between align-items-center">
                  <h3 className="h6 mb-0">EV Charging Points Nearby</h3>
                  <span className="small text-muted">Showing EV markers currently on map</span>
                </div>
                <div className="d-flex flex-wrap gap-2">
                  <select
                    className="form-select form-select-sm"
                    value={evOperatorFilter}
                    onChange={(event) => setEvOperatorFilter(event.target.value)}
                    style={{ width: '220px' }}
                  >
                    <option value="all">All operators</option>
                    {evFilterOptions.operators.map((operatorLabel) => (
                      <option key={`ev-operator-${operatorLabel}`} value={operatorLabel}>
                        {operatorLabel}
                      </option>
                    ))}
                  </select>

                  <select
                    className="form-select form-select-sm"
                    value={evTypeFilter}
                    onChange={(event) => setEvTypeFilter(event.target.value)}
                    style={{ width: '200px' }}
                  >
                    <option value="all">All connector types</option>
                    {evFilterOptions.connectorTypes.map((connectorType) => (
                      <option key={`ev-type-${connectorType}`} value={connectorType}>
                        {connectorType}
                      </option>
                    ))}
                  </select>

                  <select
                    className="form-select form-select-sm"
                    value={evCostFilter}
                    onChange={(event) => setEvCostFilter(event.target.value)}
                    style={{ width: '170px' }}
                  >
                    <option value="all">All costs</option>
                    <option value="low">$0.60 and below</option>
                    <option value="mid">$0.61 to $0.80</option>
                    <option value="high">Above $0.80</option>
                  </select>
                </div>
              </div>
              {evChargingPointsForTable.length === 0 ? (
                <div className="alert alert-secondary mb-0" role="alert">
                  No EV charging points match the selected operator, connector type, and cost filters.
                </div>
              ) : (
                <div className="list-group">
                  {evChargingPointsForTable.map((item, index) => {
                    const distanceLabel = Number.isFinite(drivingDistanceByEVId[item.id])
                      ? formatDistanceFromMeters(drivingDistanceByEVId[item.id])
                      : formatDistance(item.distanceKm);
                    const chargerAvailabilityLabel = `${item.availableChargingPoints}/${item.totalChargingPoints} available chargers`;
                    const isDetailsOpen = Boolean(expandedEVDetailsById[item.id]);

                    return (
                      <div key={item.id} className="list-group-item">
                        <div className="d-flex flex-column flex-lg-row justify-content-between align-items-stretch gap-3">
                          <div className="flex-grow-1">
                            <div>
                              <div className="d-inline-flex align-items-center gap-2 mb-1">
                                <div className="fw-semibold">{index + 1}. {item.name}</div>
                                <span className={`badge ${item.isOccupied ? 'text-bg-danger' : 'text-bg-success'}`}>
                                  {item.isOccupied ? 'Occupied' : 'Available'}
                                </span>
                              </div>
                              <div className="small text-muted mb-1">{formatValue(item.address)}</div>
                              <div className="small text-muted">Distance: {distanceLabel}</div>
                            </div>

                            <div className="mt-2">
                              <div className="text-success fw-semibold small">{chargerAvailabilityLabel}</div>
                              <button
                                type="button"
                                className="btn btn-sm btn-outline-secondary mt-1"
                                onClick={() => {
                                  setExpandedEVDetailsById((current) => ({
                                    ...current,
                                    [item.id]: !current[item.id],
                                  }));
                                }}
                              >
                                {isDetailsOpen ? 'Hide Charger Details' : 'View Charger Details'}
                              </button>
                            </div>
                          </div>

                          <div className="d-flex justify-content-end align-self-lg-end ms-lg-3 mt-2 mt-lg-0">
                            <button
                              type="button"
                              className="btn btn-sm btn-primary"
                              onClick={() => handleOpenDirectionsToEV(item)}
                            >
                              <i className="bi bi-sign-turn-right me-1"></i>
                              Directions
                            </button>
                          </div>
                        </div>

                        {isDetailsOpen && (
                          <div className="mt-3">
                            {item.chargingPoints.length > 0 ? (
                              <div className="row g-2">
                                {item.chargingPoints.map((point, detailsIndex) => {
                                  const operatorLabel = String(point?.operator || '').trim() || 'Unknown operator';
                                  const typeLabel = getEVPointTypeLabel(point);
                                  const rateLabel = getEVPointCostLabel(point);
                                  const positionLabel = String(point?.position || '').trim() || 'N/A';
                                  const statusMeta = getEVPointStatusMeta(point?.status);

                                  return (
                                    <div key={`${item.id}-details-${detailsIndex}`} className="col-12 col-md-6">
                                      <div className="border rounded p-2 h-100" style={{ backgroundColor: '#f8fafc' }}>
                                        <div className="d-flex align-items-center justify-content-between gap-2 mb-2">
                                          <div className="fw-semibold small">{operatorLabel}</div>
                                          <span
                                            className="badge"
                                            style={{
                                              backgroundColor: statusMeta.background,
                                              border: `1px solid ${statusMeta.border}`,
                                              color: statusMeta.color,
                                              flexShrink: 0,
                                            }}
                                          >
                                            {statusMeta.label}
                                          </span>
                                        </div>
                                        <div className="small"><span className="text-muted">Type:</span> {typeLabel}</div>
                                        <div className="small"><span className="text-muted">Rate:</span> {rateLabel}</div>
                                        <div className="small"><span className="text-muted">Position:</span> {positionLabel}</div>
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                            ) : (
                              <div className="small text-muted">No charger details available.</div>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

export default FindCarpark;
