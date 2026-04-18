import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import userService from '../services/userService';
import carparkMarkerRedUrl from '../assets/carpark-marker-red.svg';
import carparkMarkerBlueUrl from '../assets/carpark-marker-blue.svg';

const AD_TARGET_LOCATION_STORAGE_KEY = 'parkwhere-ad-target-location';
const AD_TARGET_LOCATION_EVENT_NAME = 'parkwhere:location-updated';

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

function toFiniteNumber(value) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function normalizeKey(value) {
  return String(value || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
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

function formatLots(availableLots, totalLots) {
  const available = availableLots === null || availableLots === undefined ? 'N/A' : availableLots;
  const total = totalLots === null || totalLots === undefined ? 'N/A' : totalLots;
  return `${available} / ${total}`;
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

function getRoutingProfile(routeMode) {
  return routeMode === 'walking' ? 'foot' : 'driving';
}

async function fetchDirections({ from, to, routeMode, signal }) {
  const profile = getRoutingProfile(routeMode);
  const url = `https://router.project-osrm.org/route/v1/${profile}/${from.lng},${from.lat};${to.lng},${to.lat}?overview=full&geometries=geojson&steps=true&alternatives=true`;

  const response = await fetch(url, { signal });

  if (!response.ok) {
    throw new Error('Unable to retrieve directions right now.');
  }

  const payload = await response.json();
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
    };
  });
}

async function fetchDrivingDistanceByCarpark({ from, carparks, signal }) {
  if (!from || !Array.isArray(carparks) || carparks.length === 0) {
    return {};
  }

  const coordinates = [
    `${from.lng},${from.lat}`,
    ...carparks.map((carpark) => `${carpark.lng},${carpark.lat}`),
  ].join(';');

  const destinations = carparks.map((_, index) => String(index + 1)).join(';');
  const url = `https://router.project-osrm.org/table/v1/driving/${coordinates}?sources=0&destinations=${destinations}&annotations=distance`;

  const response = await fetch(url, { signal });
  if (!response.ok) {
    throw new Error('Unable to retrieve driving distances right now.');
  }

  const payload = await response.json();
  const distances = Array.isArray(payload?.distances?.[0]) ? payload.distances[0] : [];

  return carparks.reduce((acc, carpark, index) => {
    const distanceMeters = Number(distances[index]);
    acc[carpark.id] = Number.isFinite(distanceMeters) ? distanceMeters : null;
    return acc;
  }, {});
}

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function buildRateIndex(rateItems) {
  const index = new Map();

  rateItems.forEach((item) => {
    const key = normalizeKey(item?.carpark);
    if (key && !index.has(key)) {
      index.set(key, item);
    }
  });

  return index;
}

function findRateForCarpark(carpark, rateIndex, rateItems) {
  const exactCandidates = [carpark?.title, carpark?.address, carpark?.code]
    .map((value) => normalizeKey(value))
    .filter(Boolean);

  for (const candidate of exactCandidates) {
    const exact = rateIndex.get(candidate);
    if (exact) {
      return exact;
    }
  }

  const broadCandidate = normalizeKey(carpark?.title || carpark?.address || carpark?.code);
  if (!broadCandidate || broadCandidate.length < 7) {
    return null;
  }

  return rateItems.find((rateItem) => {
    const rateKey = normalizeKey(rateItem?.carpark);
    if (!rateKey || rateKey.length < 7) {
      return false;
    }

    return broadCandidate.includes(rateKey) || rateKey.includes(broadCandidate);
  }) || null;
}

