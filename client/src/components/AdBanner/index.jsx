import { useEffect, useMemo, useState } from 'react';
import adService from '../../services/adService';

const ROTATION_MS = 10000;
const FADE_MS = 450;
const ROTATION_POOL_LIMIT = 5;
const DISMISS_REAPPEAR_SECONDS = 30;
const DISMISS_REAPPEAR_MS = DISMISS_REAPPEAR_SECONDS * 1000;
const DISMISS_STORAGE_KEY = 'parkwhere-ad-dismiss-until';
const LOCATION_STORAGE_KEY = 'parkwhere-ad-target-location';
const LOCATION_EVENT_NAME = 'parkwhere:location-updated';
const TARGETED_SEARCH_SOURCES = new Set(['browse-search', 'search', 'browse-nearby']);

function readDismissedUntil() {
  if (typeof window === 'undefined') {
    return 0;
  }

  const rawValue = window.localStorage.getItem(DISMISS_STORAGE_KEY);
  const parsedValue = Number(rawValue);
  if (!Number.isFinite(parsedValue) || parsedValue <= Date.now()) {
    return 0;
  }

  return parsedValue;
}

function readStoredTargetLocation() {
  if (typeof window === 'undefined') {
    return null;
  }

  try {
    const rawValue = window.localStorage.getItem(LOCATION_STORAGE_KEY);
    if (!rawValue) {
      return null;
    }

    const parsed = JSON.parse(rawValue);
    const lat = Number(parsed?.lat);
    const lng = Number(parsed?.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
      return null;
    }

    const source = typeof parsed?.source === 'string' ? parsed.source : '';
    return { lat, lng, source };
  } catch {
    return null;
  }
}

