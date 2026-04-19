import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import userService from '../services/userService';
import PageHeader from '../components/PageHeader';
import PlacesSearchBar from '../components/PlacesSearchBar';
import { calculateDistanceKm, formatDistance, toFiniteNumber } from '../utils/geo';
import { persistAdTargetLocation } from '../utils/adTargetLocation';
import { searchSingaporeLocations } from '../utils/placesAutocomplete';
import {
  carAvailabilityBadgeClass,
  formatCarLotsCompact,
  getAvailabilityTier,
  getCarAvailability,
} from '../utils/availability';

const NEARBY_MAX_CARDS = 8;
// Sentinel label the PlacesSearchBar uses when the user picks "Use your
// current location" from the suggestion dropdown. Treated specially across the
// filter + geocode pipeline so we don't run a literal text search for it.
const CURRENT_LOCATION_LABEL = 'your location';
const ALPHABET = ['#', ...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('')];
// Progressive-render settings for the A–Z table: show the first chunk right
// away, then fill in the rest during browser idle time so the page feels
// instant even with ~2000 rows.
const INITIAL_RENDER_COUNT = 50;
const RENDER_BATCH_SIZE = 200;
const TABLE_SCROLL_STYLE = {
  maxHeight: 'calc(100dvh - 280px)',
  minHeight: 360,
  overflowY: 'auto',
  overscrollBehavior: 'contain',
  scrollPaddingTop: 100,
};

// With border-collapse: collapse (Bootstrap default), real borders on sticky
// thead cells get drawn on the adjacent tbody edge and scroll away. An inset
// box-shadow draws a 1px line inside the cell itself, so the separator travels
// with the sticky header as the table scrolls.
const STICKY_BORDER_SHADOW = 'inset 0 -1px 0 var(--bs-border-color, #dee2e6)';

// Sticky column headers inside the scrolling table. The rail lives outside the
// scroll container so we only have one sticky element here.
const COLUMN_HEADER_STYLE = {
  position: 'sticky',
  top: 0,
  zIndex: 2,
  boxShadow: STICKY_BORDER_SHADOW,
};

function matchesAvailabilityFilter(item, value) {
  if (value === 'ALL') return true;
  return getAvailabilityTier(item).tier === value;
}

function matchesSearchQuery(item, normalizedQuery) {
  if (!normalizedQuery) return true;

  const haystack = [item.code, item.title, item.subtitle, item.address, item.area]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();

  return haystack.includes(normalizedQuery);
}

function getFirstLetter(title) {
  const ch = String(title || '').trim().charAt(0).toUpperCase();
  return /[A-Z]/.test(ch) ? ch : '#';
}

function formatLastUpdated(value) {
  if (!value) return 'Live feed not loaded yet';
  const t = new Date(value);
  return Number.isNaN(t.getTime()) ? 'Unknown' : t.toLocaleString();
}

function useIsDesktop() {
  const [isDesktop, setIsDesktop] = useState(() => {
    if (typeof window === 'undefined') return false;
    return window.matchMedia('(min-width: 768px)').matches;
  });

  useEffect(() => {
    const mq = window.matchMedia('(min-width: 768px)');
    const handler = (event) => setIsDesktop(event.matches);
    mq.addEventListener('change', handler);
    return () => mq.removeEventListener('change', handler);
  }, []);

  return isDesktop;
}

function readFiltersFromSearch(searchParams) {
  return {
    tab: searchParams.get('tab') === 'az' ? 'az' : 'nearby',
    query: searchParams.get('q') || '',
    distanceFilter: searchParams.get('distance') || 'ALL',
    availabilityFilter: searchParams.get('availability') || 'ALL',
    sortBy: searchParams.get('sortBy') || 'title',
    sortDir: searchParams.get('sortDir') === 'desc' ? 'desc' : 'asc',
  };
}

