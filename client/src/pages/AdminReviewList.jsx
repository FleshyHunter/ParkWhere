import { useEffect, useMemo, useState } from 'react';
import reviewService from '../services/reviewService';
import PageHeader from '../components/PageHeader';

const DEFAULT_LIMIT = 10;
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

function AdminReviewList() {
  const [reviews, setReviews] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [selectedFlagFilter, setSelectedFlagFilter] = useState('');
  const [selectedProfanityFilter, setSelectedProfanityFilter] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [flaggedReviewIds, setFlaggedReviewIds] = useState([]);
  const [selectedReview, setSelectedReview] = useState(null);
  const [limit, setLimit] = useState(DEFAULT_LIMIT);
  const [limitInput, setLimitInput] = useState(String(DEFAULT_LIMIT));
  const [currentPage, setCurrentPage] = useState(1);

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

  const filteredReviews = useMemo(
    () => reviews.filter((review) => {
      if (selectedFlagFilter === 'flagged' && !flaggedReviewIds.includes(review._id)) {
        return false;
      }

      if (selectedProfanityFilter === 'profanity' && !containsProfanity(review.body)) {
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
    [
      reviews,
      searchQuery,
      selectedFlagFilter,
      selectedProfanityFilter,
      flaggedReviewIds,
    ],
  );

  const totalPages = Math.max(1, Math.ceil(filteredReviews.length / limit));
  const paginationPages = getPaginationWindow(currentPage, totalPages);

  const visibleReviews = useMemo(() => {
    const startIndex = (currentPage - 1) * limit;
    return filteredReviews.slice(startIndex, startIndex + limit);
  }, [currentPage, filteredReviews, limit]);

  useEffect(() => {
    if (currentPage > totalPages) {
      setCurrentPage(totalPages);
    }
  }, [currentPage, totalPages]);

  const handleDelete = async (id) => {
    if (!window.confirm('Delete this review? This cannot be undone.')) return;
    try {
      await reviewService.adminDelete(id);
      setFlaggedReviewIds((prev) => prev.filter((reviewId) => reviewId !== id));
      if (selectedReview?._id === id) {
        setSelectedReview(null);
      }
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
                    Page <strong>{currentPage}</strong> of <strong>{totalPages}</strong>
                  </small>
                </div>
              </form>
            </div>
          </div>

          <div className="card border-0 shadow-sm mb-4">
            <div className="card-body">
              <div className="row g-2 align-items-center mb-3">
                <div className="col-12 col-lg-8">
                  <div className="d-flex flex-nowrap gap-2 overflow-auto pb-1" role="group" aria-label="Review filters">
                    {FLAG_FILTERS.map((filter) => (
                      <button
                        key={filter.label}
                        type="button"
                        className={`btn btn-sm text-nowrap flex-shrink-0 ${
                          selectedFlagFilter === filter.value
                            ? (filter.value === 'flagged' ? 'btn-danger' : 'btn-primary')
                            : filter.buttonClass
                        }`}
                        onClick={() => handleFlagFilter(filter.value)}
                      >
                        {filter.label}
                      </button>
                    ))}
                    {PROFANITY_FILTERS.map((filter) => (
                      <button
                        key={filter.label}
                        type="button"
                        className={`btn btn-sm text-nowrap flex-shrink-0 ${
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
                <div className="col-12 col-lg-4 text-lg-end">
                  <small className="text-muted">
                    Showing <strong>{visibleReviews.length}</strong> of <strong>{reviews.length}</strong> reviews
                  </small>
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
        <>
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
                {visibleReviews.map((r) => {
                  const censoredBody = censorProfanity(r.body);

                  return (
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
                          title={censoredBody}
                        >
                          {censoredBody}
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
                  );
                })}
              </tbody>
            </table>
          </div>

          {totalPages > 1 && (
            <nav aria-label="Reviews pagination" className="mt-4">
              <ul className="pagination justify-content-center flex-wrap">
                <li className={`page-item ${currentPage > 1 ? '' : 'disabled'}`}>
                  <button
                    type="button"
                    className="page-link"
                    onClick={() => setCurrentPage((prev) => prev - 1)}
                    disabled={currentPage <= 1}
                    aria-label="Previous"
                  >
                    <span aria-hidden="true">&laquo;</span>
                  </button>
                </li>
                {paginationPages.map((pageNumber) => (
                  <li key={pageNumber} className={`page-item ${pageNumber === currentPage ? 'active' : ''}`}>
                    <button
                      type="button"
                      className="page-link"
                      onClick={() => setCurrentPage(pageNumber)}
                    >
                      {pageNumber}
                    </button>
                  </li>
                ))}
                <li className={`page-item ${currentPage < totalPages ? '' : 'disabled'}`}>
                  <button
                    type="button"
                    className="page-link"
                    onClick={() => setCurrentPage((prev) => prev + 1)}
                    disabled={currentPage >= totalPages}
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
                  className={`btn ${flaggedReviewIds.includes(selectedReview._id) ? 'btn-danger' : 'btn-outline-danger'}`}
                  onClick={() => handleFlagReview(selectedReview._id)}
                  disabled={flaggedReviewIds.includes(selectedReview._id)}
                  aria-label={flaggedReviewIds.includes(selectedReview._id) ? 'Flagged' : 'Flag review'}
                  title={flaggedReviewIds.includes(selectedReview._id) ? 'Flagged' : 'Flag review'}
                >
                  <i className="bi bi-flag me-1"></i>
                  {flaggedReviewIds.includes(selectedReview._id) ? 'Flagged' : 'Flag'}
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
    </div>
  );
}

export default AdminReviewList;
