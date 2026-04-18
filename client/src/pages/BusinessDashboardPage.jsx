import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import BrowserTitle from '../components/BrowserTitle';
import PageHeader from '../components/PageHeader';
import adService from '../services/adService';

const PLAN_OPTIONS = [
  {
    value: 'monthly',
    label: 'Monthly',
    priceLabel: '$30 / month',
    note: 'Best for short campaigns',
  },
  {
    value: 'six_month',
    label: '6 Months',
    priceLabel: '$162 / 6 months',
    note: 'Save 10% compared to monthly',
  },
  {
    value: 'yearly',
    label: '1 Year',
    priceLabel: '$288 / year',
    note: 'Save 20% compared to monthly',
  },
];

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
  targetLatitude: '',
  targetLongitude: '',
  targetRadiusKm: '5',
};

const STATUS_META = {
  draft: { className: 'text-bg-secondary', label: 'Draft' },
  pending_payment: { className: 'text-bg-warning', label: 'Pending Payment' },
  pending_approval: { className: 'text-bg-info', label: 'Pending Approval' },
  approved: { className: 'text-bg-success', label: 'Approved' },
  rejected: { className: 'text-bg-danger', label: 'Rejected' },
  paused: { className: 'text-bg-dark', label: 'Paused' },
};

function toNumberOrNull(value) {
  if (value === '' || value === null || value === undefined) {
    return null;
  }

  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function BusinessDashboardPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [ads, setAds] = useState([]);
  const [loading, setLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isUploadingImage, setIsUploadingImage] = useState(false);
  const [formData, setFormData] = useState(INITIAL_FORM);
  const [feedback, setFeedback] = useState({ type: '', message: '' });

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
        setFeedback({ type: 'warning', message: 'Checkout cancelled. You can retry payment anytime.' });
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

      const lat = toNumberOrNull(formData.targetLatitude);
      const lng = toNumberOrNull(formData.targetLongitude);
      const radiusKm = toNumberOrNull(formData.targetRadiusKm);
      const hasLocationTargeting = lat !== null && lng !== null;

      if (hasLocationTargeting) {
        payload.targetLatitude = lat;
        payload.targetLongitude = lng;
        payload.targetRadiusKm = radiusKm || 5;
      }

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

  const handleRetryPayment = async (adId) => {
    try {
      const result = await adService.createCheckoutSession(adId);
      if (result?.checkoutUrl) {
        window.location.href = result.checkoutUrl;
      }
    } catch (error) {
      setFeedback({ type: 'danger', message: error instanceof Error ? error.message : 'Unable to start checkout.' });
    }
  };

  return (
    <section className="py-4">
      <BrowserTitle title="Business Dashboard" />
      <PageHeader
        title="Business Ad Dashboard"
        subtitle="Create location-based ads and choose Monthly, 6-Month (10% off), or 1-Year (20% off) billing plans."
        className="mb-4"
      />

      {feedback.message && (
        <div className={`alert alert-${feedback.type || 'info'}`} role="alert">{feedback.message}</div>
      )}

      <div className="row g-3 mb-4">
        <div className="col-6 col-lg-3"><div className="card shadow-sm border-0"><div className="card-body"><div className="small text-muted">Total Ads</div><div className="h4 mb-0">{stats.total}</div></div></div></div>
        <div className="col-6 col-lg-3"><div className="card shadow-sm border-0"><div className="card-body"><div className="small text-muted">Approved</div><div className="h4 mb-0 text-success">{stats.approved}</div></div></div></div>
        <div className="col-6 col-lg-3"><div className="card shadow-sm border-0"><div className="card-body"><div className="small text-muted">Pending Review</div><div className="h4 mb-0 text-info">{stats.pending}</div></div></div></div>
        <div className="col-6 col-lg-3"><div className="card shadow-sm border-0"><div className="card-body"><div className="small text-muted">Rejected</div><div className="h4 mb-0 text-danger">{stats.rejected}</div></div></div></div>
      </div>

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

            <div className="col-12">
              <hr className="my-1" />
              <div className="small text-muted">Optional location targeting</div>
            </div>
            <div className="col-12 col-lg-4">
              <label className="form-label">Location Name</label>
              <input className="form-control" placeholder="e.g. Orchard Road" value={formData.targetLocationName} onChange={(event) => setFormData((prev) => ({ ...prev, targetLocationName: event.target.value }))} />
            </div>
            <div className="col-12 col-sm-6 col-lg-3">
              <label className="form-label">Latitude</label>
              <input className="form-control" type="number" step="0.000001" value={formData.targetLatitude} onChange={(event) => setFormData((prev) => ({ ...prev, targetLatitude: event.target.value }))} />
            </div>
            <div className="col-12 col-sm-6 col-lg-3">
              <label className="form-label">Longitude</label>
              <input className="form-control" type="number" step="0.000001" value={formData.targetLongitude} onChange={(event) => setFormData((prev) => ({ ...prev, targetLongitude: event.target.value }))} />
            </div>
            <div className="col-12 col-lg-2">
              <label className="form-label">Radius (km)</label>
              <input className="form-control" type="number" step="0.1" value={formData.targetRadiusKm} onChange={(event) => setFormData((prev) => ({ ...prev, targetRadiusKm: event.target.value }))} />
            </div>

            <div className="col-12">
              <button type="submit" className="btn btn-primary" disabled={isSubmitting || isUploadingImage}>
                {isSubmitting ? 'Preparing Checkout...' : `Create Ad & Subscribe (${formatBillingPlanLabel(formData.billingPlan)})`}
              </button>
            </div>
          </form>
        </div>
      </div>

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
                          {ad.workflowStatus !== 'approved' && ad.paymentStatus !== 'paid' && (
                            <button type="button" className="btn btn-sm btn-outline-primary" onClick={() => handleRetryPayment(ad.id)}>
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