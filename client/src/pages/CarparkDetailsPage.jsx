import { Link, useNavigate, useParams } from 'react-router-dom';
import { useCallback, useEffect, useMemo, useState } from 'react';
import * as bootstrap from 'bootstrap';
import userService from '../services/userService';
import reviewService from '../services/reviewService';
import ReviewList from '../components/Reviews/ReviewList';
import ReviewForm from '../components/Reviews/ReviewForm';
import authTokenStore from '../services/authTokenStore';

function formatLastUpdated(value) {
  if (!value) {
    return 'Live feed not loaded yet';
  }

  const timestamp = new Date(value);
  if (Number.isNaN(timestamp.getTime())) {
    return 'Unknown';
  }

  return timestamp.toLocaleString();
}

function formatValue(value) {
  if (value === null || value === undefined || value === '') {
    return 'N/A';
  }
  return String(value);
}

function formatAvailableLotValue(availableLots, totalLots) {
  if (availableLots !== null && availableLots !== undefined) {
    return String(availableLots);
  }
  if (totalLots !== null && totalLots !== undefined) {
    return 'Not available';
  }
  return 'N/A';
}

function formatTotalLotValue(totalLots, availableLots) {
  if (totalLots !== null && totalLots !== undefined) {
    return String(totalLots);
  }
  if (availableLots !== null && availableLots !== undefined) {
    return 'Unknown';
  }
  return 'N/A';
}

function toValidCoordinate(value) {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) {
    return null;
  }
  return parsed;
}

function createOsmEmbedUrl(latitude, longitude) {
  const delta = 0.0035;
  const left = longitude - delta;
  const right = longitude + delta;
  const top = latitude + delta;
  const bottom = latitude - delta;
  const bbox = `${left},${bottom},${right},${top}`;
  return `https://www.openstreetmap.org/export/embed.html?bbox=${encodeURIComponent(bbox)}&layer=mapnik&marker=${encodeURIComponent(`${latitude},${longitude}`)}`;
}

function toReviewSource(source) {
  return String(source || '').toUpperCase() === 'URA' ? 'URA' : 'LTA';
}

