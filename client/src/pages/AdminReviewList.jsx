import { useEffect, useState } from 'react';
import BrowserTitle from '../components/BrowserTitle';
import reviewService from '../services/reviewService';
import PageHeader from '../components/PageHeader';

const DEFAULT_LIMIT = 5;
const MAX_LIMIT = 200;

const FLAG_FILTERS = [
  { value: '', label: 'All Reviews', buttonClass: 'btn-outline-secondary' },
  { value: 'flagged', label: 'Flagged Only', buttonClass: 'btn-outline-danger' },
];

const PROFANITY_FILTERS = [
  { value: '', label: 'All Bodies', buttonClass: 'btn-outline-secondary' },
  { value: 'profanity', label: 'Profanity Search', buttonClass: 'btn-outline-dark' },
];

const PROFANITY_DICTIONARY = [
  'fuck',
  'fk',
  'fucking',
  'fking',
  'shit',
  'shity',
  'shitty',
  'ass',
  'asshole',
  'trash',
  'garbage',
];

const SORTED_PROFANITY_TERMS = [...PROFANITY_DICTIONARY].sort((a, b) => b.length - a.length);

const REVIEW_SOURCE_META = {
  google: { badgeClass: 'bg-info text-dark', label: 'Google' },
  internal: { badgeClass: 'bg-secondary', label: 'Internal' },
  hdb: { badgeClass: 'bg-primary', label: 'HDB' },
  ura: { badgeClass: 'bg-warning text-dark', label: 'URA' },
  lta: { badgeClass: 'bg-success', label: 'LTA' },
};

