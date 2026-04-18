import { useMemo, useState } from 'react';
import { REVIEW_TAGS } from './reviewTags';

const GOOGLE_REVIEW_KEYWORDS = [
  'carpark',
  'car park',
  'parking',
  'parking lot',
  'parking lots',
  'parking space',
  'parking spaces',
  'parking spot',
  'parking spots',
  'season parking',
  'hourly parking',
  'coupon parking',
  'street parking',
  'roadside parking',
  'parallel parking',
  'valet parking',
  'parking fee',
  'parking fees',
  'parking rate',
  'parking rates',
  'parking charge',
  'parking charges',
  'multi storey car park',
  'multi-storey car park',
  'multistorey car park',
  'basement parking',
  'covered parking',
  'open air parking',
  'garage',
  'drop off point',
  'drop-off point',
  'pick up point',
  'pick-up point',
  'vehicle access',
  'car lot',
  'car lots',
  'available lot',
  'available lots',
  'empty lot',
  'empty lots',
  'lot full',
  'lots full',
  'parked',
  'park here',
  'park your car',
  'park the car',
  'mscp',
];

const NORMALIZED_GOOGLE_REVIEW_KEYWORDS = GOOGLE_REVIEW_KEYWORDS.map((keyword) => keyword.toLowerCase());