function BrowsePage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const isDesktop = useIsDesktop();

  const initial = useMemo(() => readFiltersFromSearch(searchParams), []); // eslint-disable-line react-hooks/exhaustive-deps

  const [tab, setTab] = useState(initial.tab);
  const [query, setQuery] = useState(initial.query);
  const [distanceFilter, setDistanceFilter] = useState(initial.distanceFilter);
  const [availabilityFilter, setAvailabilityFilter] = useState(initial.availabilityFilter);
  const [sortBy, setSortBy] = useState(initial.sortBy);
  const [sortDir, setSortDir] = useState(initial.sortDir);

  const [data, setData] = useState({ lastUpdated: null, summary: null, items: [] });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const lastBrowseAdTargetRef = useRef('');
  const lastNearbyAdTargetRef = useRef('');

  const [userLocation, setUserLocation] = useState(null);
  const [locationError, setLocationError] = useState('');
  const [isLocating, setIsLocating] = useState(false);

  const [filtersOpen, setFiltersOpen] = useState(false);

  const loadListings = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const response = await userService.getCarparkListings();
      setData({
        lastUpdated: response?.lastUpdated || null,
        summary: response?.summary || null,
        items: Array.isArray(response?.items) ? response.items : [],
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load carpark listings.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadListings();
  }, [loadListings]);

  // Auto-fetch location if the browser has already granted geolocation permission,
  // so returning users aren't re-prompted on every Browse visit.
  useEffect(() => {
    if (!navigator.permissions || !navigator.geolocation) return undefined;

    let cancelled = false;
    (async () => {
      try {
        const perm = await navigator.permissions.query({ name: 'geolocation' });
        if (cancelled || perm.state !== 'granted') return;
        navigator.geolocation.getCurrentPosition(
          (pos) => {
            if (!cancelled) {
              setUserLocation({ lat: pos.coords.latitude, lng: pos.coords.longitude });
            }
          },
          () => { /* silent fail — user can click CTA to retry */ },
          { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 },
        );
      } catch {
        // Permissions API not supported — fall back to manual CTA
      }
    })();

    return () => { cancelled = true; };
  }, []);

  // Once location is available, keep it updated in the background so nearby
  // experiences (including ad targeting) can react when the user moves.
  useEffect(() => {
    if (!userLocation || !navigator.geolocation) {
      return undefined;
    }

    const watchId = navigator.geolocation.watchPosition(
      (pos) => {
        const nextLat = pos.coords.latitude;
        const nextLng = pos.coords.longitude;

        setUserLocation((current) => {
          if (
            current
            && Math.abs(current.lat - nextLat) < 0.00005
            && Math.abs(current.lng - nextLng) < 0.00005
          ) {
            return current;
          }

          return { lat: nextLat, lng: nextLng };
        });
      },
      () => {
        // Ignore background watch errors; manual location button remains available.
      },
      {
        enableHighAccuracy: false,
        timeout: 10000,
        maximumAge: 30000,
      },
    );

    return () => {
      navigator.geolocation.clearWatch(watchId);
    };
  }, [Boolean(userLocation)]);

  // Persist filters back to URL
  useEffect(() => {
    const next = new URLSearchParams();
    if (tab !== 'nearby') next.set('tab', tab);
    if (query.trim()) next.set('q', query.trim());
    if (distanceFilter !== 'ALL') next.set('distance', distanceFilter);
    if (availabilityFilter !== 'ALL') next.set('availability', availabilityFilter);
    if (sortBy !== 'title') next.set('sortBy', sortBy);
    if (sortDir !== 'asc') next.set('sortDir', sortDir);

    const nextStr = next.toString();
    const currentStr = searchParams.toString();
    if (nextStr !== currentStr) {
      setSearchParams(next, { replace: true });
    }
  }, [tab, query, distanceFilter, availabilityFilter, sortBy, sortDir, searchParams, setSearchParams]);

  const normalizedQuery = query.trim().toLowerCase();

  const filteredItems = useMemo(() => {
    // "Your location" is a location pin, not a text filter — match all items
    // and let the Nearby distance-sort surface the closest carparks.
    const effectiveQuery = normalizedQuery === CURRENT_LOCATION_LABEL ? '' : normalizedQuery;
    return data.items.filter((item) => {
      if (!matchesAvailabilityFilter(item, availabilityFilter)) return false;
      if (!matchesSearchQuery(item, effectiveQuery)) return false;
      return true;
    });
  }, [data.items, availabilityFilter, normalizedQuery]);

  const handleBrowseLocationSelected = useCallback((location) => {
    if (!location) {
      return;
    }

    const label = String(location.label || location.name || 'Selected location').trim();
    if (!label) {
      return;
    }

    // User picked "Use your current location" — seed Nearby's distance
    // reference with these coords so the list sorts from the user's actual
    // position. Text filtering is skipped via the sentinel check above.
    if (label.toLowerCase() === CURRENT_LOCATION_LABEL
      && Number.isFinite(location.lat) && Number.isFinite(location.lng)) {
      setUserLocation({ lat: location.lat, lng: location.lng });
    }

    const targetKey = `${location.lat.toFixed(5)},${location.lng.toFixed(5)}:${label.toLowerCase()}`;
    lastBrowseAdTargetRef.current = targetKey;

    persistAdTargetLocation({
      lat: location.lat,
      lng: location.lng,
      label,
      source: 'browse-search',
    });
  }, []);

  useEffect(() => {
    const searchQuery = query.trim();
    if (searchQuery.length < 2) {
      return undefined;
    }
    // "Your location" isn't a place name — skip the literal-text geocode.
    if (searchQuery.toLowerCase() === CURRENT_LOCATION_LABEL) {
      return undefined;
    }

    let isCancelled = false;
    const timeoutId = window.setTimeout(async () => {
      try {
        const matchedLocations = await searchSingaporeLocations(searchQuery, { limit: 1 });
        const firstMatchedLocation = matchedLocations[0];
        if (!firstMatchedLocation || isCancelled) {
          return;
        }

        const targetKey = `${firstMatchedLocation.lat.toFixed(5)},${firstMatchedLocation.lng.toFixed(5)}:${searchQuery.toLowerCase()}`;
        if (lastBrowseAdTargetRef.current === targetKey) {
          return;
        }

        lastBrowseAdTargetRef.current = targetKey;

        persistAdTargetLocation({
          lat: firstMatchedLocation.lat,
          lng: firstMatchedLocation.lng,
          label: firstMatchedLocation.label || searchQuery,
          source: 'browse-search',
        });
      } catch {
        // Silent fail so filtering still works even if external geocode is unavailable.
      }
    }, 300);

    return () => {
      isCancelled = true;
      window.clearTimeout(timeoutId);
    };
  }, [query]);

  useEffect(() => {
    if (!userLocation) {
      return;
    }

    // Keep nearby targeting active only when not in explicit search mode.
    if (query.trim().length >= 2) {
      return;
    }

    const nearbyKey = `${userLocation.lat.toFixed(5)},${userLocation.lng.toFixed(5)}`;
    if (lastNearbyAdTargetRef.current === nearbyKey) {
      return;
    }

    lastNearbyAdTargetRef.current = nearbyKey;

    persistAdTargetLocation({
      lat: userLocation.lat,
      lng: userLocation.lng,
      label: 'Nearby location',
      source: 'browse-nearby',
    });
  }, [query, userLocation]);


  const handleLocateMe = () => {
    if (!navigator.geolocation) {
      setLocationError('Geolocation is not supported by your browser.');
      return;
    }
    setIsLocating(true);
    setLocationError('');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setUserLocation({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        setIsLocating(false);
      },
      (geoError) => {
        setLocationError(geoError.message || 'Unable to access your current location.');
        setIsLocating(false);
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 },
    );
  };

  const resetFilters = () => {
    setQuery('');
    setDistanceFilter('ALL');
    setAvailabilityFilter('ALL');
  };

  const activeFilterCount = [
    distanceFilter !== 'ALL',
    availabilityFilter !== 'ALL',
  ].filter(Boolean).length;

  return (
    <section className="py-4">
      <PageHeader
        title="Browse Carparks"
        subtitle="Find nearby carparks or browse the full Singapore directory."
        actions={(
          <span className="badge text-bg-light border">
            Updated: {formatLastUpdated(data.lastUpdated)}
          </span>
        )}
        className="mb-3"
      />

      {error && (
        <div className="alert alert-danger" role="alert">
          <strong>Error:</strong> {error}
        </div>
      )}

      <div className="bg-white pb-2 mb-3">
        <div className="d-flex align-items-center gap-2 mb-4">
          <div className="flex-grow-1">
            <PlacesSearchBar
              value={query}
              onChange={setQuery}
              onLocationSelected={handleBrowseLocationSelected}
              placeholder="Search by place, name, address, or area"
              source="browse-search"
              disabled={loading}
              inputClassName="form-control form-control-sm rounded-3 pe-5"
            />
          </div>
          <button
            type="button"
            className="btn btn-sm btn-outline-secondary position-relative flex-shrink-0"
            onClick={() => setFiltersOpen(true)}
          >
            <i className="bi bi-funnel me-1" />
            Filters
            {activeFilterCount > 0 && (
              <span className="badge text-bg-primary ms-2">{activeFilterCount}</span>
            )}
          </button>
        </div>

        <ul className="nav nav-pills gap-2" role="tablist">
          <li className="nav-item">
            <button
              type="button"
              className={`nav-link small ${tab === 'nearby' ? 'active' : ''}`}
              style={{ padding: '4px 12px' }}
              onClick={() => setTab('nearby')}
            >
              Nearby
            </button>
          </li>
          <li className="nav-item">
            <button
              type="button"
              className={`nav-link small ${tab === 'az' ? 'active' : ''}`}
              style={{ padding: '4px 12px' }}
              onClick={() => setTab('az')}
            >
              All A–Z
            </button>
          </li>
        </ul>
      </div>

      {loading ? (
        <div className="text-center py-5">
          <div className="spinner-border text-primary" role="status">
            <span className="visually-hidden">Loading...</span>
          </div>
        </div>
      ) : tab === 'nearby' ? (
        <NearbyTab
          filteredItems={filteredItems}
          userLocation={userLocation}
          isLocating={isLocating}
          locationError={locationError}
          onLocateMe={handleLocateMe}
          distanceFilter={distanceFilter}
        />
      ) : (
        <AzTab
          filteredItems={filteredItems}
          isDesktop={isDesktop}
          sortBy={sortBy}
          sortDir={sortDir}
          onSortChange={(nextSortBy) => {
            if (nextSortBy === sortBy) {
              setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
            } else {
              setSortBy(nextSortBy);
              setSortDir('asc');
            }
          }}
        />
      )}

      {/* Filter offcanvas */}
      <FilterOffcanvas
        open={filtersOpen}
        onClose={() => setFiltersOpen(false)}
        distanceFilter={distanceFilter}
        setDistanceFilter={setDistanceFilter}
        availabilityFilter={availabilityFilter}
        setAvailabilityFilter={setAvailabilityFilter}
        onReset={resetFilters}
      />

    </section>
  );
}

