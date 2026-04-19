import { useMemo, useState } from 'react';
import { REVIEW_TAGS } from '../ReviewTags';
import { computeCommunityInsights, reviewMatchesInsightTag } from '../../utils/communityInsights';

const API_BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:3000';

const GOOGLE_REVIEW_KEYWORDS = [
  ...REVIEW_TAGS,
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

const SORT_OPTIONS = [
  { value: 'newest', label: 'Newest' },
  { value: 'oldest', label: 'Oldest' },
  { value: 'highest', label: 'Highest' },
  { value: 'lowest', label: 'Lowest' },
];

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

function shouldShowAppReview(review, currentUserId, isAdmin) {
  if (!review?.flagged) {
    return true;
  }

  if (isAdmin) {
    return true;
  }

  if (!currentUserId) {
    return false;
  }

  return String(review.userId) === String(currentUserId);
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

function getReviewImageUrl(review) {
  const relativeUrl = review?.image?.url;
  if (!relativeUrl) {
    return null;
  }

  return new URL(relativeUrl, `${API_BASE_URL}/`).toString();
}

function ReviewItem({ review, currentUserId, onEdit, onDelete }) {
  const isApp = review.source === 'app';
  const isOwner = isApp && currentUserId && String(review.userId) === String(currentUserId);
  const imageUrl = getReviewImageUrl(review);

  return (
    <div className="py-3">
      <div>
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
        {imageUrl && (
          <div className="mb-3">
            <img
              src={imageUrl}
              alt={review.title || 'Review image'}
              className="img-fluid rounded border"
              style={{ maxHeight: '320px', objectFit: 'cover' }}
            />
          </div>
        )}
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
        {!isApp && review.googleMapsUri && (
          <div className="mb-2">
            <a
              href={review.googleMapsUri}
              target="_blank"
              rel="noreferrer"
              className="btn btn-sm btn-outline-secondary"
            >
              <i className="bi bi-box-arrow-up-right me-1"></i>
              View On Google Maps
            </a>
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
  isAdmin = false,
  onEdit,
  onDelete,
  onAddReview,
}) {
  const [selectedTags, setSelectedTags] = useState([]);
  const [sortBy, setSortBy] = useState('newest');

  const toggleTagFilter = (tag) => {
    setSelectedTags((prev) =>
      prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag]
    );
  };

  const filteredGoogleReviews = useMemo(
    () => googleReviews.filter(googleReviewMentionsCarpark),
    [googleReviews],
  );

  const visibleAppReviews = useMemo(
    () => appReviews.filter((review) => shouldShowAppReview(review, currentUserId, isAdmin)),
    [appReviews, currentUserId, isAdmin],
  );

  const combined = useMemo(
    () => [
      ...visibleAppReviews.map((r) => ({ ...r, source: 'app' })),
      ...filteredGoogleReviews.map((r) => ({ ...r, source: 'google' })),
    ],
    [filteredGoogleReviews, visibleAppReviews],
  );

  const availableTags = useMemo(() => {
    const { insights } = computeCommunityInsights(appReviews, filteredGoogleReviews);
    return insights.map((i) => i.tag);
  }, [appReviews, filteredGoogleReviews]);

  const activeSelectedTags = useMemo(
    () => selectedTags.filter((tag) => availableTags.includes(tag)),
    [availableTags, selectedTags],
  );

  const filtered = useMemo(
    () => (activeSelectedTags.length === 0
      ? combined
      : combined.filter((review) => activeSelectedTags.some((tag) => reviewMatchesInsightTag(review, tag)))),
    [activeSelectedTags, combined],
  );

  const sorted = useMemo(() => {
    const toTime = (r) => (r?.createdAt ? new Date(r.createdAt).getTime() : 0);
    const toRating = (r) => Number(r?.rating) || 0;
    const arr = [...filtered];
    switch (sortBy) {
      case 'oldest':
        return arr.sort((a, b) => toTime(a) - toTime(b));
      case 'highest':
        return arr.sort((a, b) => toRating(b) - toRating(a) || toTime(b) - toTime(a));
      case 'lowest':
        return arr.sort((a, b) => toRating(a) - toRating(b) || toTime(b) - toTime(a));
      case 'newest':
      default:
        return arr.sort((a, b) => toTime(b) - toTime(a));
    }
  }, [filtered, sortBy]);

  const googlePlacePhotos = Array.isArray(googlePlace?.photos) ? googlePlace.photos : [];

  return (
    <div>
      <div className="row g-3 mb-3">
        <div className="col-12 col-md-6">
          <div className="border rounded p-3 h-100">
            <div className="text-muted small">ParkWhere · Average Rating</div>
            <div className="d-flex align-items-center gap-2">
              <StarRating value={appAverageRating || 0} />
              <strong>{appAverageRating ? appAverageRating.toFixed(2) : 'No reviews yet'}</strong>
              <span className="text-muted small">({visibleAppReviews.length})</span>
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

      {googlePlacePhotos.length > 0 && (
        <div className="mb-3 border rounded p-3">
          <div className="d-flex justify-content-between align-items-center mb-3 gap-2 flex-wrap">
            <div>
              <div className="text-muted small">Google place photos</div>
              <div className="small">
                Photos for {googlePlace?.displayName || 'this place'}
              </div>
            </div>
            <div className="d-flex gap-2 flex-wrap">
              {googlePlace?.photosUri && (
                <a
                  href={googlePlace.photosUri}
                  target="_blank"
                  rel="noreferrer"
                  className="btn btn-sm btn-outline-secondary"
                >
                  <i className="bi bi-images me-1"></i>
                  More Photos
                </a>
              )}
              {googlePlace?.reviewsUri && (
                <a
                  href={googlePlace.reviewsUri}
                  target="_blank"
                  rel="noreferrer"
                  className="btn btn-sm btn-outline-primary"
                >
                  <i className="bi bi-box-arrow-up-right me-1"></i>
                  Google Reviews
                </a>
              )}
            </div>
          </div>
          <div className="row g-3">
            {googlePlacePhotos.map((photo, index) => (
              <div key={photo.photoUri || `${index}`} className="col-6 col-md-3">
                <a
                  href={photo.googleMapsUri || photo.photoUri}
                  target="_blank"
                  rel="noreferrer"
                  className="d-block"
                >
                  <img
                    src={photo.photoUri}
                    alt={`Google place photo ${index + 1}`}
                    className="img-fluid rounded border w-100"
                    style={{ height: '160px', objectFit: 'cover' }}
                  />
                </a>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="card shadow-sm">
        <div className="card-body">
          <div className="mb-3">
            <div className="text-muted small mb-2">Sort by</div>
            <div className="d-flex flex-wrap gap-2">
              {SORT_OPTIONS.map((opt) => {
                const active = sortBy === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    className={`btn btn-sm rounded-pill ${active ? 'btn-primary' : 'btn-outline-secondary'}`}
                    onClick={() => setSortBy(opt.value)}
                    aria-pressed={active}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          {availableTags.length > 0 && (
            <div className="mb-3">
              <div className="d-flex justify-content-between align-items-center mb-2">
                <div className="text-muted small">Community tags</div>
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
                      className={`btn btn-sm rounded-pill ${active ? 'btn-primary' : 'btn-outline-secondary'}`}
                      onClick={() => toggleTagFilter(tag)}
                      aria-pressed={active}
                    >
                      {active && <i className="bi bi-check-lg me-1"></i>}
                      {tag}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {sorted.length === 0 ? (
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
                <i className="bi bi-funnel display-6"></i>
                <p className="mt-2 mb-0">No reviews match the selected tags.</p>
              </div>
            )
          ) : (
            <div>
              {sorted.map((r, idx) => (
                <div
                  key={r._id || r.externalId || `${r.source}-${idx}`}
                  className={idx > 0 ? 'border-top' : ''}
                >
                  <ReviewItem
                    review={r}
                    currentUserId={currentUserId}
                    onEdit={onEdit}
                    onDelete={onDelete}
                  />
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default ReviewList;
