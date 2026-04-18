import { Link, useLocation, useParams } from 'react-router-dom';
import { useCallback, useEffect, useMemo, useState } from 'react';
import * as bootstrap from 'bootstrap';
import userService from '../services/userService';
import reviewService from '../services/reviewService';
import ReviewList from '../components/Reviews/ReviewList';
import ReviewForm from '../components/Reviews/ReviewForm';
import authTokenStore from '../services/authTokenStore';
import PageHeader from '../components/PageHeader';

function formatLabel(value) {
  return String(value || '')
    .replace(/_/g, ' ')
    .replace(/([A-Z])/g, ' $1')
    .replace(/^./, (char) => char.toUpperCase())
    .trim();
}

function normalizeDisplayText(value) {
  return String(value || '').trim().toUpperCase();
}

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

const ACCOUNT_STATUS_META = {
  Activated: {
    icon: 'bi-check-circle-fill',
    iconClass: 'text-success',
    badgeClass: 'bg-success',
    label: 'Activated',
  },
  Unverified: {
    icon: 'bi-exclamation-circle-fill',
    iconClass: 'text-warning',
    badgeClass: 'bg-warning text-dark',
    label: 'Unverified',
  },
  Deactivated: {
    icon: 'bi-x-circle-fill',
    iconClass: 'text-danger',
    badgeClass: 'bg-danger',
    label: 'Deactivated',
  },
};