function AdBanner() {
  const [ads, setAds] = useState([]);
  const [activeIndex, setActiveIndex] = useState(0);
  const [isVisible, setIsVisible] = useState(true);
  const [dismissedUntil, setDismissedUntil] = useState(readDismissedUntil);
  const [targetLocation, setTargetLocation] = useState(readStoredTargetLocation);

  const targetLat = targetLocation?.lat;
  const targetLng = targetLocation?.lng;
  const targetSource = targetLocation?.source || '';

  useEffect(() => {
    const handleLocationEvent = (event) => {
      const lat = Number(event?.detail?.lat);
      const lng = Number(event?.detail?.lng);
      const source = typeof event?.detail?.source === 'string' ? event.detail.source : '';
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
        return;
      }

      setTargetLocation({ lat, lng, source });
    };

    const handleStorageEvent = (event) => {
      if (event.key !== LOCATION_STORAGE_KEY) {
        return;
      }

      setTargetLocation(readStoredTargetLocation());
    };

    window.addEventListener(LOCATION_EVENT_NAME, handleLocationEvent);
    window.addEventListener('storage', handleStorageEvent);

    return () => {
      window.removeEventListener(LOCATION_EVENT_NAME, handleLocationEvent);
      window.removeEventListener('storage', handleStorageEvent);
    };
  }, []);

  useEffect(() => {
    let isMounted = true;

    const loadAds = async (coords = null) => {
      try {
        const items = await adService.getActiveAds({
          lat: coords?.lat,
          lng: coords?.lng,
          limit: ROTATION_POOL_LIMIT,
          targetedOnly: TARGETED_SEARCH_SOURCES.has(String(coords?.source || '').trim().toLowerCase()),
        });

        if (!isMounted) {
          return;
        }

        setAds(Array.isArray(items) ? items : []);
        setActiveIndex(0);
      } catch {
        if (isMounted) {
          setAds([]);
        }
      }
    };

    const refreshAds = () => {
      if (Number.isFinite(targetLat) && Number.isFinite(targetLng)) {
        void loadAds({ lat: targetLat, lng: targetLng, source: targetSource });
        return;
      }

      if (navigator.geolocation) {
        navigator.geolocation.getCurrentPosition(
          (position) => {
            void loadAds({
              lat: position.coords.latitude,
              lng: position.coords.longitude,
            });
          },
          () => {
            void loadAds();
          },
          {
            enableHighAccuracy: false,
            timeout: 5000,
            maximumAge: 300000,
          },
        );
      } else {
        void loadAds();
      }
    };

    refreshAds();

    const refreshTimer = setInterval(() => {
      refreshAds();
    }, 60000);

    return () => {
      isMounted = false;
      clearInterval(refreshTimer);
    };
  }, [targetLat, targetLng, targetSource]);

  useEffect(() => {
    if (ads.length <= 1) {
      return undefined;
    }

    const timer = setInterval(() => {
      setIsVisible(false);

      window.setTimeout(() => {
        setActiveIndex((prev) => (prev + 1) % ads.length);
        setIsVisible(true);
      }, FADE_MS);
    }, ROTATION_MS);

    return () => {
      clearInterval(timer);
    };
  }, [ads.length]);

  useEffect(() => {
    if (!dismissedUntil || dismissedUntil <= Date.now()) {
      if (typeof window !== 'undefined') {
        window.localStorage.removeItem(DISMISS_STORAGE_KEY);
      }

      return undefined;
    }

    if (typeof window !== 'undefined') {
      window.localStorage.setItem(DISMISS_STORAGE_KEY, String(dismissedUntil));
    }

    const remainingMs = dismissedUntil - Date.now();
    const timer = window.setTimeout(() => {
      setDismissedUntil(0);
    }, remainingMs);

    return () => {
      window.clearTimeout(timer);
    };
  }, [dismissedUntil]);

  const currentAd = useMemo(() => {
    if (!ads.length) {
      return null;
    }

    return ads[activeIndex] || ads[0] || null;
  }, [activeIndex, ads]);

  if (!currentAd) {
    return null;
  }

  if (dismissedUntil > Date.now()) {
    return null;
  }

  const handleCloseClick = (event) => {
    event.preventDefault();
    event.stopPropagation();
    setDismissedUntil(Date.now() + DISMISS_REAPPEAR_MS);
    setActiveIndex((prev) => (prev + 1) % Math.max(ads.length, 1));
  };

  return (
    <div
      className="position-fixed start-0 end-0"
      style={{
        bottom: 0,
        zIndex: 1080,
        pointerEvents: 'none',
      }}
    >
      <div className="container pb-2" style={{ pointerEvents: 'auto' }}>
        <a
          href={currentAd.targetUrl}
          target="_blank"
          rel="noreferrer"
          className="text-decoration-none d-block"
        >
          <div
            className="card border-0 shadow position-relative"
            style={{
              opacity: isVisible ? 1 : 0,
              transform: isVisible ? 'translateY(0)' : 'translateY(8px)',
              transition: `opacity ${FADE_MS}ms ease, transform ${FADE_MS}ms ease`,
            }}
          >
            <button
              type="button"
              className="btn-close position-absolute"
              aria-label={`Close ad (will reappear in ${DISMISS_REAPPEAR_SECONDS} seconds)`}
              style={{
                top: '8px',
                right: '8px',
                zIndex: 2,
                transform: 'scale(0.72)',
                transformOrigin: 'top right',
              }}
              onClick={handleCloseClick}
            ></button>
            <div
              className="card-body p-2 p-md-3 pe-4 pe-sm-5 d-flex align-items-center gap-2 gap-md-3 flex-wrap flex-sm-nowrap"
            >
              <img
                src={adService.resolveAdImageUrl(currentAd.imageUrl)}
                alt={currentAd.title}
                className="rounded"
                style={{
                  width: 'clamp(56px, 18vw, 72px)',
                  height: 'clamp(56px, 18vw, 72px)',
                  objectFit: 'cover',
                  flexShrink: 0,
                }}
              />
              <div className="min-w-0 flex-grow-1" style={{ flexBasis: '140px' }}>
                <div className="small text-muted">Sponsored</div>
                <div className="fw-semibold text-dark text-truncate">{currentAd.title}</div>
                <div className="small text-muted text-truncate">{currentAd.description || currentAd.targetLocationName || 'Discover local promotions near you.'}</div>
              </div>
              <span className="btn btn-sm btn-primary flex-shrink-0 ms-auto mt-2 mt-sm-0">{currentAd.ctaLabel || 'Learn More'}</span>
            </div>
          </div>
        </a>
      </div>
    </div>
  );
}

export default AdBanner;