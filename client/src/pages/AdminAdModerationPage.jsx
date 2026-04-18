import { useEffect, useMemo, useState } from 'react';
import BrowserTitle from '../components/BrowserTitle';
import PageHeader from '../components/PageHeader';
import adService from '../services/adService';

const STATUS_CLASS = {
  draft: 'text-bg-secondary',
  pending_payment: 'text-bg-warning',
  pending_approval: 'text-bg-info',
  approved: 'text-bg-success',
  rejected: 'text-bg-danger',
  paused: 'text-bg-dark',
};

const STATUS_FILTERS = [
  { value: 'all', label: 'All' },
  { value: 'approved', label: 'Approved' },
  { value: 'pending_approval', label: 'Pending Approval' },
  { value: 'paused', label: 'Paused' },
  { value: 'rejected', label: 'Rejected' },
];

function getStatusLabel(status) {
  if (!status) {
    return 'Unknown';
  }

  return status
    .split('_')
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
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

function getPlanMonths(plan) {
  if (plan === 'six_month') {
    return 6;
  }

  if (plan === 'yearly') {
    return 12;
  }

  return 1;
}

function formatDateTime(value) {
  if (!value) {
    return 'TBD';
  }

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return 'TBD';
  }

  return date.toLocaleString();
}

function resolveCampaignSchedule(ad) {
  const startDate = ad?.reviewedAt ? new Date(ad.reviewedAt) : null;

  if (!startDate || Number.isNaN(startDate.getTime())) {
    return {
      startLabel: 'Starts after approval',
      endLabel: 'TBD',
    };
  }

  const endDate = new Date(startDate);
  endDate.setMonth(endDate.getMonth() + getPlanMonths(ad?.billingPlan));

  return {
    startLabel: formatDateTime(startDate),
    endLabel: formatDateTime(endDate),
  };
}

