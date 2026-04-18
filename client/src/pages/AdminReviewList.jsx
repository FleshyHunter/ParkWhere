import { useEffect, useMemo, useState } from 'react';
import reviewService from '../services/reviewService';
import PageHeader from '../components/PageHeader';

const SOURCE_FILTERS = [
  { value: '', label: 'All Sources', buttonClass: 'btn-outline-secondary' },
  { value: 'HDB', label: 'HDB', buttonClass: 'btn-outline-success' },
  { value: 'LTA', label: 'LTA', buttonClass: 'btn-outline-primary' },
  { value: 'URA', label: 'URA', buttonClass: 'btn-outline-dark' },
];

const RATING_FILTERS = [
  { value: '', label: 'All Ratings', buttonClass: 'btn-outline-secondary' },
  { value: 5, label: '5 Stars', buttonClass: 'btn-outline-warning' },
  { value: 4, label: '4 Stars', buttonClass: 'btn-outline-warning' },
  { value: 3, label: '3 Stars', buttonClass: 'btn-outline-warning' },
  { value: 2, label: '2 Stars', buttonClass: 'btn-outline-warning' },
  { value: 1, label: '1 Star', buttonClass: 'btn-outline-warning' },
];

function getDynamicReviewBoxStyle(reviewBody) {
  const text = String(reviewBody || '');
  const explicitLineCount = text.split('\n').length;
  const wrappedLineEstimate = Math.ceil(text.length / 95);
  const estimatedLines = Math.max(1, explicitLineCount, wrappedLineEstimate);
  const estimatedMinHeightPx = Math.max(88, Math.min(240, (estimatedLines * 22) + 16));

  return {
    whiteSpace: 'pre-wrap',
    overflowWrap: 'anywhere',
    wordBreak: 'break-word',
    minHeight: `${estimatedMinHeightPx}px`,
    maxHeight: '55vh',
    overflowY: 'auto',
    overflowX: 'hidden',
  };
}