function normalizeGoogleReviewText(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/[-_/]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function googleReviewMentionsCarpark(review) {
  const haystack = normalizeGoogleReviewText(`${review.title || ''} ${review.body || ''}`);
  return NORMALIZED_GOOGLE_REVIEW_KEYWORDS.some((keyword) => haystack.includes(keyword));
}

function reviewMatchesKeywordTag(review, tag) {
  const normalizedTag = String(tag || '').trim().toLowerCase();
  if (!normalizedTag) {
    return false;
  }

  const textHaystack = `${review?.title || ''} ${review?.body || ''}`.toLowerCase();
  if (textHaystack.includes(normalizedTag)) {
    return true;
  }

  if (!Array.isArray(review?.tags)) {
    return false;
  }

  return review.tags.some((reviewTag) => String(reviewTag || '').trim().toLowerCase().includes(normalizedTag));
}

function StarRating({ value }) {
  const v = Math.round(Number(value) || 0);
  return (
    <span className="text-warning" aria-label={`${v} out of 5 stars`}>
      {[1, 2, 3, 4, 5].map((n) => (
        <i key={n} className={`bi ${n <= v ? 'bi-star-fill' : 'bi-star'}`}></i>
      ))}
    </span>
  );
}

function ReviewItem({ review, currentUserId, onEdit, onDelete }) {
  const isApp = review.source === 'app';
  const isOwner = isApp && currentUserId && String(review.userId) === String(currentUserId);

  return (
    <div className="card mb-3 shadow-sm">
      <div className="card-body">
        <div className="d-flex justify-content-between align-items-start mb-2">
          <div>
            <strong className="me-2">
              {isApp ? review.userName : review.author}
            </strong>
            <span className={`badge ${isApp ? 'bg-primary' : 'bg-secondary'}`}>
              {isApp ? 'In-app' : 'Google'}
            </span>
            {isOwner && <span className="badge bg-success ms-1">You</span>}
          </div>
          <small className="text-muted">
            {review.createdAt ? new Date(review.createdAt).toLocaleDateString() : (review.relativeTime || '')}
          </small>
        </div>
        <div className="mb-2">
          <StarRating value={review.rating} />
          {review.rating != null && <span className="ms-2 text-muted small">{Number(review.rating).toFixed(1)}</span>}
        </div>
        {review.title && <h6 className="mb-1">{review.title}</h6>}
        <p className="mb-2 text-body" style={{ whiteSpace: 'pre-wrap' }}>{review.body}</p>
        {isApp && Array.isArray(review.tags) && review.tags.length > 0 && (
          <div className="d-flex flex-wrap gap-1 mb-2">
            {review.tags.map((tag) => (
              <span key={tag} className="badge rounded-pill bg-light text-dark border">
                <i className="bi bi-tag me-1"></i>{tag}
              </span>
            ))}
          </div>
        )}
        {isOwner && (
          <div className="d-flex gap-2">
            <button className="btn btn-sm btn-outline-warning" onClick={() => onEdit(review)}>
              <i className="bi bi-pencil me-1"></i>Edit
            </button>
            <button className="btn btn-sm btn-outline-danger" onClick={() => onDelete(review)}>
              <i className="bi bi-trash me-1"></i>Delete
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

function ReviewList({
  appReviews = [],
  googleReviews = [],
  appAverageRating = null,
  googlePlace = null,
  currentUserId = null,
  onEdit,
  onDelete,
  onAddReview,
}) {
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedTags, setSelectedTags] = useState([]);

  const toggleTagFilter = (tag) => {
    setSelectedTags((prev) =>
      prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag]
    );
  };

  const filteredGoogleReviews = useMemo(
    () => googleReviews.filter(googleReviewMentionsCarpark),
    [googleReviews],
  );

  const combined = useMemo(
    () => [
      ...appReviews.map((r) => ({ ...r, source: 'app' })),
      ...filteredGoogleReviews.map((r) => ({ ...r, source: 'google' })),
    ],
    [appReviews, filteredGoogleReviews],
  );

  const normalizedSearchTerm = searchTerm.trim().toLowerCase();
  const searchFiltered = useMemo(
    () => (normalizedSearchTerm
      ? combined.filter((r) => (
          (r.body || '').toLowerCase().includes(normalizedSearchTerm) ||
          (r.title || '').toLowerCase().includes(normalizedSearchTerm) ||
          (r.userName || r.author || '').toLowerCase().includes(normalizedSearchTerm)
        ))
      : combined),
    [combined, normalizedSearchTerm],
  );

  const availableTags = useMemo(
    () => REVIEW_TAGS.filter((tag) => searchFiltered.some((review) => reviewMatchesKeywordTag(review, tag))),
    [searchFiltered],
  );

  const activeSelectedTags = useMemo(
    () => selectedTags.filter((tag) => availableTags.includes(tag)),
    [availableTags, selectedTags],
  );

  const filtered = useMemo(
    () => (activeSelectedTags.length === 0
      ? searchFiltered
      : searchFiltered.filter((review) => activeSelectedTags.some((tag) => reviewMatchesKeywordTag(review, tag)))),
    [activeSelectedTags, searchFiltered],
  );

  return (
    <div>
      <div className="row g-3 mb-3">
        <div className="col-12 col-md-6">
          <div className="border rounded p-3 h-100">
            <div className="text-muted small">In-app average</div>
            <div className="d-flex align-items-center gap-2">
              <StarRating value={appAverageRating || 0} />
              <strong>{appAverageRating ? appAverageRating.toFixed(2) : 'No reviews yet'}</strong>
              <span className="text-muted small">({appReviews.length})</span>
            </div>
          </div>
        </div>
        <div className="col-12 col-md-6">
          <div className="border rounded p-3 h-100">
            <div className="text-muted small">
              Google {googlePlace?.displayName ? `\u00b7 ${googlePlace.displayName}` : ''}
            </div>
            <div className="d-flex align-items-center gap-2">
              <StarRating value={googlePlace?.rating || 0} />
              <strong>{googlePlace?.rating ? Number(googlePlace.rating).toFixed(2) : 'N/A'}</strong>
              <span className="text-muted small">({googlePlace?.userRatingCount || 0})</span>
            </div>
          </div>
        </div>
      </div>

      <div className="mb-3">
        <div className="input-group mb-2">
          <span className="input-group-text">
            <i className="bi bi-search"></i>
          </span>
          <input
            type="text"
            className="form-control"
            placeholder="Search reviews..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
          />
          {searchTerm && (
            <button
              type="button"
              className="btn btn-outline-secondary"
              onClick={() => setSearchTerm('')}
            >
              <i className="bi bi-x-lg"></i>
            </button>
          )}
        </div>
        <div className="text-muted small">
          <i className="bi bi-info-circle me-1"></i>
          Google reviews are filtered to those mentioning carpark or related parking terms.
        </div>
      </div>

      <div className="mb-3">
        <div className="d-flex justify-content-between align-items-center mb-2">
          <div className="text-muted small">
            <i className="bi bi-tags me-1"></i>Filter by keyword tag (in-app + Google reviews)
          </div>
          {activeSelectedTags.length > 0 && (
            <button
              type="button"
              className="btn btn-link btn-sm p-0"
              onClick={() => setSelectedTags([])}
            >
              Clear tags
            </button>
          )}
        </div>
          <div className="d-flex flex-wrap gap-2">
          {availableTags.map((tag) => {
            const active = activeSelectedTags.includes(tag);
            return (
              <button
                key={tag}
                type="button"
                className={`btn btn-sm ${active ? 'btn-primary' : 'btn-outline-primary'}`}
                onClick={() => toggleTagFilter(tag)}
                aria-pressed={active}
              >
                {active && <i className="bi bi-check-lg me-1"></i>}
                {tag}
              </button>
            );
          })}
        </div>
        {availableTags.length === 0 && (
          <div className="text-muted small mt-2">
            No matching keyword tags found in the current reviews.
          </div>
        )}
      </div>

      {filtered.length === 0 ? (
        combined.length === 0 ? (
          <div className="text-center py-4 text-muted">
            <i className="bi bi-chat-dots display-6"></i>
            <p className="mt-2 mb-0">No reviews yet. Be the first to leave one!</p>
            {onAddReview && (
              <button type="button" className="btn btn-sm btn-primary mt-3" onClick={onAddReview}>
                <i className="bi bi-plus-circle me-1"></i>
                Add Review
              </button>
            )}
          </div>
        ) : (
          <div className="text-center py-4 text-muted">
            <i className="bi bi-search display-6"></i>
            <p className="mt-2 mb-0">No reviews match your search.</p>
          </div>
        )
      ) : (
        filtered.map((r, idx) => (
          <ReviewItem
            key={r._id || r.externalId || `${r.source}-${idx}`}
            review={r}
            currentUserId={currentUserId}
            onEdit={onEdit}
            onDelete={onDelete}
          />
        ))
      )}
    </div>
  );
}

export default ReviewList;
