import { useEffect, useState } from 'react';
import reviewService from '../../services/reviewService';
import authTokenStore from '../../services/authTokenStore';
import { REVIEW_TAGS, MAX_TAGS_PER_REVIEW } from '../ReviewTags';

const API_BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:3000';

const EMPTY_FORM = { rating: 5, title: '', body: '', tags: [], image: null, removeImage: false };

function getReviewImageUrl(review) {
  const relativeUrl = review?.image?.url;
  if (!relativeUrl) {
    return null;
  }

  return new URL(relativeUrl, `${API_BASE_URL}/`).toString();
}

function ReviewForm({ carparkId, carparkSource, carparkName, editingReview, onSaved, onCancel }) {
  const [formData, setFormData] = useState(EMPTY_FORM);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [hoverRating, setHoverRating] = useState(0);
  const [selectedImagePreviewUrl, setSelectedImagePreviewUrl] = useState(null);
  const hasAuthSession = authTokenStore.hasAuthSession();

  const isEditMode = Boolean(editingReview && editingReview._id);

  useEffect(() => {
    if (isEditMode) {
      setFormData({
        rating: editingReview.rating || 5,
        title: editingReview.title || '',
        body: editingReview.body || '',
        tags: Array.isArray(editingReview.tags) ? editingReview.tags : [],
        image: null,
        removeImage: false,
      });
    } else {
      setFormData(EMPTY_FORM);
    }
  }, [editingReview, isEditMode]);

  useEffect(() => {
    if (!formData.image) {
      setSelectedImagePreviewUrl(null);
      return undefined;
    }

    const objectUrl = URL.createObjectURL(formData.image);
    setSelectedImagePreviewUrl(objectUrl);

    return () => {
      URL.revokeObjectURL(objectUrl);
    };
  }, [formData.image]);

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: name === 'rating' ? Number(value) : value }));
  };

  const handleImageChange = (e) => {
    const file = e.target.files?.[0] || null;
    setFormData((prev) => ({ ...prev, image: file, removeImage: false }));
  };

  const handleRemoveImageChange = (e) => {
    const checked = e.target.checked;
    setFormData((prev) => ({
      ...prev,
      removeImage: checked,
      image: checked ? null : prev.image,
    }));
  };

  const toggleTag = (tag) => {
    setFormData((prev) => {
      const selected = prev.tags.includes(tag);
      if (selected) {
        return { ...prev, tags: prev.tags.filter((t) => t !== tag) };
      }
      if (prev.tags.length >= MAX_TAGS_PER_REVIEW) {
        return prev;
      }
      return { ...prev, tags: [...prev.tags, tag] };
    });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!authTokenStore.hasAuthSession()) {
      setError('Please log in before submitting a review.');
      return;
    }
    setLoading(true);
    setError(null);

    try {
      if (isEditMode) {
        await reviewService.update(editingReview._id, {
          rating: formData.rating,
          title: formData.title,
          body: formData.body,
          tags: formData.tags,
          image: formData.image,
          removeImage: formData.removeImage,
        });
      } else {
        await reviewService.create({
          carparkId,
          carparkSource,
          carparkName,
          rating: formData.rating,
          title: formData.title,
          body: formData.body,
          tags: formData.tags,
          image: formData.image,
        });
      }
      setFormData(EMPTY_FORM);
      if (onSaved) onSaved();
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const currentImageUrl = selectedImagePreviewUrl
    || (isEditMode && !formData.removeImage ? getReviewImageUrl(editingReview) : null);

  return (
    <form onSubmit={handleSubmit} className="card shadow-sm mb-3">
      <div className="card-body">
        <h5 className="card-title mb-3">
          <i className="bi bi-pencil-square me-2"></i>
          {isEditMode ? 'Edit your review' : 'Write a review'}
        </h5>

        {error && (
          <div className="alert alert-danger py-2 mb-3" role="alert">{error}</div>
        )}

        {!hasAuthSession && (
          <div className="alert alert-info py-2 mb-3" role="alert">
            Please log in to write or edit reviews.
          </div>
        )}

        <div className="mb-3">
          <label className="form-label d-block">Rating</label>
          <div className="d-flex align-items-center gap-1" role="radiogroup" aria-label="Rating">
            {[1, 2, 3, 4, 5].map((n) => {
              const displayRating = hoverRating || formData.rating;
              const filled = n <= displayRating;
              return (
                <button
                  key={n}
                  type="button"
                  className="btn btn-link p-0 border-0"
                  style={{ lineHeight: 1, textDecoration: 'none' }}
                  onClick={() => setFormData((prev) => ({ ...prev, rating: n }))}
                  onMouseEnter={() => setHoverRating(n)}
                  onMouseLeave={() => setHoverRating(0)}
                  onFocus={() => setHoverRating(n)}
                  onBlur={() => setHoverRating(0)}
                  disabled={loading || !hasAuthSession}
                  aria-label={`${n} star${n > 1 ? 's' : ''}`}
                  aria-pressed={formData.rating === n}
                >
                  <i
                    className={`bi ${filled ? 'bi-star-fill text-warning' : 'bi-star text-muted'}`}
                    style={{ fontSize: '1.75rem' }}
                  />
                </button>
              );
            })}
            <span className="ms-2 text-muted small">
              {hoverRating || formData.rating} / 5
            </span>
          </div>
        </div>

        <div className="mb-3">
          <label className="form-label">Title <span className="text-muted small">(optional)</span></label>
          <input
            type="text"
            name="title"
            className="form-control"
            value={formData.title}
            onChange={handleChange}
            maxLength={200}
            disabled={loading || !hasAuthSession}
          />
        </div>

        <div className="mb-3">
          <label className="form-label">Your review</label>
          <textarea
            name="body"
            className="form-control"
            rows={4}
            value={formData.body}
            onChange={handleChange}
            maxLength={2000}
            disabled={loading || !hasAuthSession}
            required
          />
          <div className="form-text text-end">{formData.body.length} / 2000</div>
        </div>

        <div className="mb-3">
          <label className="form-label">Image <span className="text-muted small">(optional)</span></label>
          {currentImageUrl && (
            <div className="mb-3">
              <img
                src={currentImageUrl}
                alt={formData.image?.name || editingReview?.title || 'Review image preview'}
                className="img-fluid rounded border"
                style={{ maxHeight: '240px', objectFit: 'cover' }}
              />
            </div>
          )}
          <input
            type="file"
            name="image"
            className="form-control"
            accept="image/png,image/jpeg,image/jpg,image/gif"
            onChange={handleImageChange}
            disabled={loading || !hasAuthSession || formData.removeImage}
          />
          <div className="form-text">
            Upload 1 image up to 1 MB. {isEditMode ? 'Select a new file to replace the current image.' : ''}
          </div>
          {isEditMode && editingReview?.image?.url && (
            <div className="form-check mt-2">
              <input
                id="removeReviewImage"
                type="checkbox"
                className="form-check-input"
                checked={formData.removeImage}
                onChange={handleRemoveImageChange}
                disabled={loading || !hasAuthSession}
              />
              <label className="form-check-label" htmlFor="removeReviewImage">
                Remove current image
              </label>
            </div>
          )}
          {isEditMode && editingReview?.image?.url && !formData.image && !formData.removeImage && (
            <div className="mt-2 small text-muted">
              Current image: {editingReview.image.originalName || 'Uploaded image'}
            </div>
          )}
          {formData.removeImage && (
            <div className="mt-2 small text-muted">
              The current image will be removed when you save.
            </div>
          )}
          {formData.image && (
            <div className="mt-2 small text-muted">
              Selected file: {formData.image.name}
            </div>
          )}
        </div>

        <div className="mb-3">
          <div className="d-flex justify-content-between align-items-center mb-2">
            <label className="form-label mb-0">
              Tags <span className="text-muted small">(optional)</span>
            </label>
            <span className="text-muted small">
              {formData.tags.length} / {MAX_TAGS_PER_REVIEW} selected
            </span>
          </div>
          <div className="d-flex flex-wrap gap-2">
            {REVIEW_TAGS.map((tag) => {
              const selected = formData.tags.includes(tag);
              const atCap = formData.tags.length >= MAX_TAGS_PER_REVIEW && !selected;
              return (
                <button
                  key={tag}
                  type="button"
                  className={`btn btn-sm ${selected ? 'btn-primary' : 'btn-outline-primary'}`}
                  onClick={() => toggleTag(tag)}
                  disabled={loading || !hasAuthSession || atCap}
                  aria-pressed={selected}
                >
                  {selected && <i className="bi bi-check-lg me-1"></i>}
                  {tag}
                </button>
              );
            })}
          </div>
        </div>

        <div className="d-flex gap-2 justify-content-end">
          {isEditMode && (
            <button type="button" className="btn btn-outline-secondary" onClick={onCancel} disabled={loading || !hasAuthSession}>
              Cancel
            </button>
          )}
          <button type="submit" className="btn btn-primary" disabled={loading || !hasAuthSession}>
            {loading ? 'Saving...' : (isEditMode ? 'Save changes' : 'Submit review')}
          </button>
        </div>
      </div>
    </form>
  );
}

export default ReviewForm;