function AdminReviewList() {
  const [reviews, setReviews] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [selectedSource, setSelectedSource] = useState('');
  const [selectedRating, setSelectedRating] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [flaggedReviewIds, setFlaggedReviewIds] = useState([]);
  const [selectedReview, setSelectedReview] = useState(null);

  const fetchReviews = async () => {
    try {
      setLoading(true);
      const data = await reviewService.adminListAll();
      setReviews(data || []);
      setError(null);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchReviews();
  }, []);

  const handleSearchSubmit = (event) => {
    event.preventDefault();
    setSearchQuery(searchInput.trim().toLowerCase());
  };

  const filteredReviews = useMemo(
    () => reviews.filter((review) => {
      if (selectedSource && review.carparkSource !== selectedSource) {
        return false;
      }

      if (selectedRating !== '' && Number(review.rating) !== Number(selectedRating)) {
        return false;
      }

      if (searchQuery) {
        const haystack = [
          review.carparkName,
          review.carparkId,
          review.carparkSource,
          review.userName,
          review.userEmail,
          review.title,
          review.body,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();

        if (!haystack.includes(searchQuery)) {
          return false;
        }
      }

      return true;
    }),
    [reviews, searchQuery, selectedRating, selectedSource],
  );

  const handleDelete = async (id) => {
    if (!window.confirm('Delete this review? This cannot be undone.')) return;
    try {
      await reviewService.adminDelete(id);
      fetchReviews();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleViewReview = (review) => {
    setSelectedReview(review);
  };

  const handleFlagReview = (reviewId) => {
    if (flaggedReviewIds.includes(reviewId)) {
      return;
    }

    if (!window.confirm('Flag this review for follow-up?')) {
      return;
    }

    setFlaggedReviewIds((prev) => [...prev, reviewId]);
  };

  if (loading) {
    return (
      <div className="container py-5 text-center">
        <div className="spinner-border text-primary" role="status">
          <span className="visually-hidden">Loading...</span>
        </div>
        <p className="mt-3 text-muted">Loading reviews...</p>
      </div>
    );
  }

  return (
    <div className="container py-4">
      <PageHeader
        title="Reviews Moderation"
        subtitle={`Total reviews: ${reviews.length}`}
        actions={(
          <button className="btn btn-outline-primary" onClick={fetchReviews}>
            <i className="bi bi-arrow-clockwise me-2"></i>Refresh
          </button>
        )}
        className="mb-4"
      />

      {error && (
        <div className="alert alert-danger d-flex align-items-center" role="alert">
          <i className="bi bi-exclamation-triangle-fill me-2"></i>
          <div><strong>Error:</strong> {error}</div>
        </div>
      )}

      {reviews.length > 0 && (
        <div className="card border-0 shadow-sm mb-4">
          <div className="card-body">
            <div className="row g-3 align-items-center mb-3">
              <div className="col-12 col-xl-6">
                <div className="d-flex flex-nowrap gap-2 overflow-auto pb-1" role="group" aria-label="Filter by source">
                  {SOURCE_FILTERS.map((filter) => (
                    <button
                      key={filter.label}
                      type="button"
                      className={`btn btn-sm text-nowrap flex-shrink-0 ${selectedSource === filter.value ? 'btn-primary' : filter.buttonClass}`}
                      onClick={() => setSelectedSource(filter.value)}
                    >
                      {filter.label}
                    </button>
                  ))}
                </div>
              </div>
              <div className="col-12 col-xl-6">
                <div className="d-flex flex-nowrap gap-2 overflow-auto pb-1 justify-content-xl-end" role="group" aria-label="Filter by rating">
                  {RATING_FILTERS.map((filter) => (
                    <button
                      key={filter.label}
                      type="button"
                      className={`btn btn-sm text-nowrap flex-shrink-0 ${String(selectedRating) === String(filter.value) ? 'btn-warning' : filter.buttonClass}`}
                      onClick={() => setSelectedRating(filter.value)}
                    >
                      {filter.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="text-end">
              <small className="text-muted">
                Showing <strong>{filteredReviews.length}</strong> of <strong>{reviews.length}</strong> reviews
              </small>
            </div>

            <form className="input-group mt-3" onSubmit={handleSearchSubmit}>
              <span className="input-group-text bg-white"><i className="bi bi-search"></i></span>
              <input
                type="text"
                className="form-control"
                id="searchReview"
                placeholder="Search by carpark, source, user, title, or body..."
                value={searchInput}
                onChange={(event) => setSearchInput(event.target.value)}
              />
              <button className="btn btn-outline-primary" type="submit">Search</button>
            </form>
          </div>
        </div>
      )}

      {reviews.length === 0 ? (
        <div className="text-center py-5">
          <i className="bi bi-chat-square-text display-1 text-secondary"></i>
          <p className="lead text-muted mt-3">No reviews yet.</p>
        </div>
      ) : filteredReviews.length === 0 ? (
        <div className="text-center py-5">
          <i className="bi bi-funnel display-1 text-secondary"></i>
          <p className="lead text-muted mt-3">No reviews match the selected filters.</p>
        </div>
      ) : (
        <div className="table-responsive">
          <table className="table table-striped table-hover align-middle">
            <thead className="table-light">
              <tr>
                <th>Carpark</th>
                <th>Source</th>
                <th>User</th>
                <th>Rating</th>
                <th>Title</th>
                <th style={{ width: 220 }}>Review</th>
                <th>Created</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {filteredReviews.map((r) => (
                <tr key={r._id}>
                  <td>
                    <div className="fw-semibold">{r.carparkName || r.carparkId}</div>
                  </td>
                  <td><span className="badge bg-secondary">{r.carparkSource}</span></td>
                  <td>
                    <div>{r.userName}</div>
                    <div className="text-muted small">{r.userEmail}</div>
                  </td>
                  <td>{r.rating} <i className="bi bi-star-fill text-warning"></i></td>
                  <td>{r.title || <span className="text-muted">—</span>}</td>
                  <td style={{ width: 220, maxWidth: 220 }}>
                    <div
                      className="text-truncate"
                      style={{ maxWidth: 200 }}
                      title={r.body || ''}
                    >
                      {r.body}
                    </div>
                  </td>
                  <td className="text-muted small">{r.createdAt ? new Date(r.createdAt).toLocaleString() : 'N/A'}</td>
                  <td>
                    <div className="d-flex flex-nowrap align-items-center gap-2">
                      <button
                        className="btn btn-sm btn-outline-secondary d-inline-flex align-items-center text-nowrap"
                        onClick={() => handleViewReview(r)}
                      >
                        <i className="bi bi-eye me-1"></i>
                        View
                      </button>
                      <button
                        className={`btn btn-sm ${flaggedReviewIds.includes(r._id) ? 'btn-danger' : 'btn-outline-danger'}`}
                        onClick={() => handleFlagReview(r._id)}
                        disabled={flaggedReviewIds.includes(r._id)}
                        aria-label={flaggedReviewIds.includes(r._id) ? 'Flagged' : 'Flag review'}
                        title={flaggedReviewIds.includes(r._id) ? 'Flagged' : 'Flag review'}
                      >
                        <i className="bi bi-flag"></i>
                      </button>
                      <button
                        className="btn btn-sm btn-outline-danger"
                        onClick={() => handleDelete(r._id)}
                        aria-label="Delete review"
                        title="Delete review"
                      >
                        <i className="bi bi-trash"></i>
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {selectedReview && (
        <div className="modal d-block bg-dark bg-opacity-50" onClick={() => setSelectedReview(null)}>
          <div className="modal-dialog modal-dialog-centered modal-lg" onClick={(event) => event.stopPropagation()}>
            <div className="modal-content">
              <div className="modal-header">
                <h5 className="modal-title">
                  <i className="bi bi-chat-left-text me-2"></i>
                  Review Details
                </h5>
                <button type="button" className="btn-close" onClick={() => setSelectedReview(null)}></button>
              </div>
              <div className="modal-body">
                <dl className="row mb-0">
                  <dt className="col-sm-3">Carpark</dt>
                  <dd className="col-sm-9">{selectedReview.carparkName || selectedReview.carparkId}</dd>

                  <dt className="col-sm-3">Source</dt>
                  <dd className="col-sm-9">{selectedReview.carparkSource || 'N/A'}</dd>

                  <dt className="col-sm-3">User</dt>
                  <dd className="col-sm-9">
                    <div>{selectedReview.userName || 'Unknown'}</div>
                    <div className="text-muted small">{selectedReview.userEmail || 'N/A'}</div>
                  </dd>

                  <dt className="col-sm-3">Rating</dt>
                  <dd className="col-sm-9">{selectedReview.rating ?? 'N/A'}</dd>

                  <dt className="col-sm-3">Title</dt>
                  <dd className="col-sm-9">{selectedReview.title || '—'}</dd>

                  <dt className="col-sm-3">Created</dt>
                  <dd className="col-sm-9">{selectedReview.createdAt ? new Date(selectedReview.createdAt).toLocaleString() : 'N/A'}</dd>

                  <dt className="col-sm-3">Review</dt>
                  <dd className="col-sm-9">
                    <div className="border rounded p-3 bg-light-subtle" style={getDynamicReviewBoxStyle(selectedReview.body)}>
                      {selectedReview.body || '—'}
                    </div>
                    <div className="text-muted small mt-2">
                      Length: {String(selectedReview.body || '').length} characters
                    </div>
                  </dd>
                </dl>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-secondary" onClick={() => setSelectedReview(null)}>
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

export default AdminReviewList;