function CarparkDetailsPage() {
  const { source = '', code = '' } = useParams();
  const location = useLocation();
  const normalizedSource = decodeURIComponent(source).toUpperCase();
  const normalizedCode = decodeURIComponent(code).toUpperCase();

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [lastUpdated, setLastUpdated] = useState(null);
  const [item, setItem] = useState(null);
  const [rates, setRates] = useState({ ltaRawRates: [], uraRawRates: [] });
  const [reviewsLoading, setReviewsLoading] = useState(false);
  const [reviewsError, setReviewsError] = useState('');
  const [reviewsData, setReviewsData] = useState(null);
  const [editingReview, setEditingReview] = useState(null);
  const [showReviewForm, setShowReviewForm] = useState(false);
  const [loginPrompt, setLoginPrompt] = useState(false);
  const [authUserProfile, setAuthUserProfile] = useState(null);
  const [isSendingVerification, setIsSendingVerification] = useState(false);
  const [verificationNotice, setVerificationNotice] = useState(null);
  const [isVerifyModalOpen, setIsVerifyModalOpen] = useState(false);
  const [reviewToDelete, setReviewToDelete] = useState(null);
  const currentUserId = authTokenStore.getAuthUserId();
  const [hasAuthSession, setHasAuthSession] = useState(() => authTokenStore.hasAuthSession());

  useEffect(() => {
    let isMounted = true;

    const loadDetails = async () => {
      setLoading(true);
      setError('');

      try {
        const response = await userService.getCarparkDetails(normalizedSource, normalizedCode);
        const matchedItem = response?.item || null;

        if (!isMounted) {
          return;
        }

        setLastUpdated(response?.lastUpdated || null);
        setItem(matchedItem);
        setRates({
          ltaRawRates: Array.isArray(response?.rates?.ltaRawRates) ? response.rates.ltaRawRates : [],
          uraRawRates: Array.isArray(response?.rates?.uraRawRates) ? response.rates.uraRawRates : [],
        });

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

  const handleReviewDelete = (review) => {
    setReviewToDelete(review);
    const modalEl = document.getElementById('DeleteReviewModal');
    if (modalEl) {
      const modal = bootstrap.Modal.getOrCreateInstance(modalEl);
      modal.show();
    }
  };

  const confirmReviewDelete = async () => {
    if (!reviewToDelete) return;
    try {
      await reviewService.remove(reviewToDelete._id);
      await loadReviews();
    } catch (err) {
      setReviewsError(err instanceof Error ? err.message : 'Unable to delete review.');
    } finally {
      setReviewToDelete(null);
      const modalEl = document.getElementById('DeleteReviewModal');
      if (modalEl) {
        const modal = bootstrap.Modal.getOrCreateInstance(modalEl);
        modal.hide();
      }
    }
  };

  const syncAuthSession = useCallback(async () => {
    try {
      const session = await userService.getAuthSessionStatus();
      const authenticated = Boolean(session?.isAuthenticated);
      setHasAuthSession(authenticated);
      setAuthUserProfile(session?.user || null);
      setLoginPrompt(false);
      return authenticated ? (session?.user || null) : null;
    } catch {
      setHasAuthSession(false);
      setAuthUserProfile(null);
      return null;
    }
  }, []);

  useEffect(() => {
    void syncAuthSession();
    const handleFocus = () => { void syncAuthSession(); };
    window.addEventListener('focus', handleFocus);
    return () => {
      window.removeEventListener('focus', handleFocus);
    };
  }, [syncAuthSession]);

  useEffect(() => {
    const modalEl = document.getElementById('DeleteReviewModal');
    if (!modalEl) return;
    const handleHidden = () => setReviewToDelete(null);
    modalEl.addEventListener('hidden.bs.modal', handleHidden);
    return () => modalEl.removeEventListener('hidden.bs.modal', handleHidden);
  }, []);

  useEffect(() => {
    const modalEl = document.getElementById('VerifyAccountModal');
    if (!modalEl) {
      return undefined;
    }

    const handleShow = () => setIsVerifyModalOpen(true);
    const handleHidden = () => {
      setIsVerifyModalOpen(false);
      setVerificationNotice(null);
    };

    modalEl.addEventListener('show.bs.modal', handleShow);
    modalEl.addEventListener('hidden.bs.modal', handleHidden);

    return () => {
      modalEl.removeEventListener('show.bs.modal', handleShow);
      modalEl.removeEventListener('hidden.bs.modal', handleHidden);
    };
  }, []);

  useEffect(() => {
    if (!isVerifyModalOpen) {
      return undefined;
    }

    const timerId = window.setInterval(() => {
      void syncAuthSession();
    }, 4000);

    return () => {
      window.clearInterval(timerId);
    };
  }, [isVerifyModalOpen, syncAuthSession]);

  const openLoginModal = useCallback(() => {
    const modalEl = document.getElementById('LoginModal');
    if (!modalEl) {
      setLoginPrompt(true);
      return;
    }

    const modal = bootstrap.Modal.getOrCreateInstance(modalEl);
    modal.show();
  }, []);

  const openVerifyAccountModal = useCallback(() => {
    setVerificationNotice(null);
    const modalEl = document.getElementById('VerifyAccountModal');
    if (!modalEl) {
      return;
    }
    const modal = bootstrap.Modal.getOrCreateInstance(modalEl);
    modal.show();
  }, []);

  const ensureCanWriteReview = useCallback(async () => {
    const user = await syncAuthSession();
    if (!user) {
      openLoginModal();
      return false;
    }

    if (user.status !== 'Activated') {
      openVerifyAccountModal();
      return false;
    }

    return true;
  }, [openLoginModal, openVerifyAccountModal, syncAuthSession]);

  const handleSendVerificationEmail = useCallback(async () => {
    setIsSendingVerification(true);
    setVerificationNotice(null);

    try {
      const result = await userService.resendVerifyEmail();
      const successContent = Array.isArray(result?.messages) && result.messages.length > 0
        ? result.messages.join(' ')
        : (result?.message || 'Verification email has been sent.');

      setVerificationNotice({
        type: 'success',
        content: successContent,
      });
      await syncAuthSession();
    } catch (err) {
      setVerificationNotice({
        type: 'danger',
        content: err instanceof Error ? err.message : 'Unable to send verification email right now.',
      });
    } finally {
      setIsSendingVerification(false);
    }
  }, [syncAuthSession]);

  const latitude = toValidCoordinate(item?.latitude);
  const longitude = toValidCoordinate(item?.longitude);
  const hdbParkingRateItems = useMemo(() => {
    if (!item?.attributes?.parkingRate) {
      return [];
    }

    return [{ parkingRate: item.attributes.parkingRate }];
  }, [item]);
  const rateSections = useMemo(() => ([
    {
      title: 'HDB Parking Rates',
      items: hdbParkingRateItems,
    },
    {
      title: 'LTA Raw Rates',
      items: rates.ltaRawRates,
    },
    {
      title: 'URA Raw Rates',
      items: rates.uraRawRates,
    },
  ].filter((section) => Array.isArray(section.items) && section.items.length > 0)), [hdbParkingRateItems, rates]);
  const hasCoordinates = latitude !== null && longitude !== null;

  const googleMapsUrl = hasCoordinates
    ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${latitude},${longitude}`)}`
    : null;
  const openStreetMapUrl = hasCoordinates
    ? `https://www.openstreetmap.org/?mlat=${encodeURIComponent(String(latitude))}&mlon=${encodeURIComponent(String(longitude))}#map=18/${encodeURIComponent(String(latitude))}/${encodeURIComponent(String(longitude))}`
    : null;
  const openStreetMapEmbedUrl = hasCoordinates ? createOsmEmbedUrl(latitude, longitude) : null;
  const backToListingsSearch = typeof location.state?.fromCarparksSearch === 'string'
    ? location.state.fromCarparksSearch
    : '';
  const areaValue = item?.area || item?.subtitle || null;
  const hasArea = areaValue != null && String(areaValue).trim() !== '' && String(areaValue).trim().toUpperCase() !== 'N/A';
  const shouldShowLotType = (availableLots, totalLots) => {
    if (availableLots != null) {
      return true;
    }
    return totalLots != null && Number(totalLots) !== 0;
  };
  const availableCarLots = item?.availableCarLots ?? item?.availableLots ?? null;
  const totalCarLots = item?.totalCarLots ?? item?.totalLots ?? null;
  const hasCarLots = shouldShowLotType(availableCarLots, totalCarLots);
  const showTotalCarLots = totalCarLots != null;
  const availableMotorcycleLots = item?.availableMotorcycleLots ?? null;
  const totalMotorcycleLots = item?.totalMotorcycleLots ?? null;
  const hasMotorcycleLots = shouldShowLotType(availableMotorcycleLots, totalMotorcycleLots);
  const availableHeavyCarLots = item?.availableHeavyCarLots ?? null;
  const totalHeavyCarLots = item?.totalHeavyCarLots ?? null;
  const hasHeavyCarLots = shouldShowLotType(availableHeavyCarLots, totalHeavyCarLots);
  const normalizedAccountStatus = authUserProfile?.status || 'Unverified';
  const isActivatedUser = normalizedAccountStatus === 'Activated';
  const isUnverifiedUser = normalizedAccountStatus === 'Unverified';
  const canWriteReviews = hasAuthSession && normalizedAccountStatus === 'Activated';
  const resolvedAccountStatus = ACCOUNT_STATUS_META[normalizedAccountStatus] || ACCOUNT_STATUS_META.Unverified;
  const attributeEntries = useMemo(() => {
    if (!item?.attributes || typeof item.attributes !== 'object') {
      return [];
    }

    const hiddenKeys = new Set();

    if (item?.attributes?.parkingRate) {
      hiddenKeys.add('parkingRate');
    }

    if (normalizedSource === 'URA') {
      hiddenKeys.add('sourceUpdatedAt');
    }

    if (hasMotorcycleLots) {
      hiddenKeys.add('motorcycleLots');
    }

    if (hasHeavyCarLots) {
      hiddenKeys.add('heavyVehicleLots');
    }

    if (normalizeDisplayText(item?.attributes?.development) === normalizeDisplayText(item?.title)) {
      hiddenKeys.add('development');
    }

    return Object.entries(item.attributes)
      .filter(([key, value]) => {
        if (hiddenKeys.has(key)) {
          return false;
        }

        return value !== null && value !== undefined && value !== '';
      })
      .map(([key, value]) => ({
        key,
        label: key.replace(/([A-Z])/g, ' $1').replace(/^./, (char) => char.toUpperCase()),
        value,
      }));
  }, [hasHeavyCarLots, hasMotorcycleLots, item, normalizedSource]);

  return (
    <section className="py-4">
      <PageHeader
        title="Carpark Details"
        subtitle={`Detailed profile for ${normalizedSource} carpark ${normalizedCode}.`}
        actions={<Link className="btn btn-outline-secondary" to={`/carparks${backToListingsSearch}`}>Back to listings</Link>}
        className="mb-4"
      />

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
                  {hasArea && (
                    <div className="col-12">
                      <div className="text-muted small">Area</div>
                      <div>{formatValue(areaValue)}</div>
                    </div>
                  )}
                  {hasCarLots && (
                    <div className="col-12">
                      <div className="row g-3">
                        <div className={showTotalCarLots ? 'col-12 col-md-6' : 'col-12'}>
                          <div className="text-muted small">Available Car Lots</div>
                          <div>{formatAvailableLotValue(availableCarLots, totalCarLots)}</div>
                        </div>
                        {showTotalCarLots && (
                          <div className="col-12 col-md-6">
                            <div className="text-muted small">Total Car Lots</div>
                            <div>{formatTotalLotValue(totalCarLots, availableCarLots)}</div>
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                  {hasMotorcycleLots && (
                    <div className="col-12">
                      <div className="row g-3">
                        <div className="col-12 col-md-6">
                          <div className="text-muted small">Available Motorcycle Lots</div>
                          <div>{formatAvailableLotValue(availableMotorcycleLots, totalMotorcycleLots)}</div>
                        </div>
                        <div className="col-12 col-md-6">
                          <div className="text-muted small">Total Motorcycle Lots</div>
                          <div>{formatTotalLotValue(totalMotorcycleLots, availableMotorcycleLots)}</div>
                        </div>
                      </div>
                    </div>
                  )}
                  {hasHeavyCarLots && (
                    <div className="col-12">
                      <div className="row g-3">
                        <div className="col-12 col-md-6">
                          <div className="text-muted small">Available Heavy Car Lots</div>
                          <div>{formatAvailableLotValue(availableHeavyCarLots, totalHeavyCarLots)}</div>
                        </div>
                        <div className="col-12 col-md-6">
                          <div className="text-muted small">Total Heavy Car Lots</div>
                          <div>{formatTotalLotValue(totalHeavyCarLots, availableHeavyCarLots)}</div>
                        </div>
                      </div>
                    </div>
                  )}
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
                        <span className="text-end" style={{ whiteSpace: 'pre-line' }}>{formatValue(entry.value)}</span>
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
                <h2 className="h5 mb-3">Relevant Carpark Rates</h2>
                {rateSections.length === 0 ? (
                  <p className="text-muted mb-0">No matching carpark rates were found in the available rate tables.</p>
                ) : (
                  <div className="d-flex flex-column gap-4">
                    {rateSections.map((section) => {
                      const columns = Object.keys(section.items[0] || {}).filter((column) => column !== '_id' && column !== '__v');

                      return (
                        <div key={section.title}>
                          <h3 className="h6 mb-2">{section.title}</h3>
                          <div className="table-responsive">
                            <table className="table table-sm table-striped align-middle mb-0">
                              <thead className="table-light">
                                <tr>
                                  {columns.map((column) => (
                                    <th key={column}>{formatLabel(column)}</th>
                                  ))}
                                </tr>
                              </thead>
                              <tbody>
                                {section.items.map((rateItem, index) => (
                                  <tr key={`${section.title}-${index}`}>
                                    {columns.map((column) => (
                                      <td key={`${section.title}-${index}-${column}`}>
                                        {formatValue(typeof rateItem[column] === 'object' ? JSON.stringify(rateItem[column]) : rateItem[column])}
                                      </td>
                                    ))}
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        </div>
                      );
                    })}
                  </div>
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

                    <button
                      type="button"
                      className="btn btn-sm btn-primary"
                      onClick={async () => {
                        const canWrite = await ensureCanWriteReview();
                        if (!canWrite) {
                          return;
                        }
                        setEditingReview(null);
                        setShowReviewForm((prev) => !prev);
                      }}
                    >
                      <i className="bi bi-plus-circle me-1"></i>
                      {canWriteReviews && showReviewForm ? 'Close Form' : 'Add Review'}
                    </button>
                  </div>
                </div>

                {loginPrompt && !hasAuthSession && (
                  <div className="alert alert-warning py-2 mt-2 mb-3" role="alert">
                    Please log in first.
                  </div>
                )}

                {!hasAuthSession && (
                  <div className="alert alert-info py-2 mb-3" role="alert">
                    <i className="bi bi-info-circle me-2"></i>
                    Login to write a review.
                  </div>
                )}
                {hasAuthSession && isUnverifiedUser && (
                  <div className="alert alert-warning py-2 mb-3" role="alert">
                    <i className="bi bi-exclamation-triangle me-2"></i>
                    Please verify your account before leaving a comment or rating.
                  </div>
                )}

                {reviewsError && (
                  <div className="alert alert-danger py-2" role="alert">
                    <strong>Error:</strong> {reviewsError}
                  </div>
                )}

                {canWriteReviews && showReviewForm && (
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
                      onEdit={async (review) => {
                        const canWrite = await ensureCanWriteReview();
                        if (!canWrite) {
                          return;
                        }
                        setEditingReview(review);
                        setShowReviewForm(true);
                      }}
                      onDelete={handleReviewDelete}
                      onAddReview={async () => {
                        const canWrite = await ensureCanWriteReview();
                        if (!canWrite) {
                          return;
                        }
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

      <div className="modal fade" id="VerifyAccountModal" tabIndex="-1" aria-labelledby="VerifyAccountModalLabel" aria-hidden="true">
        <div className="modal-dialog modal-dialog-centered">
          <div className="modal-content">
            <div className="modal-header">
              <h5 className="modal-title" id="VerifyAccountModalLabel">Please verify your account</h5>
              <button type="button" className="btn-close" data-bs-dismiss="modal" aria-label="Close"></button>
            </div>
            <div className="modal-body">
              <p className="mb-2">
                <strong>{authUserProfile?.email || 'N/A'}</strong>
              </p>
              <p className="text-muted small mb-3">
                Verify this email before leaving a comment or rating.
              </p>

              <div className="border rounded p-3 mb-3">
                <div className="text-center py-2">
                  <p className="fw-semibold mb-2">Account Status</p>
                  <i
                    className={`bi ${resolvedAccountStatus.icon} ${resolvedAccountStatus.iconClass}`}
                    style={{ fontSize: '2rem' }}
                  ></i>
                  <p className="mb-0 small mt-2">
                    <span className={`badge ${resolvedAccountStatus.badgeClass}`}>
                      {resolvedAccountStatus.label}
                    </span>
                  </p>
                </div>
              </div>

              {isActivatedUser && (
                <div className="alert alert-success py-2 mb-3" role="alert">
                  Your account is verified. You can now leave a review.
                </div>
              )}

              {verificationNotice && (
                <div className={`alert alert-${verificationNotice.type} py-2 mb-0`} role="alert">
                  {verificationNotice.content}
                </div>
              )}
            </div>
            <div className="modal-footer d-flex justify-content-between">
              <button type="button" className="btn btn-secondary" data-bs-dismiss="modal">Close</button>
              <button
                type="button"
                className="btn btn-warning"
                onClick={handleSendVerificationEmail}
                disabled={isSendingVerification || isActivatedUser}
              >
                <i className="bi bi-envelope-check me-1"></i>
                {isActivatedUser ? 'Already Verified' : (isSendingVerification ? 'Sending...' : 'Send Verification Email')}
              </button>
            </div>
          </div>
        </div>
      </div>

      <div className="modal fade" id="DeleteReviewModal" tabIndex="-1" aria-labelledby="DeleteReviewModalLabel" aria-hidden="true">
        <div className="modal-dialog modal-dialog-centered">
          <div className="modal-content">
            <div className="modal-header">
              <h5 className="modal-title" id="DeleteReviewModalLabel">Delete Review</h5>
              <button type="button" className="btn-close" data-bs-dismiss="modal" aria-label="Close"></button>
            </div>
            <div className="modal-body">
              <p className="mb-0">Are you sure you want to delete your review? This action cannot be undone.</p>
            </div>
            <div className="modal-footer">
              <button type="button" className="btn btn-secondary" data-bs-dismiss="modal">Cancel</button>
              <button type="button" className="btn btn-danger" onClick={confirmReviewDelete}>
                Delete
              </button>
            </div>
          </div>
        </div>
      </div>

    </section>
  );
}

export default CarparkDetailsPage;