function AdminAdModerationPage() {
  const [ads, setAds] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [feedback, setFeedback] = useState({ type: '', message: '' });
  const [updatingId, setUpdatingId] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');

  const loadAds = async () => {
    try {
      setIsLoading(true);
      const items = await adService.adminListAds();
      setAds(items);
    } catch (error) {
      setFeedback({ type: 'danger', message: error instanceof Error ? error.message : 'Unable to load ads for moderation.' });
    } finally {
      setIsLoading(false);
    }
  };

  const filteredAds = useMemo(() => {
    if (statusFilter === 'all') {
      return ads;
    }

    return ads.filter((item) => item.workflowStatus === statusFilter);
  }, [ads, statusFilter]);

  useEffect(() => {
    void loadAds();
  }, []);

  const handleApprove = async (id) => {
    try {
      setUpdatingId(id);
      await adService.adminApproveAd(id);
      setFeedback({ type: 'success', message: 'Ad approved successfully.' });
      await loadAds();
    } catch (error) {
      setFeedback({ type: 'danger', message: error instanceof Error ? error.message : 'Failed to approve ad.' });
    } finally {
      setUpdatingId('');
    }
  };

  const handleUpdateStatus = async (id, status, successMessage) => {
    try {
      setUpdatingId(id);
      await adService.adminUpdateAdStatus(id, status);
      setFeedback({ type: 'success', message: successMessage });
      await loadAds();
    } catch (error) {
      setFeedback({ type: 'danger', message: error instanceof Error ? error.message : 'Failed to update ad status.' });
    } finally {
      setUpdatingId('');
    }
  };

  const handleReject = async (id) => {
    const reason = window.prompt('Enter rejection reason for the business owner:');
    if (!reason || !reason.trim()) {
      return;
    }

    const shouldRefund = window.confirm('Issue a Stripe refund if payment was already completed?');

    try {
      setUpdatingId(id);
      await adService.adminRejectAd(id, {
        reason: reason.trim(),
        issueRefund: shouldRefund,
      });
      setFeedback({ type: 'warning', message: shouldRefund ? 'Ad rejected and refund requested.' : 'Ad rejected.' });
      await loadAds();
    } catch (error) {
      setFeedback({ type: 'danger', message: error instanceof Error ? error.message : 'Failed to reject ad.' });
    } finally {
      setUpdatingId('');
    }
  };

  return (
    <section className="py-4">
      <BrowserTitle title="Admin Ad Moderation" />
      <PageHeader
        title="Ad Moderation"
        subtitle="View approved ads and manage ad status across all moderation states."
        className="mb-4"
      />

      {feedback.message && (
        <div className={`alert alert-${feedback.type || 'info'}`} role="alert">{feedback.message}</div>
      )}

      <div className="card shadow-sm border-0">
        <div className="card-header bg-white d-flex justify-content-between align-items-center">
          <strong>Ad List</strong>
          <button type="button" className="btn btn-sm btn-outline-secondary" onClick={loadAds} disabled={isLoading}>
            <i className="bi bi-arrow-clockwise me-1"></i>Refresh
          </button>
        </div>
        <div className="card-body">
          <div className="d-flex flex-wrap gap-2 mb-3">
            {STATUS_FILTERS.map((filter) => (
              <button
                key={filter.value}
                type="button"
                className={`btn btn-sm ${statusFilter === filter.value ? 'btn-primary' : 'btn-outline-primary'}`}
                onClick={() => setStatusFilter(filter.value)}
              >
                {filter.label}
              </button>
            ))}
          </div>

          {isLoading ? (
            <div className="text-center py-3"><div className="spinner-border text-primary" role="status"><span className="visually-hidden">Loading...</span></div></div>
          ) : filteredAds.length === 0 ? (
            <p className="text-muted mb-0">No ads found for the selected status.</p>
          ) : (
            <div className="table-responsive">
              <table className="table table-sm align-middle mb-0">
                <thead className="table-light">
                  <tr>
                    <th>Poster</th>
                    <th>Business</th>
                    <th>Ad</th>
                    <th>Target Location</th>
                    <th>Plan</th>
                    <th>Campaign Schedule</th>
                    <th>Status</th>
                    <th>Visibility</th>
                    <th>Payment</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredAds.map((ad) => {
                    const campaignSchedule = resolveCampaignSchedule(ad);

                    return (
                    <tr key={ad.id}>
                      <td>
                        {ad.imageUrl ? (
                          <img
                            src={adService.resolveAdImageUrl(ad.imageUrl)}
                            alt={`${ad.title} poster`}
                            className="rounded border"
                            style={{ width: '96px', height: '56px', objectFit: 'cover' }}
                          />
                        ) : (
                          <span className="small text-muted">No image</span>
                        )}
                      </td>
                      <td>
                        <div className="fw-semibold">{ad.business?.name || 'Business User'}</div>
                        <div className="small text-muted">{ad.business?.email || 'N/A'}</div>
                      </td>
                      <td>
                        <div className="fw-semibold">{ad.title}</div>
                        <div className="small text-muted text-truncate" style={{ maxWidth: '320px' }}>{ad.description || 'No description'}</div>
                      </td>
                      <td>
                        <div>{ad.targetLocationName || 'All locations'}</div>
                        <div className="small text-muted">Radius: {ad.targetLocationName ? (ad.targetRadiusKm || 3) : 'N/A'} km</div>
                      </td>
                      <td>
                        <span className="badge text-bg-light border">{formatBillingPlanLabel(ad.billingPlan)}</span>
                      </td>
                      <td>
                        <div className="small"><strong>Start:</strong> {campaignSchedule.startLabel}</div>
                        <div className="small"><strong>End:</strong> {campaignSchedule.endLabel}</div>
                      </td>
                      <td>
                        <span className={`badge ${STATUS_CLASS[ad.workflowStatus] || 'text-bg-secondary'}`}>
                          {getStatusLabel(ad.workflowStatus)}
                        </span>
                      </td>
                      <td>
                        <span className={`badge ${ad.isActive ? 'text-bg-success' : 'text-bg-secondary'}`}>
                          {ad.isActive ? 'Visible' : 'Hidden'}
                        </span>
                      </td>
                      <td>
                        <span className="badge text-bg-light border text-uppercase">{ad.paymentStatus}</span>
                      </td>
                      <td>
                        <div className="d-flex gap-2">
                          {ad.workflowStatus === 'pending_approval' && (
                            <>
                              <button
                                type="button"
                                className="btn btn-sm btn-success"
                                onClick={() => handleApprove(ad.id)}
                                disabled={updatingId === ad.id}
                              >
                                Approve
                              </button>
                              <button
                                type="button"
                                className="btn btn-sm btn-outline-danger"
                                onClick={() => handleReject(ad.id)}
                                disabled={updatingId === ad.id}
                              >
                                Reject
                              </button>
                            </>
                          )}

                          {ad.workflowStatus === 'approved' && (
                            <>
                              <button
                                type="button"
                                className="btn btn-sm btn-outline-warning"
                                onClick={() => handleUpdateStatus(ad.id, 'paused', 'Ad paused successfully.')}
                                disabled={updatingId === ad.id}
                              >
                                Hide
                              </button>
                              <button
                                type="button"
                                className="btn btn-sm btn-outline-danger"
                                onClick={() => handleReject(ad.id)}
                                disabled={updatingId === ad.id}
                              >
                                Reject
                              </button>
                            </>
                          )}

                          {ad.workflowStatus === 'paused' && (
                            <>
                              <button
                                type="button"
                                className="btn btn-sm btn-success"
                                onClick={() => handleUpdateStatus(ad.id, 'approved', 'Ad reactivated successfully.')}
                                disabled={updatingId === ad.id}
                              >
                                Resume
                              </button>
                              <button
                                type="button"
                                className="btn btn-sm btn-outline-danger"
                                onClick={() => handleReject(ad.id)}
                                disabled={updatingId === ad.id}
                              >
                                Reject
                              </button>
                            </>
                          )}

                          {ad.workflowStatus === 'rejected' && ad.paymentStatus === 'paid' && (
                            <button
                              type="button"
                              className="btn btn-sm btn-success"
                              onClick={() => handleUpdateStatus(ad.id, 'approved', 'Rejected ad re-approved successfully.')}
                              disabled={updatingId === ad.id}
                            >
                              Approve
                            </button>
                          )}

                          {(ad.workflowStatus === 'pending_payment' || ad.workflowStatus === 'draft') && (
                            <span className="small text-muted">Awaiting business payment or submission.</span>
                          )}
                        </div>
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

export default AdminAdModerationPage;