function CarparkDetailsPage() {
  const { source = '', code = '' } = useParams();
  const navigate = useNavigate();
  const normalizedSource = decodeURIComponent(source).toUpperCase();
  const normalizedCode = decodeURIComponent(code).toUpperCase();

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [lastUpdated, setLastUpdated] = useState(null);
  const [item, setItem] = useState(null);
  const [reviewsLoading, setReviewsLoading] = useState(false);
  const [reviewsError, setReviewsError] = useState('');
  const [reviewsData, setReviewsData] = useState(null);
  const [editingReview, setEditingReview] = useState(null);
  const [showReviewForm, setShowReviewForm] = useState(false);
  const currentUserId = authTokenStore.getAuthUserId();
  const [hasAuthSession, setHasAuthSession] = useState(() => authTokenStore.hasAuthSession());

  useEffect(() => {
    let isMounted = true;

    const loadDetails = async () => {
      setLoading(true);
      setError('');

      try {
        const response = await userService.getCarparkListings();
        const items = Array.isArray(response?.items) ? response.items : [];

        const matchedItem = items.find((candidate) => {
          const candidateSource = String(candidate?.source || '').toUpperCase();
          const candidateCode = String(candidate?.code || '').toUpperCase();
          return candidateSource === normalizedSource && candidateCode === normalizedCode;
        }) || null;

        if (!isMounted) {
          return;
        }

        setLastUpdated(response?.lastUpdated || null);
        setItem(matchedItem);

        if (!matchedItem) {
          setError('Carpark not found. It may have been removed or the code is invalid.');
        }
      } catch (err) {
        if (isMounted) {
          setError(err instanceof Error ? err.message : 'Unable to load carpark details.');
        }
      } finally {
        if (isMounted) {
          setLoading(false);
        }
      }
    };

    loadDetails();

    return () => {
      isMounted = false;
    };
  }, [normalizedCode, normalizedSource]);

  const loadReviews = useCallback(async () => {
    if (!item?.code) {
      setReviewsData(null);
      setReviewsError('');
      return;
    }

    setReviewsLoading(true);
    setReviewsError('');
    try {
      const data = await reviewService.listForCarpark({
        carparkId: item.code,
        carparkSource: toReviewSource(item.source),
        carparkName: item.title || item.code,
      });
      setReviewsData(data);
    } catch (err) {
      setReviewsError(err instanceof Error ? err.message : 'Unable to load reviews.');
    } finally {
      setReviewsLoading(false);
    }
  }, [item?.code, item?.source, item?.title]);

  useEffect(() => {
    setEditingReview(null);
    setShowReviewForm(false);
    loadReviews();
  }, [loadReviews]);

  const handleReviewSaved = async () => {
    setEditingReview(null);
    setShowReviewForm(false);
    await loadReviews();
  };

  const handleReviewDelete = async (review) => {
    if (!window.confirm('Delete your review?')) {
      return;
    }

    try {
      await reviewService.remove(review._id);
      await loadReviews();
    } catch (err) {
      setReviewsError(err instanceof Error ? err.message : 'Unable to delete review.');
    }
  };

  const syncAuthSession = useCallback(() => {
    setHasAuthSession(authTokenStore.hasAuthSession());
  }, []);

  useEffect(() => {
    const handleFocus = () => syncAuthSession();
    window.addEventListener('focus', handleFocus);
    return () => {
      window.removeEventListener('focus', handleFocus);
    };
  }, [syncAuthSession]);

  const handleRequireLogin = () => {
    const loginModalElement = document.getElementById('LoginModal');
    if (loginModalElement) {
      const modal = bootstrap.Modal.getOrCreateInstance(loginModalElement);
      const handleHidden = () => {
        syncAuthSession();
        loginModalElement.removeEventListener('hidden.bs.modal', handleHidden);
      };
      loginModalElement.addEventListener('hidden.bs.modal', handleHidden);
      modal.show();
      return;
    }
    navigate('/auth');
  };

  const attributeEntries = useMemo(() => {
    if (!item?.attributes || typeof item.attributes !== 'object') {
      return [];
    }

    return Object.entries(item.attributes)
      .filter(([, value]) => value !== null && value !== undefined && value !== '')
      .map(([key, value]) => ({
        key,
        label: key.replace(/([A-Z])/g, ' $1').replace(/^./, (char) => char.toUpperCase()),
        value,
      }));
  }, [item]);

  const latitude = toValidCoordinate(item?.latitude);
  const longitude = toValidCoordinate(item?.longitude);
  const hasCoordinates = latitude !== null && longitude !== null;

  const googleMapsUrl = hasCoordinates
    ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${latitude},${longitude}`)}`
    : null;
  const openStreetMapUrl = hasCoordinates
    ? `https://www.openstreetmap.org/?mlat=${encodeURIComponent(String(latitude))}&mlon=${encodeURIComponent(String(longitude))}#map=18/${encodeURIComponent(String(latitude))}/${encodeURIComponent(String(longitude))}`
    : null;
  const openStreetMapEmbedUrl = hasCoordinates ? createOsmEmbedUrl(latitude, longitude) : null;

  return (
    <section className="py-4">
      <div className="d-flex flex-column flex-md-row justify-content-between align-items-start align-items-md-center gap-3 mb-4">
        <div>
          <h1 className="mb-1">Carpark Details</h1>
          <p className="text-muted mb-0">Detailed profile for {normalizedSource} carpark {normalizedCode}.</p>
        </div>
        <Link className="btn btn-outline-secondary" to="/carparks">Back to listings</Link>
      </div>

      {error && (
        <div className="alert alert-danger" role="alert">
          <strong>Error:</strong> {error}
        </div>
      )}

      <div className="card shadow-sm mb-3">
        <div className="card-body d-flex flex-wrap justify-content-between align-items-center gap-2">
          <span className={`badge ${normalizedSource === 'HDB' ? 'text-bg-primary' : 'text-bg-dark'}`}>
            {normalizedSource || 'Unknown source'}
          </span>
          <span className="text-muted small">Live feed updated: {formatLastUpdated(lastUpdated)}</span>
        </div>
      </div>

      {loading ? (
        <div className="card shadow-sm">
          <div className="card-body text-center py-5">
            <div className="spinner-border text-primary" role="status">
              <span className="visually-hidden">Loading...</span>
            </div>
          </div>
        </div>
      ) : item && (
        <div className="row g-3">
          <div className="col-12 col-lg-7">
            <div className="card shadow-sm h-100">
              <div className="card-body">
                <h2 className="h4 mb-1">{item.title || normalizedCode}</h2>
                <p className="text-muted mb-3">{item.code}</p>
                <div className="row g-3">
                  <div className="col-12 col-md-6">
                    <div className="text-muted small">Address</div>
                    <div>{formatValue(item.address)}</div>
                  </div>
                  <div className="col-12 col-md-6">
                    <div className="text-muted small">Area</div>
                    <div>{formatValue(item.area || item.subtitle)}</div>
                  </div>
                  <div className="col-12 col-md-6">
                    <div className="text-muted small">Available Car Lots</div>
                    <div>{formatAvailableLotValue(item.availableCarLots ?? item.availableLots, item.totalCarLots ?? item.totalLots)}</div>
                  </div>
                  <div className="col-12 col-md-6">
                    <div className="text-muted small">Total Car Lots</div>
                    <div>{formatTotalLotValue(item.totalCarLots ?? item.totalLots, item.availableCarLots ?? item.availableLots)}</div>
                  </div>
                  <div className="col-12 col-md-6">
                    <div className="text-muted small">Available Motorcycle Lots</div>
                    <div>{formatAvailableLotValue(item.availableMotorcycleLots, item.totalMotorcycleLots)}</div>
                  </div>
                  <div className="col-12 col-md-6">
                    <div className="text-muted small">Total Motorcycle Lots</div>
                    <div>{formatTotalLotValue(item.totalMotorcycleLots, item.availableMotorcycleLots)}</div>
                  </div>
                  <div className="col-12 col-md-6">
                    <div className="text-muted small">Available Heavy Car Lots</div>
                    <div>{formatAvailableLotValue(item.availableHeavyCarLots, item.totalHeavyCarLots)}</div>
                  </div>
                  <div className="col-12 col-md-6">
                    <div className="text-muted small">Total Heavy Car Lots</div>
                    <div>{formatTotalLotValue(item.totalHeavyCarLots, item.availableHeavyCarLots)}</div>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="col-12 col-lg-5">
            <div className="card shadow-sm h-100">
              <div className="card-body">
                <h2 className="h5 mb-3">Additional Attributes</h2>
                {attributeEntries.length === 0 ? (
                  <p className="text-muted mb-0">No additional attributes available.</p>
                ) : (
                  <ul className="list-group list-group-flush">
                    {attributeEntries.map((entry) => (
                      <li key={entry.key} className="list-group-item px-0 d-flex justify-content-between gap-3">
                        <span className="text-muted">{entry.label}</span>
                        <span className="text-end">{formatValue(entry.value)}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          </div>

          <div className="col-12">
            <div className="card shadow-sm">
              <div className="card-body">
                <div className="d-flex flex-column flex-md-row justify-content-between align-items-start align-items-md-center gap-3 mb-3">
                  <h2 className="h5 mb-0">Location Map</h2>
                  {hasCoordinates && (
                    <div className="d-flex flex-wrap gap-2">
                      <a className="btn btn-sm btn-outline-primary" href={googleMapsUrl} target="_blank" rel="noreferrer">
                        Open in Google Maps
                      </a>
                      <a className="btn btn-sm btn-outline-secondary" href={openStreetMapUrl} target="_blank" rel="noreferrer">
                        Open in OpenStreetMap
                      </a>
                    </div>
                  )}
                </div>

                {hasCoordinates ? (
                  <div className="ratio ratio-16x9 border rounded overflow-hidden">
                    <iframe
                      title={`Map for ${item.title || item.code}`}
                      src={openStreetMapEmbedUrl}
                      loading="lazy"
                      referrerPolicy="no-referrer-when-downgrade"
                    />
                  </div>
                ) : (
                  <p className="text-muted mb-0">Coordinates are unavailable for this carpark, so a map preview cannot be shown.</p>
                )}
              </div>
            </div>
          </div>

          <div className="col-12">
            <div className="card shadow-sm">
              <div className="card-body">
                <div className="d-flex justify-content-between align-items-center mb-3">
                  <h2 className="h5 mb-0">Reviews</h2>
                  <div className="d-flex align-items-center gap-2">
                    <span className="badge text-bg-light border">{toReviewSource(item.source)}</span>
                    <button
                      type="button"
                      className="btn btn-sm btn-primary"
                      onClick={() => {
                        if (!authTokenStore.hasAuthSession()) {
                          handleRequireLogin();
                          return;
                        }
                        syncAuthSession();
                        setEditingReview(null);
                        setShowReviewForm((prev) => !prev);
                      }}
                    >
                      <i className="bi bi-plus-circle me-1"></i>
                      {hasAuthSession && showReviewForm ? 'Close Form' : 'Add Review'}
                    </button>
                  </div>
                </div>

                {reviewsError && (
                  <div className="alert alert-danger py-2" role="alert">
                    <strong>Error:</strong> {reviewsError}
                  </div>
                )}

                {hasAuthSession && showReviewForm && (
                  <ReviewForm
                    carparkId={item.code}
                    carparkSource={toReviewSource(item.source)}
                    carparkName={item.title || item.code}
                    editingReview={editingReview}
                    onSaved={handleReviewSaved}
                    onCancel={() => {
                      setEditingReview(null);
                      setShowReviewForm(false);
                    }}
                  />
                )}

                {reviewsLoading ? (
                  <div className="text-center py-4">
                    <div className="spinner-border text-primary" role="status">
                      <span className="visually-hidden">Loading...</span>
                    </div>
                  </div>
                ) : (
                  <div
                    className="border rounded p-3"
                    style={{ maxHeight: '560px', overflowY: 'auto' }}
                  >
                    <ReviewList
                      appReviews={reviewsData?.appReviews || []}
                      googleReviews={reviewsData?.googleReviews || []}
                      appAverageRating={reviewsData?.appAverageRating || null}
                      googlePlace={reviewsData?.googlePlace || null}
                      currentUserId={currentUserId}
                      onEdit={(review) => {
                        setEditingReview(review);
                        setShowReviewForm(true);
                      }}
                      onDelete={handleReviewDelete}
                      onAddReview={() => {
                        if (!authTokenStore.hasAuthSession()) {
                          handleRequireLogin();
                          return;
                        }
                        syncAuthSession();
                        setEditingReview(null);
                        setShowReviewForm(true);
                      }}
                    />
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

    </section>
  );
}

export default CarparkDetailsPage;
