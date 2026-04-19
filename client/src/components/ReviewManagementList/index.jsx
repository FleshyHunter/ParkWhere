import { formatReviewDate, getDynamicReviewBoxStyle, getReviewImageUrl } from '../ReviewDisplay';

function ReviewManagementList({
  reviews,
  containerId,
  cardClassName,
  reviewSourceMeta,
  renderSummary,
  renderActions,
  renderHeaderBadges,
  getBodyText,
}) {
  return (
    <div className="row g-4" id={containerId}>
      {reviews.map((review) => {
        const imageUrl = getReviewImageUrl(review);
        const reviewSourceKey = String(review.carparkSource || '').toLowerCase();
        const sourceMeta = reviewSourceMeta[reviewSourceKey] || {
          badgeClass: 'bg-secondary',
          label: review.carparkSource || 'Unknown',
        };
        const bodyText = getBodyText ? getBodyText(review) : (review.body || '—');

        return (
          <div key={review._id} className={`col-12 ${cardClassName || ''}`.trim()}>
            <div className="card border-0 shadow-sm h-100">
              <div className="card-header bg-white">
                <div className="d-flex justify-content-between align-items-center gap-3 flex-wrap">
                  <h5 className="mb-0 text-break">
                    <i className="bi bi-car-front me-2"></i>
                    {review.carparkName || review.carparkId}
                  </h5>
                  <div className="d-flex align-items-center gap-2 flex-wrap">
                    <span className={`badge ${sourceMeta.badgeClass}`}>{sourceMeta.label}</span>
                    {renderHeaderBadges ? renderHeaderBadges(review) : null}
                  </div>
                </div>
              </div>
              <div className="card-body">
                <div className="row g-3 align-items-start">
                  <div className="col-sm-12 col-md-9">
                    <div className="row g-3 mb-3 mb-md-0">
                      {renderSummary(review, { formatReviewDate })}
                    </div>
                  </div>

                  <div className="col-12 col-md-3 d-flex align-items-center">
                    <div className="d-flex flex-wrap gap-2 justify-content-start justify-content-md-end w-100" role="group">
                      {renderActions(review)}
                    </div>
                  </div>

                  <div className="col-12">
                    <div className="border rounded-3 p-3 bg-body-tertiary h-100">
                      <p className="text-muted small mb-2">Review</p>
                      {imageUrl && (
                        <div className="mb-3">
                          <img
                            src={imageUrl}
                            alt={review.title || 'Review image'}
                            className="img-fluid rounded border"
                            style={{ maxHeight: '220px', objectFit: 'cover' }}
                          />
                        </div>
                      )}
                      <p className="mb-0" style={getDynamicReviewBoxStyle(bodyText)}>{bodyText}</p>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

export default ReviewManagementList;
