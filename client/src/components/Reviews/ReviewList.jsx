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
  const combined = [
    ...appReviews.map((r) => ({ ...r, source: 'app' })),
    ...googleReviews.map((r) => ({ ...r, source: 'google' })),
  ];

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

      {combined.length === 0 ? (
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
        combined.map((r, idx) => (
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
