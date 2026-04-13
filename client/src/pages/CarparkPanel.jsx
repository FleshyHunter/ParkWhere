import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import userService from '../services/userService';
import reviewService from '../services/reviewService';
import ReviewList from '../components/Reviews/ReviewList';
import ReviewForm from '../components/Reviews/ReviewForm';
import authTokenStore from '../services/authTokenStore';

function toFiniteNumber(value) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function calculateDistanceInKm(from, to) {
  const earthRadiusKm = 6371;
  const toRadians = (degrees) => (degrees * Math.PI) / 180;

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
  if (distanceKm < 1) {
    return `${Math.round(distanceKm * 1000)} m`;
  }

  return `${distanceKm.toFixed(2)} km`;
}

function CarparkPanel() {
  const [ltaData, setLtaData] = useState({ lastUpdated: null, items: [] });
  const [hdbData, setHdbData] = useState({ lastUpdated: null, items: [] });
  const [ratesData, setRatesData] = useState({ lastUpdated: null, items: [] });
  const [uraDbData, setUraDbData] = useState({ lastUpdated: null, items: [] });
  const [query, setQuery] = useState('');
  const [active, setActive] = useState('lta');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [userLocation, setUserLocation] = useState(null);
  const [locationError, setLocationError] = useState('');
  const [isLocating, setIsLocating] = useState(false);
  const mapContainerRef = useRef(null);
  const mapRef = useRef(null);
  const markerLayerRef = useRef(null);

  // Reviews modal state
  const [reviewsTarget, setReviewsTarget] = useState(null); // { carparkId, carparkSource, carparkName }
  const [reviewsData, setReviewsData] = useState(null);
  const [reviewsLoading, setReviewsLoading] = useState(false);
  const [reviewsError, setReviewsError] = useState('');
  const [editingReview, setEditingReview] = useState(null);
  const currentUserId = authTokenStore.getAuthUserId();

  const loadReviews = useCallback(async (target) => {
    if (!target) return;
    setReviewsLoading(true);
    setReviewsError('');
    try {
      const data = await reviewService.listForCarpark(target);
      setReviewsData(data);
    } catch (err) {
      setReviewsError(err.message);
    } finally {
      setReviewsLoading(false);
    }
  }, []);

  useEffect(() => {
    // Always clear stale state when the target changes (open, close, or switch carpark)
    // so reviews from carpark A never flash while loading carpark B.
    setReviewsData(null);
    setReviewsError('');
    setEditingReview(null);

    if (reviewsTarget) {
      loadReviews(reviewsTarget);
    }
  }, [reviewsTarget, loadReviews]);

  const openReviews = (target) => setReviewsTarget(target);
  const closeReviews = () => setReviewsTarget(null);

  const handleReviewSaved = async () => {
    setEditingReview(null);
    await loadReviews(reviewsTarget);
  };

  const handleReviewDelete = async (review) => {
    if (!window.confirm('Delete your review?')) return;
    try {
      await reviewService.remove(review._id);
      await loadReviews(reviewsTarget);
    } catch (err) {
      setReviewsError(err.message);
    }
  };

  const filteredLta = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) {
      return ltaData.items;
    }

    return ltaData.items.filter((item) => {
      const area = String(item.Area || '').toLowerCase();
      const carparkNo = String(item.CarParkID || item.carparkNo || '').toLowerCase();
      return area.includes(q) || carparkNo.includes(q);
    });
  }, [ltaData.items, query]);

  const filteredHdb = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) {
      return hdbData.items;
    }

    return hdbData.items.filter((item) => {
      const parkNo = String(item.car_park_no || '').toLowerCase();
      const address = String(item.address || '').toLowerCase();
      return parkNo.includes(q) || address.includes(q);
    });
  }, [hdbData.items, query]);

  const filteredRates = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) {
      return ratesData.items;
    }

    return ratesData.items.filter((item) => {
      const carpark = String(item.carpark || '').toLowerCase();
      return carpark.includes(q);
    });
  }, [ratesData.items, query]);

  const filteredUraDb = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) {
      return uraDbData.items;
    }

    return uraDbData.items.filter((item) => {
      const ppCode = String(item.ppCode || '').toLowerCase();
      const name = String(item.development || '').toLowerCase();
      return ppCode.includes(q) || name.includes(q);
    });
  }, [uraDbData.items, query]);

  const ltaMapPoints = useMemo(() => {
    return ltaData.items
      .map((item, index) => {
        const lat = toFiniteNumber(item.Latitude);
        const lng = toFiniteNumber(item.Longitude);

        if (lat === null || lng === null) {
          return null;
        }

        const id = String(item.CarParkID || item.carparkNo || `LTA-${index}`);
        const name = String(item.Development || item.Area || id);

        return {
          id,
          source: 'LTA',
          name,
          lat,
          lng,
          availability: item.AvailLots ?? item.LotsAvailable ?? null,
        };
      })
      .filter(Boolean);
  }, [ltaData.items]);

  const uraMapPoints = useMemo(() => {
    return uraData.items
      .map((item, index) => {
        const lat = toFiniteNumber(item.latitude);
        const lng = toFiniteNumber(item.longitude);

        if (lat === null || lng === null) {
          return null;
        }

        const id = String(item.ppCode || item.PPCode || `URA-${index}`);
        const name = String(item.development || item.name || id);

        return {
          id,
          source: 'URA',
          name,
          lat,
          lng,
          availability: item.noCar ?? null,
        };
      })
      .filter(Boolean);
  }, [uraData.items]);

  const allMapPoints = useMemo(() => {
    return [...ltaMapPoints, ...uraMapPoints];
  }, [ltaMapPoints, uraMapPoints]);

  const nearestCarparks = useMemo(() => {
    if (!userLocation) {
      return [];
    }

    return allMapPoints
      .map((point) => ({
        ...point,
        distanceKm: calculateDistanceInKm(userLocation, point),
      }))
      .sort((a, b) => a.distanceKm - b.distanceKm)
      .slice(0, 8);
  }, [allMapPoints, userLocation]);

  const loadLta = async () => {
    setLoading(true);
    setError('');
    try {
      const data = await userService.getLTALiveCarparkAvailability();
      setLtaData({
        lastUpdated: data?.lastUpdated || null,
        items: Array.isArray(data?.items) ? data.items : [],
      });
      setActive('lta');
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const loadHdb = async () => {
    setLoading(true);
    setError('');
    try {
      const data = await userService.getHDBCarparkInformation();
      setHdbData({
        lastUpdated: data?.lastUpdated || null,
        items: Array.isArray(data?.items) ? data.items : [],
      });
      setActive('hdb');
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const loadRates = async () => {
    setLoading(true);
    setError('');
    try {
      const data = await userService.getCarparkRates();
      setRatesData({
        lastUpdated: data?.lastUpdated || null,
        items: Array.isArray(data?.items) ? data.items : [],
      });
      setActive('rates');
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const loadUraDb = async () => {
    setLoading(true);
    setError('');
    try {
      const data = await userService.getURAParkingPlacesDB();
      setUraDbData({
        lastUpdated: data?.lastUpdated || null,
        items: Array.isArray(data?.items) ? data.items : [],
      });
      setActive('uradb');
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleLocateUser = () => {
    if (!navigator.geolocation) {
      setLocationError('Geolocation is not supported by this browser.');
      return;
    }

    setIsLocating(true);
    setLocationError('');

    navigator.geolocation.getCurrentPosition(
      (position) => {
        setUserLocation({
          lat: position.coords.latitude,
          lng: position.coords.longitude,
        });
        setIsLocating(false);
      },
      (geoError) => {
        setLocationError(geoError.message || 'Unable to fetch your location.');
        setIsLocating(false);
      },
      {
        enableHighAccuracy: true,
        timeout: 10000,
        maximumAge: 60000,
      },
    );
  };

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
    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
      markerLayerRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!mapRef.current || !markerLayerRef.current) {
      return;
    }

    const markers = markerLayerRef.current;
    markers.clearLayers();

    const bounds = [];

    if (userLocation) {
      L.circleMarker([userLocation.lat, userLocation.lng], {
        radius: 8,
        color: '#fd7e14',
        fillColor: '#fd7e14',
        fillOpacity: 0.9,
      })
        .bindPopup('You are here')
        .addTo(markers);

      bounds.push([userLocation.lat, userLocation.lng]);
    }

    nearestCarparks.forEach((carpark) => {
      const markerColor = carpark.source === 'LTA' ? '#0d6efd' : '#198754';

      L.circleMarker([carpark.lat, carpark.lng], {
        radius: 7,
        color: markerColor,
        fillColor: markerColor,
        fillOpacity: 0.8,
      })
        .bindPopup(
          `<strong>${carpark.name}</strong><br/>${carpark.source} ${carpark.id}<br/>${formatDistance(carpark.distanceKm)} away`,
        )
        .addTo(markers);

      bounds.push([carpark.lat, carpark.lng]);
    });

    if (bounds.length > 0) {
      mapRef.current.fitBounds(bounds, {
        padding: [28, 28],
        maxZoom: 15,
      });
    }
  }, [nearestCarparks, userLocation]);

  return (
    <div className="container py-4">
      <div className="d-flex flex-column flex-md-row justify-content-between align-items-start align-items-md-center gap-3 mb-4">
        <div>
          <h1 className="mb-1">Carpark APIs</h1>
          <p className="text-muted mb-0">Query live and static carpark datasets from server cache and database.</p>
        </div>
        <div className="d-flex flex-wrap gap-2">
          <button className="btn btn-primary" onClick={loadLta} disabled={loading}>
            <i className="bi bi-lightning-charge-fill me-2"></i>
            Load LTA Live
          </button>
          <button className="btn btn-outline-secondary" onClick={loadHdb} disabled={loading}>
            <i className="bi bi-database me-2"></i>
            Load HDB Data
          </button>
          <button className="btn btn-outline-secondary" onClick={loadRates} disabled={loading}>
            <i className="bi bi-currency-dollar me-2"></i>
            Load Rates Data
          </button>
          <button className="btn btn-outline-secondary" onClick={loadUraDb} disabled={loading}>
            <i className="bi bi-database me-2"></i>
            Load URA Data
          </button>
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
            <div className="col-12 col-lg-6">
              <label className="form-label">Search</label>
              <input
                className="form-control"
                placeholder="Search by area / code / name"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </div>
            <div className="col-12 col-lg-6 d-flex flex-wrap gap-2">
              <button
                type="button"
                className={`btn ${active === 'lta' ? 'btn-dark' : 'btn-outline-dark'}`}
                onClick={() => setActive('lta')}
              >
                LTA ({ltaData.items.length})
              </button>
              <button
                type="button"
                className={`btn ${active === 'hdb' ? 'btn-dark' : 'btn-outline-dark'}`}
                onClick={() => setActive('hdb')}
              >
                HDB ({hdbData.items.length})
              </button>
              <button
                type="button"
                className={`btn ${active === 'rates' ? 'btn-dark' : 'btn-outline-dark'}`}
                onClick={() => setActive('rates')}
              >
                Rates ({ratesData.items.length})
              </button>
              <button
                type="button"
                className={`btn ${active === 'uradb' ? 'btn-dark' : 'btn-outline-dark'}`}
                onClick={() => setActive('uradb')}
              >
                URA DB ({uraDbData.items.length})
              </button>
            </div>
          </div>
        </div>
      </div>

      <div className="card shadow-sm mb-4">
        <div className="card-header bg-white d-flex flex-column flex-md-row justify-content-between align-items-start align-items-md-center gap-2">
          <div>
            <strong>Nearest Carparks Map</strong>
            <div className="text-muted small">Plots your current location and up to 8 closest carparks with coordinates.</div>
          </div>
          <button type="button" className="btn btn-outline-success" onClick={handleLocateUser} disabled={isLocating}>
            <i className="bi bi-geo-alt-fill me-2"></i>
            {isLocating ? 'Locating...' : 'Use My Current Location'}
          </button>
        </div>
        <div className="card-body">
          {locationError && (
            <div className="alert alert-danger py-2" role="alert">
              {locationError}
            </div>
          )}

          {!userLocation && (
            <div className="alert alert-info py-2" role="alert">
              Allow location access to see nearest carparks on the map.
            </div>
          )}

          {allMapPoints.length === 0 && (
            <div className="alert alert-warning py-2" role="alert">
              Load LTA and/or URA datasets first to populate map coordinates.
            </div>
          )}

          <div
            ref={mapContainerRef}
            className="border"
            style={{
              height: '360px',
              borderRadius: '12px',
              overflow: 'hidden',
            }}
          />

          {userLocation && nearestCarparks.length > 0 && (
            <div className="table-responsive mt-3">
              <table className="table table-sm table-hover align-middle mb-0">
                <thead className="table-light">
                  <tr>
                    <th>#</th>
                    <th>Carpark</th>
                    <th>Source</th>
                    <th>Distance</th>
                    <th>Lots</th>
                    <th>Reviews</th>
                  </tr>
                </thead>
                <tbody>
                  {nearestCarparks.map((carpark, index) => (
                    <tr key={`${carpark.source}-${carpark.id}-${index}`}>
                      <td>{index + 1}</td>
                      <td>{carpark.name}</td>
                      <td>
                        <span className={`badge ${carpark.source === 'LTA' ? 'text-bg-primary' : 'text-bg-success'}`}>
                          {carpark.source}
                        </span>
                      </td>
                      <td>{formatDistance(carpark.distanceKm)}</td>
                      <td>{carpark.availability ?? 'N/A'}</td>
                      <td>
                        <button
                          className="btn btn-sm btn-outline-primary"
                          onClick={() => openReviews({
                            carparkId: carpark.id,
                            carparkSource: carpark.source,
                            carparkName: carpark.name,
                          })}
                        >
                          <i className="bi bi-chat-dots me-1"></i>Reviews
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {loading && (
        <div className="text-center py-5">
          <div className="spinner-border text-primary" role="status">
            <span className="visually-hidden">Loading...</span>
          </div>
        </div>
      )}

      {!loading && active === 'lta' && (
        <div className="card shadow-sm">
          <div className="card-header bg-white d-flex justify-content-between align-items-center">
            <strong>LTA Live Carpark Availability</strong>
            <small className="text-muted">
              Last updated: {ltaData.lastUpdated ? new Date(ltaData.lastUpdated).toLocaleString() : 'N/A'}
            </small>
          </div>
          <div className="table-responsive">
            <table className="table table-striped table-hover mb-0 align-middle">
              <thead className="table-light">
                <tr>
                  <th>Carpark</th>
                  <th>Area</th>
                  <th>Lots Available</th>
                  <th>Total Lots</th>
                  <th>Lat</th>
                  <th>Lng</th>
                  <th>Reviews</th>
                </tr>
              </thead>
              <tbody>
                {filteredLta.map((item, idx) => {
                  const carparkId = item.CarParkID || item.carparkNo;
                  const carparkName = item.Development || item.Area || carparkId;
                  return (
                    <tr key={`${carparkId || idx}-${idx}`}>
                      <td>{carparkId || 'N/A'}</td>
                      <td>{item.Area || 'N/A'}</td>
                      <td>{item.AvailableLots ?? 'N/A'}</td>
                      <td>{item.LotType ? `${item.LotType}` : item.TotalLots ?? 'N/A'}</td>
                      <td>{item.Latitude ?? 'N/A'}</td>
                      <td>{item.Longitude ?? 'N/A'}</td>
                      <td>
                        <button
                          className="btn btn-sm btn-outline-primary"
                          disabled={!carparkId}
                          onClick={() => openReviews({ carparkId: String(carparkId), carparkSource: 'LTA', carparkName: String(carparkName || '') })}
                        >
                          <i className="bi bi-chat-dots me-1"></i>Reviews
                        </button>
                      </td>
                    </tr>
                  );
                })}
                {filteredLta.length === 0 && (
                  <tr>
                    <td colSpan="7" className="text-center text-muted py-4">No LTA records found.</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {!loading && active === 'hdb' && (
        <div className="card shadow-sm">
          <div className="card-header bg-white d-flex justify-content-between align-items-center">
            <strong>HDB Carpark Information</strong>
            <small className="text-muted">
              Last updated: {hdbData.lastUpdated ? new Date(hdbData.lastUpdated).toLocaleString() : 'N/A'}
            </small>
          </div>
          <div className="table-responsive">
            <table className="table table-striped table-hover mb-0 align-middle">
              <thead className="table-light">
                <tr>
                  <th>Car Park No</th>
                  <th>Address</th>
                  <th>Type</th>
                  <th>Parking System</th>
                  <th>X Coord</th>
                  <th>Y Coord</th>
                  <th>Decks</th>
                </tr>
              </thead>
              <tbody>
                {filteredHdb.map((item, idx) => (
                  <tr key={`${item.car_park_no || idx}-${idx}`}>
                    <td>{item.car_park_no || 'N/A'}</td>
                    <td>{item.address || 'N/A'}</td>
                    <td>{item.car_park_type || 'N/A'}</td>
                    <td>{item.type_of_parking_system || 'N/A'}</td>
                    <td>{item.x_coord ?? 'N/A'}</td>
                    <td>{item.y_coord ?? 'N/A'}</td>
                    <td>{item.car_park_decks ?? 'N/A'}</td>
                  </tr>
                ))}
                {filteredHdb.length === 0 && (
                  <tr>
                    <td colSpan="7" className="text-center text-muted py-4">No HDB records found.</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {!loading && active === 'rates' && (
        <div className="card shadow-sm">
          <div className="card-header bg-white d-flex justify-content-between align-items-center">
            <strong>Carpark Rates</strong>
            <small className="text-muted">
              Last updated: {ratesData.lastUpdated ? new Date(ratesData.lastUpdated).toLocaleString() : 'N/A'}
            </small>
          </div>
          <div className="table-responsive">
            <table className="table table-striped table-hover mb-0 align-middle">
              <thead className="table-light">
                <tr>
                  <th>Carpark</th>
                  <th>Category</th>
                  <th>Weekdays Rate 1</th>
                  <th>Weekdays Rate 2</th>
                  <th>Saturday Rate</th>
                  <th>Sunday/PH Rate</th>
                </tr>
              </thead>
              <tbody>
                {filteredRates.map((item, idx) => (
                  <tr key={`${item.carpark || idx}-${idx}`}>
                    <td>{item.carpark || 'N/A'}</td>
                    <td>{item.category || 'N/A'}</td>
                    <td>{item.weekdays_rate_1 || 'N/A'}</td>
                    <td>{item.weekdays_rate_2 || 'N/A'}</td>
                    <td>{item.saturday_rate || 'N/A'}</td>
                    <td>{item.sunday_publicholiday_rate || 'N/A'}</td>
                  </tr>
                ))}
                {filteredRates.length === 0 && (
                  <tr>
                    <td colSpan="6" className="text-center text-muted py-4">No rate records found.</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {!loading && active === 'uradb' && (
        <div className="card shadow-sm">
          <div className="card-header bg-white d-flex justify-content-between align-items-center">
            <strong>URA Parking Places (Database)</strong>
            <small className="text-muted">
              Last updated: {uraDbData.lastUpdated ? new Date(uraDbData.lastUpdated).toLocaleString() : 'N/A'}
            </small>
          </div>
          <div className="table-responsive">
            <table className="table table-striped table-hover mb-0 align-middle">
              <thead className="table-light">
                <tr>
                  <th>PP Code</th>
                  <th>Development</th>
                  <th>Car Lots</th>
                  <th>Heavy Vehicle</th>
                  <th>Motorcycle</th>
                  <th>Latitude</th>
                  <th>Longitude</th>
                  <th>Reviews</th>
                </tr>
              </thead>
              <tbody>
                {filteredUraDb.map((item, idx) => (
                  <tr key={`${item.ppCode || idx}-${idx}`}>
                    <td>{item.ppCode || 'N/A'}</td>
                    <td>{item.development || 'N/A'}</td>
                    <td>{item.noCar ?? 'N/A'}</td>
                    <td>{item.noHeavyVehicle ?? 'N/A'}</td>
                    <td>{item.noMotorcycle ?? 'N/A'}</td>
                    <td>{item.latitude ?? 'N/A'}</td>
                    <td>{item.longitude ?? 'N/A'}</td>
                    <td>
                      <button
                        className="btn btn-sm btn-outline-primary"
                        disabled={!item.ppCode}
                        onClick={() => openReviews({ carparkId: String(item.ppCode), carparkSource: 'URA', carparkName: String(item.development || '') })}
                      >
                        <i className="bi bi-chat-dots me-1"></i>Reviews
                      </button>
                    </td>
                  </tr>
                ))}
                {filteredUraDb.length === 0 && (
                  <tr>
                    <td colSpan="8" className="text-center text-muted py-4">No URA DB records found.</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {reviewsTarget && (
        <div className="modal d-block bg-dark bg-opacity-50" onClick={closeReviews}>
          <div
            className="modal-dialog modal-dialog-centered modal-dialog-scrollable modal-lg"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="modal-content">
              <div className="modal-header">
                <h5 className="modal-title">
                  <i className="bi bi-chat-square-text me-2"></i>
                  Reviews — {reviewsTarget.carparkName || reviewsTarget.carparkId}
                  <span className="badge bg-secondary ms-2">{reviewsTarget.carparkSource}</span>
                </h5>
                <button type="button" className="btn-close" onClick={closeReviews}></button>
              </div>
              <div className="modal-body">
                {reviewsError && (
                  <div className="alert alert-danger py-2" role="alert">{reviewsError}</div>
                )}

                {currentUserId ? (
                  <ReviewForm
                    carparkId={reviewsTarget.carparkId}
                    carparkSource={reviewsTarget.carparkSource}
                    carparkName={reviewsTarget.carparkName}
                    editingReview={editingReview}
                    onSaved={handleReviewSaved}
                    onCancel={() => setEditingReview(null)}
                  />
                ) : (
                  <div className="alert alert-info py-2" role="alert">
                    <i className="bi bi-info-circle me-2"></i>
                    Log in to leave a review.
                  </div>
                )}

                {reviewsLoading ? (
                  <div className="text-center py-4">
                    <div className="spinner-border text-primary" role="status">
                      <span className="visually-hidden">Loading...</span>
                    </div>
                  </div>
                ) : (
                  <ReviewList
                    appReviews={reviewsData?.appReviews || []}
                    googleReviews={reviewsData?.googleReviews || []}
                    appAverageRating={reviewsData?.appAverageRating || null}
                    googlePlace={reviewsData?.googlePlace || null}
                    currentUserId={currentUserId}
                    onEdit={(r) => setEditingReview(r)}
                    onDelete={handleReviewDelete}
                  />
                )}
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-secondary" onClick={closeReviews}>
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default CarparkPanel;
