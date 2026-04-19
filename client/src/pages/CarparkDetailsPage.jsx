import { Link, useLocation, useParams } from 'react-router-dom';
import { useCallback, useEffect, useMemo, useState } from 'react';
import * as bootstrap from 'bootstrap';
import userService from '../services/userService';
import reviewService from '../services/reviewService';
import ReviewList from '../components/ReviewList';
import ReviewForm from '../components/ReviewForm';
import authTokenStore from '../services/authTokenStore';
import { getAvailabilityTier, getCarAvailability } from '../utils/availability';
import { computeCommunityInsights } from '../utils/communityInsights';
import { isNonEmptyString, normalizeRates } from '../utils/carparkRates';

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

function toValidCoordinate(value) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function toReviewSource(source) {
  return String(source || '').toUpperCase() === 'URA' ? 'URA' : 'LTA';
}

// --- Per-source facility rows ----------------------------------------------
// Returns [{ label, value }] rows for the Availability & Details section.

function getFacilityRows(item, rates) {
  const source = String(item?.source || '').toUpperCase();
  const attrs = item?.attributes || {};

  const rows = [];
  const pushIf = (label, value) => {
    if (value === null || value === undefined || value === '' || String(value).trim() === '') return;
    rows.push({ label, value });
  };

  if (source === 'HDB') {
    pushIf('Carpark Type', item?.subtitle);
    pushIf('Parking System', attrs.parkingSystem);
    pushIf('Visitor Parking', attrs.shortTermParking);
    pushIf('Night Parking', attrs.nightParking);
    if (Number.isFinite(Number(attrs.gantryHeight)) && Number(attrs.gantryHeight) > 0) {
      rows.push({ label: 'Gantry Height', value: `${Number(attrs.gantryHeight).toFixed(1)} m` });
    }
  } else if (source === 'URA') {
    // URA parkingSystem lives on the rate records — surface a single value if
    // all records agree, otherwise pick the first non-empty one.
    const records = Array.isArray(rates?.uraRawRates) ? rates.uraRawRates : [];
    const parkingSystem = records
      .map((r) => (isNonEmptyString(r?.parkingSystem) ? r.parkingSystem.trim() : null))
      .find(Boolean);
    pushIf('Parking System', parkingSystem);
  } else if (source === 'LTA') {
    pushIf('Location Area', item?.area);
  } else if (source === 'CUSTOM') {
    // The admin chose which real source's fields to display via the
    // `carparkStructure` picker on the form. Mirror that branching here so
    // CUSTOM carparks render exactly like the source they modelled after.
    const structure = String(item?.carparkStructure || '').toUpperCase();
    if (structure === 'HDB') {
      pushIf('Carpark Type', attrs.carParkType);
      pushIf('Parking System', attrs.parkingSystem);
      pushIf('Visitor Parking', attrs.shortTermParking);
      pushIf('Night Parking', attrs.nightParking);
      pushIf('Free Parking', attrs.freeParking);
      if (Number.isFinite(Number(attrs.gantryHeight)) && Number(attrs.gantryHeight) > 0) {
        rows.push({ label: 'Gantry Height', value: `${Number(attrs.gantryHeight).toFixed(1)} m` });
      }
    } else if (structure === 'URA') {
      pushIf('Parking System', attrs.parkingSystem);
    } else if (structure === 'LTA') {
      pushIf('Location Area', item?.area);
    }
  }

  return rows;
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
  const [rates, setRates] = useState({ ltaRawRates: [], uraRawRates: [], customRateRows: [] });
  const [reviewsLoading, setReviewsLoading] = useState(false);
  const [reviewsError, setReviewsError] = useState('');
  const [reviewsData, setReviewsData] = useState(null);
  const [editingReview, setEditingReview] = useState(null);
  // Review form visibility is managed by the Bootstrap modal instance rather
  // than a React state flag, so there's no explicit `showReviewForm` here.
  // `editingReview` still exists to tell the form whether it's a create or
  // an edit.
  const [loginPrompt, setLoginPrompt] = useState(false);
  const [authUserProfile, setAuthUserProfile] = useState(null);
  const [isSendingVerification, setIsSendingVerification] = useState(false);
  const [verificationNotice, setVerificationNotice] = useState(null);
  const [isVerifyModalOpen, setIsVerifyModalOpen] = useState(false);
  const [reviewToDelete, setReviewToDelete] = useState(null);
  const [pendingAutoOpenReview, setPendingAutoOpenReview] = useState(false);
  const currentUserId = authTokenStore.getAuthUserId();
  const [hasAuthSession, setHasAuthSession] = useState(() => authTokenStore.hasAuthSession());

  // Hoisted up so the effects below can use them in their dep arrays without
  // hitting the temporal-dead-zone error that fires when React reads the dep
  // array during render before a later `const` has been initialised.
  const normalizedAccountStatus = authUserProfile?.status || 'Unverified';
  const isActivatedUser = normalizedAccountStatus === 'Activated';
  const isUnverifiedUser = normalizedAccountStatus === 'Unverified';
  const canWriteReviews = hasAuthSession && normalizedAccountStatus === 'Activated';
  const resolvedAccountStatus = ACCOUNT_STATUS_META[normalizedAccountStatus] || ACCOUNT_STATUS_META.Unverified;

  useEffect(() => {
    let isMounted = true;

    const loadDetails = async () => {
      setLoading(true);
      setError('');

      try {
        const response = await userService.getCarparkDetails(normalizedSource, normalizedCode);
        const matchedItem = response?.item || null;

        if (!isMounted) return;

        setLastUpdated(response?.lastUpdated || null);
        setItem(matchedItem);
        setRates({
          ltaRawRates: Array.isArray(response?.rates?.ltaRawRates) ? response.rates.ltaRawRates : [],
          uraRawRates: Array.isArray(response?.rates?.uraRawRates) ? response.rates.uraRawRates : [],
          customRateRows: Array.isArray(response?.rates?.customRateRows) ? response.rates.customRateRows : [],
        });

        if (!matchedItem) {
          setError('Carpark not found. It may have been removed or the code is invalid.');
        }
      } catch (err) {
        if (isMounted) {
          setError(err instanceof Error ? err.message : 'Unable to load carpark details.');
        }
      } finally {
        if (isMounted) setLoading(false);
      }
    };

    loadDetails();

    return () => { isMounted = false; };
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
    closeReviewFormModal();
    loadReviews();
  }, [loadReviews]);

  // If the user arrived via the arrival push notification, auto-open the
  // review form once the carpark data has finished loading.
  // We cannot open the modal directly here because ReviewFormModal is
  // conditionally rendered — it only enters the DOM once canWriteReviews is
  // true. So we run the auth check here, set a pending flag when it passes,
  // and let the effect below open the modal after React re-renders.
  useEffect(() => {
    if (loading || !item || pendingAutoOpenReview) {
      return;
    }

    const params = new URLSearchParams(location.search);
    if (params.get('openReview') !== '1') {
      return;
    }

    ensureCanWriteReview().then((canWrite) => {
      if (canWrite) {
        setPendingAutoOpenReview(true);
      }
    });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, item]);

  // Once canWriteReviews flips to true the ReviewFormModal element is in the
  // DOM. If there is a pending auto-open request, show the modal now.
  useEffect(() => {
    if (!pendingAutoOpenReview || !canWriteReviews) {
      return;
    }
    setPendingAutoOpenReview(false);
    setEditingReview(null);
    openReviewFormModal();
  // openReviewFormModal is a stable inline function; canWriteReviews and
  // pendingAutoOpenReview are the only reactive values that matter here.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingAutoOpenReview, canWriteReviews]);

  const openReviewFormModal = () => {
    const modalEl = document.getElementById('ReviewFormModal');
    if (modalEl) {
      bootstrap.Modal.getOrCreateInstance(modalEl).show();
    }
  };

  const closeReviewFormModal = () => {
    const modalEl = document.getElementById('ReviewFormModal');
    if (modalEl) {
      const instance = bootstrap.Modal.getInstance(modalEl);
      if (instance) instance.hide();
    }
  };

  // Reset editing state when the modal is dismissed via backdrop / X so the
  // next "Add Your Review" click starts from a clean form.
  useEffect(() => {
    const modalEl = document.getElementById('ReviewFormModal');
    if (!modalEl) return undefined;
    const handleHidden = () => setEditingReview(null);
    modalEl.addEventListener('hidden.bs.modal', handleHidden);
    return () => modalEl.removeEventListener('hidden.bs.modal', handleHidden);
  }, []);

  const handleReviewSaved = async () => {
    setEditingReview(null);
    closeReviewFormModal();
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
    return () => { window.removeEventListener('focus', handleFocus); };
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
    if (!modalEl) return undefined;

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
    if (!isVerifyModalOpen) return undefined;
    const timerId = window.setInterval(() => { void syncAuthSession(); }, 4000);
    return () => { window.clearInterval(timerId); };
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
    if (!modalEl) return;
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

      setVerificationNotice({ type: 'success', content: successContent });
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

  // --- Derived values ------------------------------------------------------
  const latitude = toValidCoordinate(item?.latitude);
  const longitude = toValidCoordinate(item?.longitude);
  const hasCoordinates = latitude !== null && longitude !== null;

  const googleMapsUrl = hasCoordinates
    ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${latitude},${longitude}`)}`
    : null;
  const backToListingsSearch = typeof location.state?.fromCarparksSearch === 'string'
    ? location.state.fromCarparksSearch
    : '';

  const availability = item ? getCarAvailability(item) : { lots: null, total: null };
  const availabilityTier = item ? getAvailabilityTier(item) : { color: 'secondary', label: 'No live data' };
  const hasAvailabilityNumber = typeof availability.lots === 'number';
  const availabilityLabel = hasAvailabilityNumber
    ? `${availabilityTier.label} - ${availability.lots}`
    : availabilityTier.label;

  const facilityRows = useMemo(
    () => (item ? getFacilityRows(item, rates) : []),
    [item, rates],
  );
  const rateRows = useMemo(
    () => (item ? normalizeRates(item, rates) : []),
    [item, rates],
  );

  const { communityInsights, insightsReviewCount } = useMemo(() => {
    const { insights, totalReviews } = computeCommunityInsights(
      reviewsData?.appReviews || [],
      reviewsData?.googleReviews || [],
    );
    return { communityInsights: insights.slice(0, 8), insightsReviewCount: totalReviews };
  }, [reviewsData?.appReviews, reviewsData?.googleReviews]);

  // Build the "Map View" URL — passes lat/lng directly so FindCarpark can
  // skip Nominatim and center on the exact carpark location.
  const mapViewUrl = useMemo(() => {
    if (!item) return '/find-carpark';
    const params = new URLSearchParams();
    if (item.source) params.set('source', item.source);
    if (item.code) params.set('code', item.code);
    if (item.title) params.set('label', item.title);
    if (latitude != null) params.set('lat', String(latitude));
    if (longitude != null) params.set('lng', String(longitude));
    const qs = params.toString();
    return qs ? `/find-carpark?${qs}` : '/find-carpark';
  }, [item, latitude, longitude]);

  return (
    <section className="py-4">
      <div className="mb-3 d-flex justify-content-between align-items-center">
        <Link className="btn btn-sm btn-outline-secondary" to={`/browse${backToListingsSearch}`}>
          <i className="bi bi-arrow-left me-1" /> Back
        </Link>
        <span className="text-muted small">Live feed updated: {formatLastUpdated(lastUpdated)}</span>
      </div>

      {error && (
        <div className="alert alert-danger" role="alert">
          <strong>Error:</strong> {error}
        </div>
      )}

      {loading ? (
        <div className="card shadow-sm">
          <div className="card-body text-center py-5">
            <div className="spinner-border text-primary" role="status">
              <span className="visually-hidden">Loading...</span>
            </div>
          </div>
        </div>
      ) : item && (
        <>
          {/* Hero: title + Map View + Open-in-Google-Maps. Hide duplicate
              address (HDB uses the address as the title, so showing
              item.address again would just repeat the same string). */}
          <div className="mb-3 d-flex justify-content-between align-items-start gap-3 flex-wrap">
            <div className="flex-grow-1">
              <h1 className="h3 fw-bold mb-1">{item.title || normalizedCode}</h1>
              {item.address && item.address !== item.title && (
                <p className="text-muted mb-0">{item.address}</p>
              )}
            </div>
            <div className="d-flex gap-2 flex-shrink-0">
              <Link to={mapViewUrl} className="btn btn-outline-primary">
                <i className="bi bi-map me-1" /> Map View
              </Link>
              {googleMapsUrl && (
                <a
                  className="btn btn-outline-secondary"
                  href={googleMapsUrl}
                  target="_blank"
                  rel="noreferrer"
                  title="Open in Google Maps for turn-by-turn navigation"
                >
                  <i className="bi bi-box-arrow-up-right me-1" /> Google Maps
                </a>
              )}
            </div>
          </div>

          {/* Inactive banner — shown when admin has marked the carpark as
              currently unavailable. Live availability is suppressed below
              because feed lot counts would contradict the inactive state. */}
          {item?.inactive && (
            <div className="alert alert-warning d-flex align-items-start gap-2 mb-3" role="alert">
              <i className="bi bi-exclamation-triangle-fill mt-1" />
              <div>
                <strong>This carpark is currently marked Inactive.</strong>
                {item.inactiveReason && (
                  <div className="small">Reason: {item.inactiveReason}</div>
                )}
              </div>
            </div>
          )}

          {/* Availability — hidden when inactive since LTA's live feed numbers
              would contradict the admin-set unavailable state. */}
          {!item?.inactive && (
          <div className="card shadow-sm border-0 mb-3">
            <div className="card-body">
              <h2 className="h6 fw-bold mb-3">Current Availability</h2>
              <div className="d-flex align-items-center gap-2">
                <span
                  className={`rounded-circle bg-${availabilityTier.color} flex-shrink-0`}
                  style={{ width: 10, height: 10 }}
                  aria-hidden="true"
                />
                <span>{availabilityLabel}</span>
              </div>
              {/* For CUSTOM carparks (admins enter capacities manually) we also
                  surface motorcycle and heavy vehicle totals — they're
                  meaningful data points that would otherwise be hidden. */}
              {String(item?.source).toUpperCase() === 'CUSTOM' && (
                <>
                  {Number(item?.totalCarLots) > 0 && (
                    <div className="text-muted small mt-2">
                      Total car lots: {item.totalCarLots}
                    </div>
                  )}
                  {Number(item?.totalMotorcycleLots) > 0 && (
                    <div className="text-muted small">
                      Total motorcycle lots: {item.totalMotorcycleLots}
                    </div>
                  )}
                  {Number(item?.totalHeavyCarLots) > 0 && (
                    <div className="text-muted small">
                      Total heavy vehicle lots: {item.totalHeavyCarLots}
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
          )}

          {/* Details (source-specific facility info — hidden when empty, e.g.
              URA carparks currently have no extra facility fields to show). */}
          {facilityRows.length > 0 && (
            <div className="card shadow-sm border-0 mb-3">
              <div className="card-body">
                <h2 className="h6 fw-bold mb-3">Details</h2>
                <div className="row g-3">
                  {facilityRows.map((row) => (
                    <div className="col-12 col-md-6" key={row.label}>
                      <div className="text-muted small mb-1">{row.label}</div>
                      <div>{row.value}</div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* Parking Rates */}
          <div className="card shadow-sm border-0 mb-3">
            <div className="card-body">
              <h2 className="h6 fw-bold mb-3">Parking Rates</h2>
              {rateRows.length === 0 ? (
                <p className="text-muted small mb-0">Rate information is not available for this carpark.</p>
              ) : (
                <div className="table-responsive">
                  <table className="table align-middle mb-0">
                    <thead className="table-light">
                      <tr>
                        <th>Period</th>
                        <th>Time</th>
                        <th className="text-end">Rate</th>
                      </tr>
                    </thead>
                    <tbody>
                      {rateRows.map((row, idx) => (
                        <tr key={`${row.period}-${row.time}-${idx}`}>
                          <td>{row.period}</td>
                          <td>{row.time}</td>
                          <td className="text-end" style={{ whiteSpace: 'pre-line' }}>{row.rate}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>

          {/* Community Insights */}
          <div className="card shadow-sm border-0 mb-3">
            <div className="card-body">
              <div className="d-flex justify-content-between align-items-baseline mb-2">
                <h2 className="h6 fw-bold mb-0">Community Insights</h2>
                {insightsReviewCount > 0 && (
                  <span className="text-muted small">
                    Based on {insightsReviewCount} review{insightsReviewCount === 1 ? '' : 's'}
                  </span>
                )}
              </div>
              {communityInsights.length === 0 ? (
                <p className="text-muted small mb-0">
                  No insights yet — tags will appear once reviewers mention common themes.
                </p>
              ) : (
                <div className="d-flex flex-wrap gap-2">
                  {communityInsights.map(({ tag, count }, idx) => {
                    const isTop = idx < 3;
                    const pillClass = isTop
                      ? 'badge rounded-pill text-bg-primary'
                      : 'badge rounded-pill text-bg-light border text-secondary';
                    const countClass = isTop ? 'text-white-50 ms-1' : 'text-muted ms-1';
                    return (
                      <span
                        key={tag}
                        className={pillClass}
                        style={{ fontWeight: 500 }}
                        title={`Mentioned in ${count} review${count === 1 ? '' : 's'}`}
                      >
                        {tag}<span className={countClass}>· {count}</span>
                      </span>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Reviews */}
          <div className="card shadow-sm border-0">
            <div className="card-body">
              <div className="d-flex justify-content-between align-items-center mb-3">
                <h2 className="h6 fw-bold mb-0">User Reviews</h2>
                <button
                  type="button"
                  className="btn btn-sm btn-primary"
                  onClick={async () => {
                    const canWrite = await ensureCanWriteReview();
                    if (!canWrite) return;
                    setEditingReview(null);
                    openReviewFormModal();
                  }}
                >
                  <i className="bi bi-plus-circle me-1"></i>
                  Add Your Review
                </button>
              </div>

              {loginPrompt && !hasAuthSession && (
                <div className="alert alert-warning py-2 mb-3" role="alert">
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
                    isAdmin={String(authUserProfile?.role || '').toLowerCase() === 'admin'}
                    onEdit={async (review) => {
                      const canWrite = await ensureCanWriteReview();
                      if (!canWrite) return;
                      setEditingReview(review);
                      openReviewFormModal();
                    }}
                    onDelete={handleReviewDelete}
                    onAddReview={async () => {
                      const canWrite = await ensureCanWriteReview();
                      if (!canWrite) return;
                      setEditingReview(null);
                      openReviewFormModal();
                    }}
                  />
                </div>
              )}
            </div>
          </div>
        </>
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

      {item && canWriteReviews && (
        <div
          className="modal fade"
          id="ReviewFormModal"
          tabIndex="-1"
          aria-labelledby="ReviewFormModalLabel"
          aria-hidden="true"
        >
          <div className="modal-dialog modal-dialog-centered modal-dialog-scrollable modal-lg">
            <div className="modal-content">
              <div className="modal-header">
                <h5 className="modal-title" id="ReviewFormModalLabel">
                  <i className="bi bi-pencil-square me-2" />
                  {editingReview ? 'Edit your review' : 'Write a review'}
                </h5>
                <button type="button" className="btn-close" data-bs-dismiss="modal" aria-label="Close" />
              </div>
              <div className="modal-body">
                <ReviewForm
                  carparkId={item.code}
                  carparkSource={toReviewSource(item.source)}
                  carparkName={item.title || item.code}
                  editingReview={editingReview}
                  onSaved={handleReviewSaved}
                  onCancel={closeReviewFormModal}
                />
              </div>
            </div>
          </div>
        </div>
      )}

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