function parsePositiveInt(value, fallback) {
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function clampLimit(value) {
  return Math.min(parsePositiveInt(value, DEFAULT_LIMIT), MAX_LIMIT);
}

function getPaginationWindow(currentPage, totalPages) {
  const startPage = Math.max(1, currentPage - 2);
  const endPage = Math.min(totalPages, currentPage + 2);
  return Array.from({ length: endPage - startPage + 1 }, (_, index) => startPage + index);
}

function isProfaneToken(token) {
  const lowerToken = String(token || '').toLowerCase();
  if (!lowerToken) return false;

  return SORTED_PROFANITY_TERMS.some((blockedWord) => lowerToken.includes(blockedWord));
}

function containsProfanity(text) {
  return String(text || '').split(/\s+/).some((token) => isProfaneToken(token));
}

function escapeRegExp(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function censorToken(token) {
  let censoredToken = token;

  SORTED_PROFANITY_TERMS.forEach((blockedWord) => {
    const regex = new RegExp(escapeRegExp(blockedWord), 'gi');
    censoredToken = censoredToken.replace(regex, (match) => '*'.repeat(match.length));
  });

  return censoredToken;
}

function censorProfanity(text) {
  return String(text || '').replace(/\S+/g, (token) => censorToken(token));
}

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

function formatReviewDate(value) {
  if (!value) return 'N/A';

  return new Intl.DateTimeFormat('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(value));
}

function AdminReviewList() {
  const [reviews, setReviews] = useState([]);
  const [stats, setStats] = useState({
    totalReviews: 0,
    flaggedReviews: 0,
    profaneReviews: 0,
    averageRating: '0.0',
  });
  const [pagination, setPagination] = useState({
    page: 1,
    limit: DEFAULT_LIMIT,
    totalPages: 1,
    totalRecords: 0,
    hasPrev: false,
    hasNext: false,
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [selectedFlagFilter, setSelectedFlagFilter] = useState('');
  const [selectedProfanityFilter, setSelectedProfanityFilter] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedReview, setSelectedReview] = useState(null);
  const [limit, setLimit] = useState(DEFAULT_LIMIT);
  const [limitInput, setLimitInput] = useState(String(DEFAULT_LIMIT));
  const [currentPage, setCurrentPage] = useState(1);

  const fetchReviews = async () => {
    try {
      setLoading(true);
      const data = await reviewService.adminListAll({
        page: currentPage,
        limit,
        q: searchQuery,
        flag: selectedFlagFilter,
        profanity: selectedProfanityFilter,
      });
      setReviews(data?.reviews || []);
      setStats(data?.stats || {
        totalReviews: 0,
        flaggedReviews: 0,
        profaneReviews: 0,
        averageRating: '0.0',
      });
      setPagination(data?.pagination || {
        page: 1,
        limit,
        totalPages: 1,
        totalRecords: 0,
        hasPrev: false,
        hasNext: false,
      });
      if (data?.pagination?.page && data.pagination.page !== currentPage) {
        setCurrentPage(data.pagination.page);
      }
      setError(null);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchReviews();
  }, [currentPage, limit, searchQuery, selectedFlagFilter, selectedProfanityFilter]);

  const handleSearchSubmit = (event) => {
    event.preventDefault();
    setSearchQuery(searchInput.trim().toLowerCase());
    setCurrentPage(1);
  };

  const handleLimitSubmit = (event) => {
    event.preventDefault();
    setLimit(clampLimit(limitInput));
    setCurrentPage(1);
  };

  const handleFlagFilter = (value) => {
    setSelectedFlagFilter(value);
    setCurrentPage(1);
  };

  const handleProfanityFilter = (value) => {
    setSelectedProfanityFilter(value);
    setCurrentPage(1);
  };
  const paginationPages = getPaginationWindow(pagination.page, pagination.totalPages);

  const handleDelete = async (id) => {
    if (!window.confirm('Delete this review? This cannot be undone.')) return;
    try {
      await reviewService.adminDelete(id);
      if (selectedReview?._id === id) {
        setSelectedReview(null);
      }
      if (reviews.length === 1 && pagination.page > 1) {
        setCurrentPage((prev) => prev - 1);
      } else {
        fetchReviews();
      }
    } catch (err) {
      setError(err.message);
    }
  };

  const handleViewReview = (review) => {
    setSelectedReview(review);
  };

  const handleFlagReview = async (reviewId) => {
    const isAlreadyFlagged = reviews.some((review) => review._id === reviewId && review.flagged)
      || (selectedReview?._id === reviewId && selectedReview.flagged);

    if (isAlreadyFlagged) {
      return;
    }

    if (!window.confirm('Flag this review for follow-up?')) {
      return;
    }

    try {
      await reviewService.adminFlag(reviewId);
      if (selectedReview?._id === reviewId) {
        setSelectedReview((prev) => (prev ? { ...prev, flagged: true } : prev));
      }
      fetchReviews();
    } catch (err) {
      setError(err.message);
    }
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

  if (error) {
    return (
      <>
        <BrowserTitle title="Admin Review List" />
        <div className="container py-5">
          <div className="alert alert-danger d-flex align-items-center" role="alert">
            <i className="bi bi-exclamation-triangle-fill me-2"></i>
            <div><strong>Error:</strong> {error}</div>
          </div>
          <button className="btn btn-primary" onClick={fetchReviews}>
            <i className="bi bi-arrow-clockwise me-2"></i>
            Retry
          </button>
        </div>
      </>
    );
  }

  return (
    <>
      <BrowserTitle title="Admin Review List" />
      <div className="container py-4">
      <PageHeader
        title="Reviews Moderation"
        subtitle={`Total reviews: ${stats.totalReviews}`}
        actions={(
          <button className="btn btn-outline-primary" onClick={fetchReviews}>
            <i className="bi bi-arrow-clockwise me-2"></i>Refresh
          </button>
        )}
        className="mb-4"
      />

      <div className="row g-3 mb-4">
        <div className="col-md-3">
          <div className="card border-0 shadow-sm h-100">
            <div className="card-body">
              <div className="d-flex align-items-center">
                <div className="flex-shrink-0">
                  <div className="bg-primary bg-opacity-10 rounded p-3">
                    <i className="bi bi-chat-square-text text-primary fs-4"></i>
                  </div>
                </div>
                <div className="flex-grow-1 ms-3">
                  <h6 className="text-muted mb-1">Total Reviews</h6>
                  <h3 className="mb-0">{stats.totalReviews}</h3>
                </div>
              </div>
            </div>
          </div>
        </div>
        <div className="col-md-3">
          <div className="card border-0 shadow-sm h-100">
            <div className="card-body">
              <div className="d-flex align-items-center">
                <div className="flex-shrink-0">
                  <div className="bg-danger bg-opacity-10 rounded p-3">
                    <i className="bi bi-flag text-danger fs-4"></i>
                  </div>
                </div>
                <div className="flex-grow-1 ms-3">
                  <h6 className="text-muted mb-1">Flagged</h6>
                  <h3 className="mb-0">{stats.flaggedReviews}</h3>
                </div>
              </div>
            </div>
          </div>
        </div>
        <div className="col-md-3">
          <div className="card border-0 shadow-sm h-100">
            <div className="card-body">
              <div className="d-flex align-items-center">
                <div className="flex-shrink-0">
                  <div className="bg-dark bg-opacity-10 rounded p-3">
                    <i className="bi bi-shield-exclamation text-dark fs-4"></i>
                  </div>
                </div>
                <div className="flex-grow-1 ms-3">
                  <h6 className="text-muted mb-1">Profanity Matches</h6>
                  <h3 className="mb-0">{stats.profaneReviews}</h3>
                </div>
              </div>
            </div>
          </div>
        </div>
        <div className="col-md-3">
          <div className="card border-0 shadow-sm h-100">
            <div className="card-body">
              <div className="d-flex align-items-center">
                <div className="flex-shrink-0">
                  <div className="bg-warning bg-opacity-10 rounded p-3">
                    <i className="bi bi-star-fill text-warning fs-4"></i>
                  </div>
                </div>
                <div className="flex-grow-1 ms-3">
                  <h6 className="text-muted mb-1">Avg Rating</h6>
                  <h3 className="mb-0">{stats.averageRating}</h3>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {stats.totalReviews > 0 && (
        <>
          <div className="card border-0 shadow-sm mb-4">
            <div className="card-body">
              <form className="row g-3 align-items-end" onSubmit={handleLimitSubmit}>
                <div className="col-12 col-md-6 col-lg-4 col-xxl-3">
                  <div className="input-group">
                    <label className="input-group-text" htmlFor="reviewsPerPage">Records Per Page</label>
                    <input
                      id="reviewsPerPage"
                      type="number"
                      min="1"
                      max={MAX_LIMIT}
                      className="form-control"
                      value={limitInput}
                      onChange={(event) => setLimitInput(event.target.value)}
                      required
                    />
                    <button type="submit" className="btn btn-outline-primary">
                      <i className="bi bi-check2-circle me-2"></i>
                      Apply
                    </button>
                  </div>
                </div>
                <div className="col-12 col-md-6 col-lg-8 col-xxl-9 text-md-end">
                  <small className="text-muted">
                    Page <strong>{pagination.page}</strong> of <strong>{pagination.totalPages}</strong>
                  </small>
                </div>
              </form>
            </div>
          </div>

          <div className="card border-0 shadow-sm mb-4">
            <div className="card-body">
              <div className="row g-2 align-items-center mb-3">
                <div className="col-12 col-lg-6">
                  <div className="d-flex flex-wrap gap-2" role="group" aria-label="Review status filters">
                    {FLAG_FILTERS.map((filter) => (
                      <button
                        key={filter.label}
                        type="button"
                        className={`btn text-nowrap flex-shrink-0 ${
                          selectedFlagFilter === filter.value
                            ? (filter.value === 'flagged' ? 'btn-danger' : 'btn-primary')
                            : filter.buttonClass
                        }`}
                        onClick={() => handleFlagFilter(filter.value)}
                      >
                        {filter.label}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="col-12 col-lg-6">
                  <div className="d-flex flex-wrap justify-content-lg-end gap-2" role="group" aria-label="Review profanity filters">
                    {PROFANITY_FILTERS.map((filter) => (
                      <button
                        key={filter.label}
                        type="button"
                        className={`btn text-nowrap flex-shrink-0 ${
                          selectedProfanityFilter === filter.value
                            ? (filter.value === 'profanity' ? 'btn-dark' : 'btn-primary')
                            : filter.buttonClass
                        }`}
                        onClick={() => handleProfanityFilter(filter.value)}
                      >
                        {filter.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <form className="input-group" onSubmit={handleSearchSubmit}>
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
        </>
      )}

      {stats.totalReviews === 0 ? (
        <div className="card border-0 shadow-sm">
          <div className="card-body text-center py-5">
            <div className="mb-4">
              <i className="bi bi-chat-square-text text-muted" style={{ fontSize: '5rem', opacity: 0.3 }}></i>
            </div>
            <h4 className="mb-3">No Reviews Yet</h4>
            <p className="text-muted mb-0">Reviews will appear here once users start submitting them.</p>
          </div>
        </div>
      ) : reviews.length === 0 ? (
        <div className="card border-0 shadow-sm">
          <div className="card-body text-center py-5">
            <div className="mb-4">
              <i className="bi bi-funnel text-muted" style={{ fontSize: '5rem', opacity: 0.3 }}></i>
            </div>
            <h4 className="mb-3">No Matching Reviews</h4>
            <p className="text-muted mb-0">Try adjusting the search, filters, or page size.</p>
          </div>
        </div>
      ) : (
        <>
          <div className="row g-4" id="reviewsContainer">
            {reviews.map((review) => {
              const censoredBody = censorProfanity(review.body);
              const reviewSourceKey = String(review.carparkSource || '').toLowerCase();
              const sourceMeta = REVIEW_SOURCE_META[reviewSourceKey] || {
                badgeClass: 'bg-secondary',
                label: review.carparkSource || 'Unknown',
              };

              return (
                <div key={review._id} className="col-12 review-card">
                  <div className="card border-0 shadow-sm h-100">
                    <div className="card-header bg-white">
                      <div className="d-flex justify-content-between align-items-center gap-3 flex-wrap">
                        <h5 className="mb-0 text-break">
                          <i className="bi bi-car-front me-2"></i>
                          {review.carparkName || review.carparkId}
                        </h5>
                        <div className="d-flex align-items-center gap-2 flex-wrap">
                          <span className={`badge ${sourceMeta.badgeClass}`}>{sourceMeta.label}</span>
                          {review.flagged && (
                            <span className="badge bg-danger">Flagged</span>
                          )}
                        </div>
                      </div>
                    </div>
                    <div className="card-body">
                      <div className="row g-3 align-items-start">
                        <div className="col-sm-12 col-md-9">
                          <div className="row g-3 mb-3 mb-md-0">
                            <div className="col-sm-6 col-lg-3">
                              <div className="d-flex align-items-start">
                                <i className="bi bi-person text-primary me-2 mt-1"></i>
                                <div>
                                  <p className="text-muted small mb-1">User</p>
                                  <p className="mb-0 fw-semibold text-break">{review.userName || 'Unknown'}</p>
                                  <p className="mb-0 text-muted small text-break">{review.userEmail || 'N/A'}</p>
                                </div>
                              </div>
                            </div>
                            <div className="col-sm-6 col-lg-2">
                              <div className="d-flex align-items-start">
                                <i className="bi bi-star-fill text-warning me-2 mt-1"></i>
                                <div>
                                  <p className="text-muted small mb-1">Rating</p>
                                  <p className="mb-0 fw-semibold">{review.rating ?? 'N/A'}</p>
                                </div>
                              </div>
                            </div>
                            <div className="col-sm-6 col-lg-3">
                              <div className="d-flex align-items-start">
                                <i className="bi bi-type text-success me-2 mt-1"></i>
                                <div>
                                  <p className="text-muted small mb-1">Title</p>
                                  <p className="mb-0 fw-semibold text-break">{review.title || '—'}</p>
                                </div>
                              </div>
                            </div>
                            <div className="col-sm-6 col-lg-4">
                              <div className="d-flex align-items-start">
                                <i className="bi bi-calendar-plus text-info me-2 mt-1"></i>
                                <div>
                                  <p className="text-muted small mb-1">Created</p>
                                  <p className="mb-0 fw-semibold">{formatReviewDate(review.createdAt)}</p>
                                </div>
                              </div>
                            </div>
                            <div className="col-12">
                              <div className="border rounded-3 p-3 bg-body-tertiary h-100">
                                <p className="text-muted small mb-2">Review</p>
                                <p className="mb-0" style={getDynamicReviewBoxStyle(censoredBody)}>{censoredBody || '—'}</p>
                              </div>
                            </div>
                          </div>
                        </div>

                        <div className="col-sm-12 col-md-3 d-flex align-items-center justify-content-md-end">
                          <div className="btn-group flex-wrap" role="group">
                            <button
                              type="button"
                              className="btn btn-outline-secondary"
                              onClick={() => handleViewReview(review)}
                            >
                              <i className="bi bi-eye me-1"></i>
                              View
                            </button>
                            <button
                              type="button"
                              className={`btn ${review.flagged ? 'btn-danger' : 'btn-outline-danger'}`}
                              onClick={() => handleFlagReview(review._id)}
                              disabled={review.flagged}
                              aria-label={review.flagged ? 'Flagged' : 'Flag review'}
                              title={review.flagged ? 'Flagged' : 'Flag review'}
                            >
                              <i className="bi bi-flag me-1"></i>
                              {review.flagged ? 'Flagged' : 'Flag'}
                            </button>
                            <button
                              type="button"
                              className="btn btn-outline-danger"
                              onClick={() => handleDelete(review._id)}
                              aria-label="Delete review"
                              title="Delete review"
                            >
                              <i className="bi bi-trash me-1"></i>
                              Delete
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="card border-0 shadow-sm mt-4">
            <div className="card-footer bg-white border-top">
              <div className="d-flex justify-content-end align-items-center flex-wrap gap-2">
                <small className="text-muted">
                  <i className="bi bi-info-circle me-1"></i>
                  Use search and filters to find specific reviews
                </small>
              </div>
            </div>
          </div>

          {pagination.totalPages > 1 && (
            <nav aria-label="Reviews pagination" className="mt-4">
              <ul className="pagination justify-content-center flex-wrap">
                <li className={`page-item ${pagination.hasPrev ? '' : 'disabled'}`}>
                  <button
                    type="button"
                    className="page-link"
                    onClick={() => setCurrentPage((prev) => prev - 1)}
                    disabled={!pagination.hasPrev}
                    aria-label="Previous"
                  >
                    <span aria-hidden="true">&laquo;</span>
                  </button>
                </li>
                {paginationPages.map((pageNumber) => (
                  <li key={pageNumber} className={`page-item ${pageNumber === pagination.page ? 'active' : ''}`}>
                    <button
                      type="button"
                      className="page-link"
                      onClick={() => setCurrentPage(pageNumber)}
                    >
                      {pageNumber}
                    </button>
                  </li>
                ))}
                <li className={`page-item ${pagination.hasNext ? '' : 'disabled'}`}>
                  <button
                    type="button"
                    className="page-link"
                    onClick={() => setCurrentPage((prev) => prev + 1)}
                    disabled={!pagination.hasNext}
                    aria-label="Next"
                  >
                    <span aria-hidden="true">&raquo;</span>
                  </button>
                </li>
              </ul>
            </nav>
          )}
        </>
      )}

      </div>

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
                      {censorProfanity(selectedReview.body) || '—'}
                    </div>
                    <div className="text-muted small mt-2">
                      Length: {String(selectedReview.body || '').length} characters
                    </div>
                  </dd>
                </dl>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-secondary me-auto" onClick={() => setSelectedReview(null)}>
                  Close
                </button>
                <button
                  type="button"
                  className={`btn ${selectedReview.flagged ? 'btn-danger' : 'btn-outline-danger'}`}
                  onClick={() => handleFlagReview(selectedReview._id)}
                  disabled={selectedReview.flagged}
                  aria-label={selectedReview.flagged ? 'Flagged' : 'Flag review'}
                  title={selectedReview.flagged ? 'Flagged' : 'Flag review'}
                >
                  <i className="bi bi-flag me-1"></i>
                  {selectedReview.flagged ? 'Flagged' : 'Flag'}
                </button>
                <button
                  type="button"
                  className="btn btn-outline-danger"
                  onClick={() => handleDelete(selectedReview._id)}
                >
                  <i className="bi bi-trash me-1"></i>
                  Delete
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

export default AdminReviewList;