function createPopupHtml(item, distanceLabel) {
  const resolvedDistanceLabel = distanceLabel || formatDistance(item.distanceKm);

  const lines = [
    `<div style="min-width:220px">`,
    `<div style="font-weight:700;margin-bottom:4px">${escapeHtml(item.title || item.code)}</div>`,
    `<div style="font-size:12px;color:#6c757d;margin-bottom:6px">${escapeHtml(item.source)} ${escapeHtml(item.code)}</div>`,
    `<div><strong>Distance:</strong> ${escapeHtml(resolvedDistanceLabel)}</div>`,
    `<div><strong>Car lots:</strong> ${escapeHtml(formatLots(item.availableCarLots, item.totalCarLots))}</div>`,
  ];

  if (item.rate?.weekdays_rate_1) {
    lines.push(`<div style="margin-top:6px"><strong>Weekday rate:</strong> ${escapeHtml(item.rate.weekdays_rate_1)}</div>`);
  } else {
    lines.push('<div style="margin-top:6px"><strong>Weekday rate:</strong> N/A</div>');
  }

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
  const [listingsData, setListingsData] = useState({ lastUpdated: null, items: [] });
  const [ratesData, setRatesData] = useState({ lastUpdated: null, items: [] });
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

  const [selectedCarparkId, setSelectedCarparkId] = useState('');
  const [hasUserSelectedCarpark, setHasUserSelectedCarpark] = useState(false);
  const [routeMode, setRouteMode] = useState('driving');
  const [routeOptions, setRouteOptions] = useState([]);
  const [activeRouteIndex, setActiveRouteIndex] = useState(0);
  const [routeLoading, setRouteLoading] = useState(false);
  const [routeError, setRouteError] = useState('');
  const [drivingDistanceByCarparkId, setDrivingDistanceByCarparkId] = useState({});

  const mapContainerRef = useRef(null);
  const mapRef = useRef(null);
  const markerLayerRef = useRef(null);
  const routeLayerRef = useRef(null);
  const markerByIdRef = useRef(new Map());
  const searchInputWrapperRef = useRef(null);

  useEffect(() => {
    let isMounted = true;

    const loadData = async () => {
      setLoading(true);
      setError('');

      try {
        const [listingsResponse, ratesResponse] = await Promise.all([
          userService.getCarparkListings(),
          userService.getCarparkRates(),
        ]);

        if (!isMounted) {
          return;
        }

        setListingsData({
          lastUpdated: listingsResponse?.lastUpdated || null,
          items: Array.isArray(listingsResponse?.items) ? listingsResponse.items : [],
        });

        setRatesData({
          lastUpdated: ratesResponse?.lastUpdated || null,
          items: Array.isArray(ratesResponse?.items) ? ratesResponse.items : [],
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

  const ratesIndex = useMemo(() => buildRateIndex(ratesData.items), [ratesData.items]);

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
        };
      })
      .filter(Boolean);
  }, [listingsData.items]);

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
          rate: findRateForCarpark(item, ratesIndex, ratesData.items),
        };
      })
      .sort((left, right) => left.distanceKm - right.distanceKm)
      .slice(0, 12);
  }, [mapCarparks, ratesData.items, ratesIndex, referencePoint]);

  const sortedNearestCarparks = useMemo(() => {
    return [...nearestCarparks].sort((left, right) => {
      const leftDriving = drivingDistanceByCarparkId[left.id];
      const rightDriving = drivingDistanceByCarparkId[right.id];

      const leftMeters = Number.isFinite(leftDriving) ? leftDriving : left.distanceKm * 1000;
      const rightMeters = Number.isFinite(rightDriving) ? rightDriving : right.distanceKm * 1000;

      return leftMeters - rightMeters;
    });
  }, [drivingDistanceByCarparkId, nearestCarparks]);

  const selectedCarpark = useMemo(() => {
    if (!selectedCarparkId) {
      return sortedNearestCarparks[0] || null;
    }

    return sortedNearestCarparks.find((item) => item.id === selectedCarparkId) || sortedNearestCarparks[0] || null;
  }, [selectedCarparkId, sortedNearestCarparks]);

  const activeRoute = useMemo(() => {
    if (!routeOptions.length) {
      return null;
    }

    return routeOptions[activeRouteIndex] || routeOptions[0] || null;
  }, [activeRouteIndex, routeOptions]);

  const selectedCarparkDistanceLabel = useMemo(() => {
    if (!selectedCarpark) {
      return 'N/A';
    }

    const drivingDistanceMeters = drivingDistanceByCarparkId[selectedCarpark.id];
    if (Number.isFinite(drivingDistanceMeters)) {
      return formatDistanceFromMeters(drivingDistanceMeters);
    }

    return formatDistance(selectedCarpark.distanceKm);
  }, [drivingDistanceByCarparkId, selectedCarpark]);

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

  const handleSearch = async (event) => {
    event.preventDefault();

    const normalizedQuery = searchQuery.trim();
    if (!normalizedQuery) {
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
    setIsSearchInputFocused(false);
    setReferencePoint(nextReferencePoint);
    persistAdTargetLocation(nextReferencePoint);
  };

  useEffect(() => {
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
  }, [searchQuery]);

  useEffect(() => {
    const handleClickOutside = (event) => {
      if (!searchInputWrapperRef.current) {
        return;
      }

      if (!searchInputWrapperRef.current.contains(event.target)) {
        setIsSearchInputFocused(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, []);

  useEffect(() => {
    if (!referencePoint || !nearestCarparks.length) {
      setDrivingDistanceByCarparkId({});
      return undefined;
    }

    const controller = new AbortController();

    const loadDrivingDistances = async () => {
      try {
        const distancesByCarparkId = await fetchDrivingDistanceByCarpark({
          from: referencePoint,
          carparks: nearestCarparks,
          signal: controller.signal,
        });

        if (!controller.signal.aborted) {
          setDrivingDistanceByCarparkId(distancesByCarparkId);
        }
      } catch {
        if (!controller.signal.aborted) {
          setDrivingDistanceByCarparkId({});
        }
      }
    };

    loadDrivingDistances();

    return () => {
      controller.abort();
    };
  }, [nearestCarparks, referencePoint]);

  useEffect(() => {
    if (!mapContainerRef.current || mapRef.current) {
      return undefined;
    }

    const map = L.map(mapContainerRef.current, {
      zoomControl: true,
    }).setView([1.3521, 103.8198], 11);

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
    }).addTo(map);

    markerLayerRef.current = L.layerGroup().addTo(map);
    routeLayerRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
      markerLayerRef.current = null;
      routeLayerRef.current = null;
      markerByIdRef.current.clear();
    };
  }, []);

  useEffect(() => {
    if (!mapRef.current || !markerLayerRef.current) {
      return;
    }

    const markerLayer = markerLayerRef.current;
    markerLayer.clearLayers();
    markerByIdRef.current.clear();

    const bounds = [];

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
      bounds.push([referencePoint.lat, referencePoint.lng]);
    }

    nearestCarparks.forEach((item) => {
      const markerIcon = item.id === selectedCarparkId
        ? carparkMarkerRedIcon
        : carparkMarkerBlueIcon;

      const drivingDistanceMeters = drivingDistanceByCarparkId[item.id];
      const distanceLabel = Number.isFinite(drivingDistanceMeters)
        ? formatDistanceFromMeters(drivingDistanceMeters)
        : formatDistance(item.distanceKm);

      const marker = L.marker([item.lat, item.lng], {
        icon: markerIcon,
      })
        .bindPopup(createPopupHtml(item, distanceLabel))
        .on('click', () => {
          setHasUserSelectedCarpark(true);
          setSelectedCarparkId(item.id);
        })
        .addTo(markerLayer);

      markerByIdRef.current.set(item.id, marker);
      bounds.push([item.lat, item.lng]);
    });

    if (bounds.length > 0) {
      mapRef.current.fitBounds(bounds, {
        padding: [30, 30],
        maxZoom: 15,
      });
    }
  }, [drivingDistanceByCarparkId, nearestCarparks, referencePoint, selectedCarparkId]);

  useEffect(() => {
    if (!referencePoint || !selectedCarpark) {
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
          to: selectedCarpark,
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
  }, [referencePoint, routeMode, selectedCarpark]);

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
      const latLngs = routeOption.geometry
        .map((coordinate) => {
          if (!Array.isArray(coordinate) || coordinate.length < 2) {
            return null;
          }

          const lng = Number(coordinate[0]);
          const lat = Number(coordinate[1]);
          if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
            return null;
          }

          bounds.push([lat, lng]);
          return [lat, lng];
        })
        .filter(Boolean);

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
    if (!selectedCarpark || !mapRef.current) {
      return;
    }

    const marker = markerByIdRef.current.get(selectedCarpark.id);
    if (!marker) {
      return;
    }

    marker.openPopup();
    mapRef.current.panTo([selectedCarpark.lat, selectedCarpark.lng], { animate: true });
  }, [selectedCarpark]);

  useEffect(() => {
    if (!sortedNearestCarparks.length) {
      setSelectedCarparkId('');
      return;
    }

    if (!hasUserSelectedCarpark && selectedCarparkId !== sortedNearestCarparks[0].id) {
      setSelectedCarparkId(sortedNearestCarparks[0].id);
      return;
    }

    if (!sortedNearestCarparks.some((item) => item.id === selectedCarparkId)) {
      setSelectedCarparkId(sortedNearestCarparks[0].id);
    }
  }, [hasUserSelectedCarpark, selectedCarparkId, sortedNearestCarparks]);

  return (
    <section className="py-4">
      <div className="d-flex flex-column flex-lg-row justify-content-between align-items-start align-items-lg-center gap-3 mb-4">
        <div>
          <h1 className="mb-1">Find Carpark</h1>
          <p className="text-muted mb-0">
            Find the nearest carparks from your current location or a searched destination, with live lots and available rate details.
          </p>
        </div>
        <div className="d-flex flex-wrap align-items-center gap-2">
          <span className="badge text-bg-light border">
            Listings updated: {formatValue(listingsData.lastUpdated ? new Date(listingsData.lastUpdated).toLocaleString() : null, 'Unknown')}
          </span>
          <span className="badge text-bg-light border">
            Rates records: {ratesData.items.length}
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
          <div className="row g-3 align-items-end">
            <div className="col-12">
              <form className="d-flex flex-column flex-lg-row gap-2 align-items-stretch align-items-lg-center" onSubmit={handleSearch}>
                <div className="d-flex align-items-center gap-2 flex-grow-1">
                  <img
                    src={carparkMarkerBlueUrl}
                    alt="Carpark marker"
                    width="28"
                    height="36"
                    className="flex-shrink-0"
                  />
                  <div className="position-relative flex-grow-1" ref={searchInputWrapperRef}>
                    <input
                      className="form-control"
                      value={searchQuery}
                      onChange={(event) => {
                        setSearchQuery(event.target.value);
                        setSearchError('');
                      }}
                      onFocus={() => setIsSearchInputFocused(true)}
                      placeholder="Search location, e.g. Orchard Road or Changi Airport"
                    />
                    {isSearchInputFocused && searchQuery.trim().length >= 2 && (
                      <div className="position-absolute top-100 start-0 end-0 mt-1" style={{ zIndex: 1060 }}>
                        <div className="list-group shadow-sm">
                          {isAutocompleteLoading && (
                            <div className="list-group-item text-muted small">Searching locations...</div>
                          )}
                          {!isAutocompleteLoading && searchResults.map((result) => (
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
                          {!isAutocompleteLoading && searchResults.length === 0 && (
                            <div className="list-group-item text-muted small">No matching location found in Singapore.</div>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
                <button type="submit" className="btn btn-primary" disabled={isSearching || loading}>
                  {isSearching ? 'Searching...' : 'Search Location'}
                </button>
                <button
                  type="button"
                  className="btn btn-outline-primary"
                  onClick={handleLocateMe}
                  disabled={isLocating || loading}
                >
                  <i className="bi bi-geo-alt-fill me-2"></i>
                  {isLocating ? 'Locating...' : 'Use My Current Location'}
                </button>
              </form>
            </div>
          </div>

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
              <strong>Reference point:</strong> {referencePoint.label}
            </div>
          )}

        </div>
      </div>

      <div className="card shadow-sm mb-4">
        <div className="card-header bg-white d-flex justify-content-between align-items-center">
          <strong>Nearest Carparks Map</strong>
          <span className="text-muted small">{nearestCarparks.length} nearby carparks shown</span>
        </div>
        <div className="card-body">
          {!referencePoint && (
            <div className="alert alert-info" role="alert">
              Choose your current location or search a location to find nearby carparks.
            </div>
          )}

          <div className="row g-3">
            {selectedCarpark && (
              <div className="col-12 col-xl-4">
                <div className="border rounded p-3 h-100" style={{ maxHeight: '560px', overflowY: 'auto' }}>
                  <h3 className="h6 mb-3">Directions</h3>
                  <div className="d-flex flex-column gap-2 mb-3">
                    <div className="btn-group" role="group" aria-label="Route mode">
                      <button
                        type="button"
                        className={`btn btn-sm ${routeMode === 'driving' ? 'btn-primary' : 'btn-outline-primary'}`}
                        onClick={() => setRouteMode('driving')}
                      >
                        <i className="bi bi-car-front-fill me-1"></i>
                        By Car
                      </button>
                      <button
                        type="button"
                        className={`btn btn-sm ${routeMode === 'walking' ? 'btn-primary' : 'btn-outline-primary'}`}
                        onClick={() => setRouteMode('walking')}
                      >
                        <i className="bi bi-person-walking me-1"></i>
                        Walking
                      </button>
                    </div>

                    {referencePoint && (
                      <div className="d-flex flex-wrap gap-2">
                        <a
                          className="btn btn-sm btn-outline-secondary"
                          target="_blank"
                          rel="noreferrer"
                          href={`https://www.google.com/maps/dir/?api=1&origin=${encodeURIComponent(`${referencePoint.lat},${referencePoint.lng}`)}&destination=${encodeURIComponent(`${selectedCarpark.lat},${selectedCarpark.lng}`)}&travelmode=${routeMode}`}
                        >
                          Google Maps
                        </a>
                        {routeMode === 'driving' && (
                          <a
                            className="btn btn-sm btn-outline-secondary"
                            target="_blank"
                            rel="noreferrer"
                            href={`https://www.waze.com/live-map/directions?from=${encodeURIComponent(`ll.${referencePoint.lat},${referencePoint.lng}`)}&to=${encodeURIComponent(`ll.${selectedCarpark.lat},${selectedCarpark.lng}`)}&navigate=yes`}
                          >
                            Waze
                          </a>
                        )}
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

            <div className={selectedCarpark ? 'col-12 col-xl-8' : 'col-12'}>
              <div
                ref={mapContainerRef}
                className="border"
                style={{
                  height: selectedCarpark ? '560px' : '460px',
                  borderRadius: '12px',
                  overflow: 'hidden',
                }}
              />
            </div>
          </div>

          {loading && (
            <div className="text-center py-3">
              <div className="spinner-border text-primary" role="status">
                <span className="visually-hidden">Loading...</span>
              </div>
            </div>
          )}

          {!loading && referencePoint && nearestCarparks.length > 0 && (
            <div className="table-responsive mt-3">
              <table className="table table-sm table-hover align-middle mb-0">
                <thead className="table-light">
                  <tr>
                    <th>#</th>
                    <th>Carpark</th>
                    <th>Source</th>
                    <th>Distance</th>
                    <th>Car Lots (Avail / Total)</th>
                    <th>Rates</th>
                  </tr>
                </thead>
                <tbody>
                  {sortedNearestCarparks.map((item, index) => (
                    <tr
                      key={item.id}
                      className={selectedCarpark?.id === item.id ? 'table-primary' : ''}
                      style={{ cursor: 'pointer' }}
                      onClick={() => {
                        setHasUserSelectedCarpark(true);
                        setSelectedCarparkId(item.id);
                      }}
                    >
                      <td>{index + 1}</td>
                      <td>
                        <div className="fw-semibold">{item.title}</div>
                        <div className="small text-muted">{item.code}</div>
                      </td>
                      <td>
                        <span className={`badge ${item.source === 'HDB' ? 'text-bg-primary' : 'text-bg-success'}`}>
                          {item.source}
                        </span>
                      </td>
                      <td>{Number.isFinite(drivingDistanceByCarparkId[item.id]) ? formatDistanceFromMeters(drivingDistanceByCarparkId[item.id]) : formatDistance(item.distanceKm)}</td>
                      <td>{formatLots(item.availableCarLots, item.totalCarLots)}</td>
                      <td>{item.rate?.weekdays_rate_1 ? 'Available' : 'N/A'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {selectedCarpark && (
        <div className="card shadow-sm">
          <div className="card-header bg-white d-flex flex-column flex-md-row justify-content-between align-items-start align-items-md-center gap-2">
            <div>
              <strong>{selectedCarpark.title}</strong>
              <div className="small text-muted">{selectedCarpark.source} {selectedCarpark.code}</div>
            </div>
            <Link
              className="btn btn-sm btn-outline-primary"
              to={`/carparks/${encodeURIComponent(selectedCarpark.source)}/${encodeURIComponent(selectedCarpark.code)}`}
            >
              Open Full Details
            </Link>
          </div>
          <div className="card-body">
            <div className="row g-3">
              <div className="col-12 col-md-6 col-xl-3">
                <div className="small text-muted">Distance</div>
                <div>{selectedCarparkDistanceLabel}</div>
              </div>
              <div className="col-12 col-md-6 col-xl-3">
                <div className="small text-muted">Address</div>
                <div>{formatValue(selectedCarpark.address)}</div>
              </div>
              <div className="col-12 col-md-6 col-xl-3">
                <div className="small text-muted">Area</div>
                <div>{formatValue(selectedCarpark.area)}</div>
              </div>
              <div className="col-12 col-md-6 col-xl-3">
                <div className="small text-muted">Coordinates</div>
                <div>{selectedCarpark.lat.toFixed(6)}, {selectedCarpark.lng.toFixed(6)}</div>
              </div>
              <div className="col-12 col-md-6 col-xl-4">
                <div className="small text-muted">Car Lots (Avail / Total)</div>
                <div>{formatLots(selectedCarpark.availableCarLots, selectedCarpark.totalCarLots)}</div>
              </div>
              <div className="col-12 col-md-6 col-xl-4">
                <div className="small text-muted">Motorcycle Lots (Avail / Total)</div>
                <div>{formatLots(selectedCarpark.availableMotorcycleLots, selectedCarpark.totalMotorcycleLots)}</div>
              </div>
              <div className="col-12 col-md-6 col-xl-4">
                <div className="small text-muted">Heavy Vehicle Lots (Avail / Total)</div>
                <div>{formatLots(selectedCarpark.availableHeavyCarLots, selectedCarpark.totalHeavyCarLots)}</div>
              </div>
            </div>

            <hr />

            <h3 className="h6 mb-3">Parking Rates</h3>
            {selectedCarpark.rate ? (
              <div className="row g-3">
                <div className="col-12 col-md-6">
                  <div className="small text-muted">Rate Reference</div>
                  <div>{formatValue(selectedCarpark.rate.carpark)}</div>
                </div>
                <div className="col-12 col-md-6">
                  <div className="small text-muted">Category</div>
                  <div>{formatValue(selectedCarpark.rate.category)}</div>
                </div>
                <div className="col-12 col-md-6">
                  <div className="small text-muted">Weekdays Rate 1</div>
                  <div>{formatValue(selectedCarpark.rate.weekdays_rate_1)}</div>
                </div>
                <div className="col-12 col-md-6">
                  <div className="small text-muted">Weekdays Rate 2</div>
                  <div>{formatValue(selectedCarpark.rate.weekdays_rate_2)}</div>
                </div>
                <div className="col-12 col-md-6">
                  <div className="small text-muted">Saturday Rate</div>
                  <div>{formatValue(selectedCarpark.rate.saturday_rate)}</div>
                </div>
                <div className="col-12 col-md-6">
                  <div className="small text-muted">Sunday / Public Holiday Rate</div>
                  <div>{formatValue(selectedCarpark.rate.sunday_publicholiday_rate)}</div>
                </div>
              </div>
            ) : (
              <p className="text-muted mb-0">No matching rate record was found for this carpark in the MongoDB rates collection.</p>
            )}

            {selectedCarpark.attributes && Object.keys(selectedCarpark.attributes).length > 0 && (
              <>
                <hr />
                <h3 className="h6 mb-3">Additional Attributes</h3>
                <div className="row g-3">
                  {Object.entries(selectedCarpark.attributes)
                    .filter(([, value]) => value !== null && value !== undefined && value !== '')
                    .map(([key, value]) => (
                      <div key={key} className="col-12 col-md-6">
                        <div className="small text-muted">{key.replace(/([A-Z])/g, ' $1').replace(/^./, (char) => char.toUpperCase())}</div>
                        <div>{formatValue(value)}</div>
                      </div>
                    ))}
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </section>
  );
}

export default FindCarpark;