function NearbyTab({
  filteredItems,
  userLocation,
  isLocating,
  locationError,
  onLocateMe,
  distanceFilter,
}) {
  const sortedByDistance = useMemo(() => {
    if (!userLocation) return [];

    const maxKm = distanceFilter === 'ALL' ? Infinity : Number(distanceFilter);

    return filteredItems
      .map((item) => {
        const lat = toFiniteNumber(item.latitude);
        const lng = toFiniteNumber(item.longitude);
        if (lat == null || lng == null) return null;
        const distanceKm = calculateDistanceKm(userLocation, { lat, lng });
        if (Number.isFinite(maxKm) && distanceKm > maxKm) return null;
        return { ...item, distanceKm };
      })
      .filter(Boolean)
      .sort((a, b) => a.distanceKm - b.distanceKm);
  }, [filteredItems, userLocation, distanceFilter]);

  if (!userLocation) {
    return (
      <div className="card shadow-sm text-center">
        <div className="card-body py-5">
          <i className="bi bi-geo-alt-fill display-4 text-primary mb-3 d-block" />
          <h2 className="h5">Find carparks near you</h2>
          <p className="text-muted mb-4">
            Allow location access to see the closest carparks ranked by distance.
          </p>
          <button
            type="button"
            className="btn btn-primary"
            onClick={onLocateMe}
            disabled={isLocating}
          >
            {isLocating ? 'Locating...' : 'Use My Location'}
          </button>
          {locationError && (
            <div className="alert alert-warning mt-3 mb-0 text-start">
              {locationError}
              <div className="mt-2">
                <button type="button" className="btn btn-sm btn-outline-warning" onClick={onLocateMe}>
                  Try again
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }

  if (sortedByDistance.length === 0) {
    return (
      <div className="text-center text-muted py-5">
        No carparks match the current filters.
      </div>
    );
  }

  const visible = sortedByDistance.slice(0, NEARBY_MAX_CARDS);

  return (
    <div className="row row-cols-1 row-cols-md-2 row-cols-lg-4 g-3">
      {visible.map((item) => (
        <div className="col" key={`${item.source}-${item.code}`}>
          <NearbyCard item={item} />
        </div>
      ))}
    </div>
  );
}

function NearbyCard({ item }) {
  const { lots } = getCarAvailability(item);
  const { color, label } = getAvailabilityTier(item);
  const dotClass = `bg-${color}`;
  const availabilityLabel = typeof lots === 'number' ? `${label} - ${lots}` : label;
  const isInactive = Boolean(item?.inactive);

  return (
    <div className={`card h-100 shadow-sm ${isInactive ? 'border-warning' : ''}`} style={isInactive ? { opacity: 0.85 } : undefined}>
      <div className="card-body d-flex flex-column">
        <div className="mb-3" style={{ minHeight: '4.5em' }}>
          <h3
            className="h6 fw-bold mb-1"
            style={{
              display: '-webkit-box',
              WebkitLineClamp: 2,
              WebkitBoxOrient: 'vertical',
              overflow: 'hidden',
              lineHeight: '1.4',
            }}
          >
            {item.title}
          </h3>
          <p className="small text-muted mb-0">{formatDistance(item.distanceKm)}</p>
        </div>

        {isInactive ? (
          <div className="mb-3">
            <span className="badge text-bg-warning">
              <i className="bi bi-exclamation-triangle me-1" />
              Inactive{item.inactiveReason ? ` · ${item.inactiveReason}` : ''}
            </span>
          </div>
        ) : (
          <div className="d-flex align-items-center gap-2 mb-3">
            <span
              className={`rounded-circle flex-shrink-0 ${dotClass}`}
              style={{ width: 10, height: 10 }}
              aria-hidden="true"
            />
            <span className="small">{availabilityLabel}</span>
          </div>
        )}

        <div className="mt-auto">
          <Link
            className="btn btn-primary w-100"
            to={`/carparks/${encodeURIComponent(item.source)}/${encodeURIComponent(item.code)}`}
          >
            View Details
          </Link>
        </div>
      </div>
    </div>
  );
}

function AzTab({
  filteredItems,
  isDesktop,
  sortBy,
  sortDir,
  onSortChange,
}) {
  const sortedItems = useMemo(() => {
    const dir = sortDir === 'desc' ? -1 : 1;
    const byKey = (it) => {
      if (sortBy === 'availability') {
        const v = getCarAvailability(it).lots;
        return typeof v === 'number' ? v : -1;
      }
      return String(it.title || '');
    };

    // Hide carparks that explicitly have 0 car lots (motorcycle/heavy-only
    // facilities). Unknown totals are kept since they may still have car lots.
    const carparkItems = filteredItems.filter((it) => it.totalCarLots !== 0);

    return [...carparkItems].sort((a, b) => {
      const av = byKey(a);
      const bv = byKey(b);
      if (typeof av === 'number' && typeof bv === 'number') {
        return (av - bv) * dir;
      }
      return String(av).localeCompare(String(bv)) * dir;
    });
  }, [filteredItems, sortBy, sortDir]);

  if (sortedItems.length === 0) {
    return (
      <div className="text-center text-muted py-5">
        No carparks match the current filters.
      </div>
    );
  }

  return (
    <AzTable
      items={sortedItems}
      sortBy={sortBy}
      sortDir={sortDir}
      onSortChange={onSortChange}
      isDesktop={isDesktop}
    />
  );
}

function AzTable({ items, sortBy, sortDir, onSortChange, isDesktop }) {
  const navigate = useNavigate();
  // Keep the rail visible for both title and availability sorts so the user
  // always has a way to jump by letter. In-body letter section separators only
  // render when items are actually alphabetized ascending.
  const railEnabled = sortBy === 'title' || sortBy === 'availability';
  const letterSectionsInBody = sortBy === 'title' && sortDir === 'asc';

  const containerRef = useRef(null);
  // Ref rather than state: we only need to survive across the re-render
  // triggered by onSortChange. Using state here would trip the
  // react-hooks/set-state-in-effect lint rule.
  const pendingLetterRef = useRef(null);

  // Progressive render: show the first chunk immediately, then fill in the
  // rest in idle-time batches. Keeps the page responsive with ~2000 rows.
  const [renderCount, setRenderCount] = useState(
    () => Math.min(INITIAL_RENDER_COUNT, items.length),
  );

  // Reset render count whenever the list changes (new filter/sort/data).
  useEffect(() => {
    setRenderCount(Math.min(INITIAL_RENDER_COUNT, items.length));
  }, [items]);

  // Schedule more rows until we've rendered everything.
  useEffect(() => {
    if (renderCount >= items.length) return undefined;
    let cancelled = false;
    const bump = () => {
      if (cancelled) return;
      setRenderCount((c) => Math.min(c + RENDER_BATCH_SIZE, items.length));
    };
    const handle = typeof window.requestIdleCallback === 'function'
      ? window.requestIdleCallback(bump, { timeout: 200 })
      : window.setTimeout(bump, 16);
    return () => {
      cancelled = true;
      if (typeof window.cancelIdleCallback === 'function' && typeof handle === 'number') {
        try { window.cancelIdleCallback(handle); } catch { /* noop */ }
      } else {
        window.clearTimeout(handle);
      }
    };
  }, [renderCount, items.length]);

  // When the rail is clicked under a non-alphabetical sort (or before the
  // target letter has been rendered yet), we remember the target and scroll
  // once the alphabetized items are actually on screen.
  useEffect(() => {
    if (!pendingLetterRef.current || !letterSectionsInBody) return;
    const target = containerRef.current?.querySelector(`[data-letter-anchor="${pendingLetterRef.current}"]`);
    if (target) {
      target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      pendingLetterRef.current = null;
    }
  }, [letterSectionsInBody, renderCount]);

  const lettersPresent = useMemo(() => {
    if (!railEnabled) return new Set();
    const s = new Set();
    items.forEach((it) => s.add(getFirstLetter(it.title)));
    return s;
  }, [items, railEnabled]);

  const scrollToLetter = (letter) => {
    if (!letterSectionsInBody) {
      // Sorted by something else (e.g. availability). Flip back to title-asc
      // and defer the scroll until the table re-renders in alphabetical order.
      pendingLetterRef.current = letter;
      // Calling onSortChange('title') either switches columns (resets to asc)
      // or toggles title-desc back to title-asc.
      onSortChange('title');
      return;
    }
    const target = containerRef.current?.querySelector(`[data-letter-anchor="${letter}"]`);
    if (target) {
      target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }
    // Anchor isn't rendered yet — force full render and scroll once mounted.
    pendingLetterRef.current = letter;
    setRenderCount(items.length);
  };

  const goToDetails = (item) => {
    navigate(`/carparks/${encodeURIComponent(item.source)}/${encodeURIComponent(item.code)}`);
  };

  // Build rows with letter-section separators. Only walk up to renderCount
  // so the first paint happens quickly; the rest are added in idle batches.
  const itemsToRender = items.slice(0, renderCount);
  let lastLetter = null;
  const renderedRows = [];
  itemsToRender.forEach((item, idx) => {
    const letter = getFirstLetter(item.title);
    if (letterSectionsInBody && letter !== lastLetter) {
      renderedRows.push(
        <tr key={`letter-${letter}-${idx}`} className="table-light">
          <td colSpan={3} className="fw-bold py-1" data-letter-anchor={letter}>
            {letter}
          </td>
        </tr>,
      );
      lastLetter = letter;
    }
    renderedRows.push(
      <tr
        key={`${item.source}-${item.code}-${idx}`}
        style={{ cursor: 'pointer' }}
        onClick={() => goToDetails(item)}
      >
        <td className="text-truncate">
          <span className="fw-semibold">{item.title}</span>
        </td>
        <td>
          {item.inactive ? (
            <span
              className="badge text-bg-warning"
              title={item.inactiveReason || 'Inactive'}
            >
              <i className="bi bi-exclamation-triangle me-1" />
              {item.inactiveReason || 'Inactive'}
            </span>
          ) : (
            <span className={`badge ${carAvailabilityBadgeClass(item)}`}>
              {formatCarLotsCompact(item)}
            </span>
          )}
        </td>
        <td className="text-end text-muted">
          <i className="bi bi-chevron-right" />
        </td>
      </tr>,
    );
  });

  const renderSortHeader = (label, key) => {
    const isActive = sortBy === key;
    const icon = isActive
      ? (sortDir === 'asc' ? 'bi-caret-up-fill' : 'bi-caret-down-fill')
      : 'bi-caret-up';
    return (
      <button
        type="button"
        className="btn btn-link p-0 text-decoration-none fw-semibold text-dark text-start"
        style={{ whiteSpace: 'normal', lineHeight: 1.2 }}
        onClick={() => onSortChange(key)}
      >
        {label} <i className={`bi ${icon} small`} />
      </button>
    );
  };

  // Bootstrap's default `<th>` padding (0.5rem each side) eats column width
  // on narrow screens and forces the header text to overflow into the next
  // column. Tighten it just on mobile.
  const HEADER_CELL_STYLE = isDesktop
    ? COLUMN_HEADER_STYLE
    : { ...COLUMN_HEADER_STYLE, padding: '0.5rem 0.35rem' };

  // Column widths: wider on desktop, compact on mobile so the table fits
  // narrow screens without horizontal scrolling. We bumped mobile availability
  // to 96px so badges like "Many - 127" don't get clipped.
  const colWidths = isDesktop
    ? { availability: 240, chevron: 48 }
    : { availability: 96, chevron: 28 };

  // The mobile alphabet rail now lives inside the card as a flex column, so
  // there's no overlap with table content — no padding hack needed.
  const scrollStyle = TABLE_SCROLL_STYLE;
  const MOBILE_RAIL_WIDTH = 28;

  return (
    <div className="card shadow-sm position-relative" ref={containerRef}>
      {railEnabled && isDesktop && (
        <div
          className="py-2 bg-white"
          style={{ borderBottom: '1px solid var(--bs-border-color, #dee2e6)' }}
        >
          <div className="d-flex flex-wrap justify-content-center gap-1">
            {ALPHABET.map((L) => {
              const enabled = lettersPresent.has(L);
              return (
                <button
                  key={L}
                  type="button"
                  onClick={() => enabled && scrollToLetter(L)}
                  className={`btn btn-sm ${enabled ? 'btn-outline-primary' : 'btn-outline-secondary'}`}
                  style={{
                    minWidth: 32,
                    padding: '2px 6px',
                    fontWeight: enabled ? 600 : 400,
                    opacity: enabled ? 1 : 0.4,
                    cursor: enabled ? 'pointer' : 'default',
                  }}
                  disabled={!enabled}
                  tabIndex={enabled ? 0 : -1}
                  title={enabled ? `Jump to ${L}` : `No carparks starting with ${L}`}
                >
                  {L}
                </button>
              );
            })}
          </div>
        </div>
      )}

      <div className="d-flex" style={{ alignItems: 'stretch' }}>
        <div className="table-responsive flex-grow-1" style={{ ...scrollStyle, minWidth: 0 }}>
          <table className="table table-hover align-middle mb-0" style={{ tableLayout: 'fixed' }}>
            <colgroup>
              <col />
              <col style={{ width: `${colWidths.availability}px` }} />
              <col style={{ width: `${colWidths.chevron}px` }} />
            </colgroup>
            <thead className="table-light">
              <tr>
                <th style={HEADER_CELL_STYLE}>{renderSortHeader('Carpark', 'title')}</th>
                <th style={HEADER_CELL_STYLE}>{renderSortHeader(isDesktop ? 'Availability' : 'Lots', 'availability')}</th>
                <th style={HEADER_CELL_STYLE} />
              </tr>
            </thead>
            <tbody>{renderedRows}</tbody>
          </table>
        </div>

        {railEnabled && !isDesktop && (
          <div
            className="d-flex flex-column align-items-center bg-white border-start"
            style={{
              flex: `0 0 ${MOBILE_RAIL_WIDTH}px`,
              width: MOBILE_RAIL_WIDTH,
              fontSize: 10,
              lineHeight: 1.1,
              userSelect: 'none',
              paddingTop: 4,
              paddingBottom: 4,
              position: 'sticky',
              top: 0,
              alignSelf: 'flex-start',
              maxHeight: '100vh',
              overflowY: 'auto',
            }}
          >
            {ALPHABET.map((L) => {
              const enabled = lettersPresent.has(L);
              return (
                <button
                  key={L}
                  type="button"
                  onClick={() => enabled && scrollToLetter(L)}
                  className="btn btn-link p-0 border-0"
                  style={{
                    color: enabled ? '#0d6efd' : '#c0c0c0',
                    fontWeight: enabled ? 600 : 400,
                    textDecoration: 'none',
                    cursor: enabled ? 'pointer' : 'default',
                    minWidth: 16,
                  }}
                  disabled={!enabled}
                  tabIndex={enabled ? 0 : -1}
                >
                  {L}
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

function FilterOffcanvas({
  open,
  onClose,
  distanceFilter,
  setDistanceFilter,
  availabilityFilter,
  setAvailabilityFilter,
  onReset,
}) {
  return (
    <>
      <div
        className={`offcanvas offcanvas-end ${open ? 'show' : ''}`}
        tabIndex="-1"
        style={{ visibility: open ? 'visible' : 'hidden' }}
      >
        <div className="offcanvas-header">
          <h5 className="offcanvas-title">Filters</h5>
          <button type="button" className="btn-close" onClick={onClose} aria-label="Close" />
        </div>
        <div className="offcanvas-body">
          <div className="mb-3">
            <label className="form-label">Distance</label>
            <select
              className="form-select"
              value={distanceFilter}
              onChange={(e) => setDistanceFilter(e.target.value)}
            >
              <option value="ALL">Any distance</option>
              <option value="1">Within 1 km</option>
              <option value="2">Within 2 km</option>
              <option value="5">Within 5 km</option>
            </select>
            <div className="form-text">Applies to the Nearby tab when location is granted.</div>
          </div>

          <div className="mb-3">
            <label className="form-label">Availability</label>
            <select
              className="form-select"
              value={availabilityFilter}
              onChange={(e) => setAvailabilityFilter(e.target.value)}
            >
              <option value="ALL">Any</option>
              <option value="few">Few Lots (1–10)</option>
              <option value="limited">Limited Lots (11–29)</option>
              <option value="many">Many Lots (30+)</option>
            </select>
          </div>

          <div className="d-flex gap-2">
            <button type="button" className="btn btn-outline-secondary flex-fill" onClick={onReset}>
              Reset
            </button>
            <button type="button" className="btn btn-primary flex-fill" onClick={onClose}>
              Done
            </button>
          </div>
        </div>
      </div>
      {open && (
        <div
          className="offcanvas-backdrop fade show"
          onClick={onClose}
          aria-hidden="true"
        />
      )}
    </>
  );
}

export default BrowsePage;
