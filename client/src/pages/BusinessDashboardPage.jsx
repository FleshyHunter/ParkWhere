import { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import BrowserTitle from '../components/BrowserTitle';
import PageHeader from '../components/PageHeader';
import adService from '../services/adService';

const BASE_MONTHLY_PRICE_CENTS = 3000;

const PLAN_OPTIONS = [
  {
    value: 'monthly',
    label: 'Monthly',
    durationMonths: 1,
    totalCents: 3000,
    priceLabel: '$30 total',
    note: 'One-time payment for 1 month',
  },
  {
    value: 'six_month',
    label: '6 Months',
    durationMonths: 6,
    totalCents: 16200,
    priceLabel: '$162 total',
    note: 'One-time payment, save 10% compared to monthly',
  },
  {
    value: 'yearly',
    label: '1 Year',
    durationMonths: 12,
    totalCents: 28800,
    priceLabel: '$288 total',
    note: 'One-time payment, save 20% compared to monthly',
  },
];

function formatCurrencyFromCents(amountCents) {
  return `$${Math.round(Number(amountCents || 0) / 100)}`;
}

function formatBillingPlanLabel(plan) {
  if (plan === 'six_month') {
    return '6 Months';
  }

  if (plan === 'yearly') {
    return '1 Year';
  }

  return 'Monthly';
}

const INITIAL_FORM = {
  title: '',
  description: '',
  imageUrl: '',
  targetUrl: '',
  ctaLabel: 'Learn More',
  billingPlan: 'monthly',
  targetLocationName: '',
};

const STATUS_META = {
  draft: { className: 'text-bg-secondary', label: 'Draft' },
  pending_payment: { className: 'text-bg-warning', label: 'Pending Payment' },
  pending_approval: { className: 'text-bg-info', label: 'Pending Approval' },
  approved: { className: 'text-bg-success', label: 'Approved' },
  rejected: { className: 'text-bg-danger', label: 'Rejected' },
  paused: { className: 'text-bg-dark', label: 'Paused' },
  canceled: { className: 'text-bg-secondary', label: 'Canceled' },
};

function canRetryAdPayment(ad) {
  if (!ad) {
    return false;
  }

  if (['rejected', 'canceled'].includes(ad.workflowStatus)) {
    return false;
  }

  if (['paid', 'refunded', 'canceled'].includes(ad.paymentStatus)) {
    return false;
  }

  return ['draft', 'pending_payment'].includes(ad.workflowStatus);
}

function toFiniteNumber(value) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

async function searchSingaporeLocations(query) {
  const endpoint = `https://nominatim.openstreetmap.org/search?format=jsonv2&countrycodes=sg&limit=5&q=${encodeURIComponent(query)}`;
  const response = await fetch(endpoint, {
    headers: {
      Accept: 'application/json',
    },
  });

  if (!response.ok) {
    throw new Error('Unable to search locations right now.');
  }

  const payload = await response.json();
  if (!Array.isArray(payload)) {
    return [];
  }

  return payload
    .map((item) => {
      const lat = toFiniteNumber(item?.lat);
      const lng = toFiniteNumber(item?.lon);
      const displayName = String(item?.display_name || '').trim();
      const displayNameParts = displayName
        .split(',')
        .map((part) => part.trim())
        .filter(Boolean);
      const name = String(item?.name || displayNameParts[0] || 'Unknown location').trim();
      const address = displayNameParts.length > 1 ? displayNameParts.slice(1).join(', ') : displayName;

      if (lat === null || lng === null || !displayName) {
        return null;
      }

      return {
        id: String(item?.place_id || `${lat}-${lng}`),
        label: displayName,
        name,
        address,
      };
    })
    .filter(Boolean);
}

function BusinessDashboardPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [ads, setAds] = useState([]);
  const [loading, setLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isUploadingImage, setIsUploadingImage] = useState(false);
  const [formData, setFormData] = useState(INITIAL_FORM);
  const [feedback, setFeedback] = useState({ type: '', message: '' });
  const [locationSuggestions, setLocationSuggestions] = useState([]);
  const [isLocationAutocompleteLoading, setIsLocationAutocompleteLoading] = useState(false);
  const [isLocationInputFocused, setIsLocationInputFocused] = useState(false);
  const [isCreateAdFormVisible, setIsCreateAdFormVisible] = useState(false);

  const locationInputWrapperRef = useRef(null);

  const checkoutSessionId = searchParams.get('session_id');
  const checkoutState = searchParams.get('checkout');

  const loadAds = async () => {
    try {
      setLoading(true);
      const items = await adService.listMyAds();
      setAds(items);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let isMounted = true;

    const hydrate = async () => {
      if (checkoutSessionId) {
        try {
          const result = await adService.verifyCheckout(checkoutSessionId);
          if (isMounted) {
            setFeedback({ type: 'success', message: result?.message || 'Payment verified. Ad is pending approval.' });
          }
        } catch (error) {
          if (isMounted) {
            setFeedback({ type: 'danger', message: error instanceof Error ? error.message : 'Unable to verify checkout session.' });
          }
        } finally {
          if (isMounted) {
            const nextParams = new URLSearchParams(searchParams);
            nextParams.delete('session_id');
            nextParams.delete('checkout');
            setSearchParams(nextParams, { replace: true });
          }
        }
      } else if (checkoutState === 'cancelled' && isMounted) {
        setFeedback({ type: 'warning', message: 'Checkout cancelled. You can retry payment for eligible ads.' });
        const nextParams = new URLSearchParams(searchParams);
        nextParams.delete('checkout');
        setSearchParams(nextParams, { replace: true });
      }

      await loadAds();
    };

    void hydrate();

    return () => {
      isMounted = false;
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const stats = useMemo(() => {
    return {
      total: ads.length,
      approved: ads.filter((ad) => ad.workflowStatus === 'approved').length,
      pending: ads.filter((ad) => ad.workflowStatus === 'pending_approval').length,
      rejected: ads.filter((ad) => ad.workflowStatus === 'rejected').length,
    };
  }, [ads]);

  const selectedPlanSummary = useMemo(() => {
    const selectedPlan = PLAN_OPTIONS.find((plan) => plan.value === formData.billingPlan) || PLAN_OPTIONS[0];
    const nonDiscountTotalCents = BASE_MONTHLY_PRICE_CENTS * selectedPlan.durationMonths;
    const savingsCents = Math.max(0, nonDiscountTotalCents - selectedPlan.totalCents);

    return {
      ...selectedPlan,
      savingsCents,
    };
  }, [formData.billingPlan]);

  const handleSubmit = async (event) => {
    event.preventDefault();
    setIsSubmitting(true);
    setFeedback({ type: '', message: '' });

    try {
      const payload = {
        title: formData.title,
        description: formData.description,
        imageUrl: formData.imageUrl,
        targetUrl: formData.targetUrl,
        ctaLabel: formData.ctaLabel,
        billingPlan: formData.billingPlan,
        targetLocationName: formData.targetLocationName,
      };

      const result = await adService.createAdAndCheckout(payload);
      if (result?.checkoutUrl) {
        window.location.href = result.checkoutUrl;
        return;
      }

      setFeedback({ type: 'warning', message: 'Ad created but checkout URL is unavailable. Please retry payment from the ad list.' });
      await loadAds();
    } catch (error) {
      setFeedback({ type: 'danger', message: error instanceof Error ? error.message : 'Unable to create ad.' });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleImageUpload = async (event) => {
    const file = event.target.files?.[0];
    if (!file) {
      return;
    }

    setIsUploadingImage(true);
    setFeedback({ type: '', message: '' });

    try {
      const result = await adService.uploadAdImage(file);
      const uploadedUrl = result?.imagePath || result?.imageUrl || '';

      if (!uploadedUrl) {
        throw new Error('Upload succeeded but no image URL was returned.');
      }

      setFormData((prev) => ({ ...prev, imageUrl: uploadedUrl }));
      setFeedback({ type: 'success', message: 'Image uploaded successfully.' });
    } catch (error) {
      setFeedback({ type: 'danger', message: error instanceof Error ? error.message : 'Unable to upload image.' });
    } finally {
      setIsUploadingImage(false);
      event.target.value = '';
    }
  };

  const handleRetryPayment = async (ad) => {
    try {
      const result = await adService.createCheckoutSession(ad.id, ad.billingPlan);
      if (result?.checkoutUrl) {
        window.location.href = result.checkoutUrl;
      }
    } catch (error) {
      setFeedback({ type: 'danger', message: error instanceof Error ? error.message : 'Unable to start checkout.' });
    }
  };

  const handlePickLocationSuggestion = (suggestion) => {
    setFormData((prev) => ({ ...prev, targetLocationName: suggestion.label }));
    setLocationSuggestions([]);
    setIsLocationInputFocused(false);
  };

  useEffect(() => {
    const normalizedQuery = formData.targetLocationName.trim();
    if (normalizedQuery.length < 2) {
      setLocationSuggestions([]);
      setIsLocationAutocompleteLoading(false);
      return undefined;
    }

    let isCancelled = false;
    const timeoutId = setTimeout(async () => {
      setIsLocationAutocompleteLoading(true);

      try {
        const results = await searchSingaporeLocations(normalizedQuery);
        if (!isCancelled) {
          setLocationSuggestions(results);
        }
      } catch {
        if (!isCancelled) {
          setLocationSuggestions([]);
        }
      } finally {
        if (!isCancelled) {
          setIsLocationAutocompleteLoading(false);
        }
      }
    }, 300);

    return () => {
      isCancelled = true;
      clearTimeout(timeoutId);
    };
  }, [formData.targetLocationName]);

  useEffect(() => {
    const handleClickOutside = (event) => {
      if (locationInputWrapperRef.current && !locationInputWrapperRef.current.contains(event.target)) {
        setIsLocationInputFocused(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, []);

  return (
    <section className="py-4">
      <BrowserTitle title="Business Dashboard" />
      <PageHeader
        title="Business Advertisement Dashboard"
        subtitle="Create location-based ads and pay one-time based on your selected plan: Monthly, 6-Month (10% off), or 1-Year (20% off)."
        className="mb-4"
      />

      <div className="d-flex justify-content-end mb-3">
        <button
          type="button"
          className={`btn btn-sm ${isCreateAdFormVisible ? 'btn-outline-secondary' : 'btn-primary'}`}
          onClick={() => setIsCreateAdFormVisible((current) => !current)}
        >
          <i className={`bi ${isCreateAdFormVisible ? 'bi-eye-slash' : 'bi-plus-circle'} me-1`}></i>
          {isCreateAdFormVisible ? 'Hide Form' : 'Create New Advertisement'}
        </button>
      </div>

      {feedback.message && (
        <div className={`alert alert-${feedback.type || 'info'}`} role="alert">{feedback.message}</div>
      )}

      <div className="row g-3 mb-4">
        <div className="col-6 col-lg-3"><div className="card shadow-sm border-0"><div className="card-body"><div className="small text-muted">Total Ads</div><div className="h4 mb-0">{stats.total}</div></div></div></div>
        <div className="col-6 col-lg-3"><div className="card shadow-sm border-0"><div className="card-body"><div className="small text-muted">Approved</div><div className="h4 mb-0 text-success">{stats.approved}</div></div></div></div>
        <div className="col-6 col-lg-3"><div className="card shadow-sm border-0"><div className="card-body"><div className="small text-muted">Pending Review</div><div className="h4 mb-0 text-info">{stats.pending}</div></div></div></div>
        <div className="col-6 col-lg-3"><div className="card shadow-sm border-0"><div className="card-body"><div className="small text-muted">Rejected</div><div className="h4 mb-0 text-danger">{stats.rejected}</div></div></div></div>
      </div>

      {isCreateAdFormVisible && (
        <div className="card shadow-sm mb-4">
          <div className="card-header bg-white"><strong>Create New Ad</strong></div>
          <div className="card-body">
            <form className="row g-3" onSubmit={handleSubmit}>
            <div className="col-12 col-lg-6">
              <label className="form-label">Ad Title</label>
              <input className="form-control" value={formData.title} onChange={(event) => setFormData((prev) => ({ ...prev, title: event.target.value }))} required />
            </div>
            <div className="col-12 col-lg-6">
              <label className="form-label">CTA Label</label>
              <input className="form-control" value={formData.ctaLabel} onChange={(event) => setFormData((prev) => ({ ...prev, ctaLabel: event.target.value }))} />
            </div>
            <div className="col-12">
              <label className="form-label">Description</label>
              <textarea className="form-control" rows="2" value={formData.description} onChange={(event) => setFormData((prev) => ({ ...prev, description: event.target.value }))} />
            </div>
            <div className="col-12 col-lg-6">
              <label className="form-label">Ad Image</label>
              <input
                className="form-control"
                type="file"
                accept="image/png,image/jpeg,image/jpg,image/webp,image/gif"
                onChange={handleImageUpload}
                disabled={isUploadingImage}
              />
              <div className="form-text">
                Upload JPG, PNG, WEBP, or GIF (max 5MB). {isUploadingImage ? 'Uploading...' : ''}
              </div>
              <input
                className="form-control mt-2"
                type="text"
                placeholder="Uploaded image path or URL"
                value={formData.imageUrl}
                onChange={(event) => setFormData((prev) => ({ ...prev, imageUrl: event.target.value }))}
                required
              />
              {formData.imageUrl && (
                <img
                  src={adService.resolveAdImageUrl(formData.imageUrl)}
                  alt="Ad preview"
                  className="img-thumbnail mt-2"
                  style={{ maxHeight: '180px', objectFit: 'cover' }}
                />
              )}
            </div>
            <div className="col-12 col-lg-6">
              <label className="form-label">Target URL</label>
              <input className="form-control" type="url" placeholder="https://..." value={formData.targetUrl} onChange={(event) => setFormData((prev) => ({ ...prev, targetUrl: event.target.value }))} required />
            </div>

            <div className="col-12">
              <hr className="my-1" />
              <div className="small text-muted">Billing plan</div>
            </div>
            <div className="col-12">
              <div className="row g-3 align-items-stretch">
                <div className="col-12 col-xl-8">
                  <div className="row g-2">
                    {PLAN_OPTIONS.map((planOption) => {
                      const isSelected = formData.billingPlan === planOption.value;

                      return (
                        <div key={planOption.value} className="col-12 col-md-4">
                          <button
                            type="button"
                            className={`w-100 text-start btn ${isSelected ? 'btn-primary' : 'btn-outline-primary'}`}
                            onClick={() => setFormData((prev) => ({ ...prev, billingPlan: planOption.value }))}
                          >
                            <div className="fw-semibold">{planOption.label}</div>
                            <div className="small">{planOption.priceLabel}</div>
                            <div className="small opacity-75">{planOption.note}</div>
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="col-12 col-xl-4">
                  <div className="card border-primary h-100">
                    <div className="card-body bg-primary-subtle">
                      <div className="small text-uppercase fw-semibold text-primary mb-2">Checkout Summary</div>
                      <div className="small text-muted">You are paying one-time</div>
                      <div className="h4 mb-1">{formatCurrencyFromCents(selectedPlanSummary.totalCents)}</div>
                      <div className="small text-muted mb-2">for {selectedPlanSummary.label} plan</div>
                      <div className="small text-muted">Coverage: {selectedPlanSummary.durationMonths} month{selectedPlanSummary.durationMonths > 1 ? 's' : ''}</div>
                      {selectedPlanSummary.savingsCents > 0 && (
                        <div className="small text-success fw-semibold mt-2">
                          You save {formatCurrencyFromCents(selectedPlanSummary.savingsCents)} compared to monthly pricing.
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <div className="col-12">
              <hr className="my-1" />
              <div className="small text-muted">Optional location targeting</div>
            </div>
            <div className="col-12 col-lg-6">
              <label className="form-label">Location Name</label>
              <div className="position-relative" ref={locationInputWrapperRef}>
                <input
                  className="form-control"
                  placeholder="e.g. Orchard Road"
                  value={formData.targetLocationName}
                  onChange={(event) => {
                    setFormData((prev) => ({ ...prev, targetLocationName: event.target.value }));
                  }}
                  onFocus={() => setIsLocationInputFocused(true)}
                />
                {isLocationInputFocused && formData.targetLocationName.trim().length >= 2 && (
                  <div className="position-absolute top-100 start-0 end-0 mt-1" style={{ zIndex: 1060 }}>
                    <div className="list-group shadow-sm">
                      {isLocationAutocompleteLoading && (
                        <div className="list-group-item text-muted small">Searching locations...</div>
                      )}
                      {!isLocationAutocompleteLoading && locationSuggestions.map((suggestion) => (
                        <button
                          key={suggestion.id}
                          type="button"
                          className="list-group-item list-group-item-action text-start"
                          onClick={() => handlePickLocationSuggestion(suggestion)}
                        >
                          <div className="fw-semibold">{suggestion.name}</div>
                          <div className="small text-muted">{suggestion.address}</div>
                        </button>
                      ))}
                      {!isLocationAutocompleteLoading && locationSuggestions.length === 0 && (
                        <div className="list-group-item text-muted small">No matching location found in Singapore.</div>
                      )}
                    </div>
                  </div>
                )}
              </div>
              <div className="form-text">If provided, this ad is auto-matched to users searching within 3km of this location.</div>
            </div>

              <div className="col-12">
                <button type="submit" className="btn btn-primary" disabled={isSubmitting || isUploadingImage}>
                  {isSubmitting ? 'Preparing Checkout...' : `Create Ad & Pay (${formatBillingPlanLabel(formData.billingPlan)})`}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <div className="card shadow-sm">
        <div className="card-header bg-white d-flex justify-content-between align-items-center">
          <strong>My Ads</strong>
          <button type="button" className="btn btn-sm btn-outline-secondary" onClick={loadAds} disabled={loading}>
            <i className="bi bi-arrow-clockwise me-1"></i>Refresh
          </button>
        </div>
        <div className="card-body">
          {loading ? (
            <div className="text-center py-3"><div className="spinner-border text-primary" role="status"><span className="visually-hidden">Loading...</span></div></div>
          ) : ads.length === 0 ? (
            <p className="text-muted mb-0">No ads yet. Create your first ad to get started.</p>
          ) : (
            <div className="table-responsive">
              <table className="table table-sm align-middle mb-0">
                <thead className="table-light">
                  <tr>
                    <th>Ad</th>
                    <th>Plan</th>
                    <th>Status</th>
                    <th>Payment</th>
                    <th>Location</th>
                    <th>Updated</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  {ads.map((ad) => {
                    const statusMeta = STATUS_META[ad.workflowStatus] || STATUS_META.draft;
                    return (
                      <tr key={ad.id}>
                        <td>
                          <div className="fw-semibold">{ad.title}</div>
                          <div className="small text-muted">{ad.targetUrl}</div>
                          {ad.rejectionReason && (
                            <div className="small text-danger mt-1">Rejected: {ad.rejectionReason}</div>
                          )}
                        </td>
                        <td>
                          <span className="badge text-bg-light border">{formatBillingPlanLabel(ad.billingPlan)}</span>
                        </td>
                        <td><span className={`badge ${statusMeta.className}`}>{statusMeta.label}</span></td>
                        <td><span className="badge text-bg-light border text-uppercase">{ad.paymentStatus}</span></td>
                        <td>{ad.targetLocationName || 'All locations'}</td>
                        <td className="small text-muted">{ad.updatedAt ? new Date(ad.updatedAt).toLocaleString() : 'N/A'}</td>
                        <td>
                          {canRetryAdPayment(ad) && (
                            <button type="button" className="btn btn-sm btn-outline-primary" onClick={() => handleRetryPayment(ad)}>
                              Retry Payment
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

export default BusinessDashboardPage;