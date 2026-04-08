import { useEffect, useState } from 'react';
import reviewService from '../../services/reviewService';

const EMPTY_FORM = { rating: 5, title: '', body: '' };

function ReviewForm({ carparkId, carparkSource, carparkName, editingReview, onSaved, onCancel }) {
  const [formData, setFormData] = useState(EMPTY_FORM);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  const isEditMode = Boolean(editingReview && editingReview._id);

  useEffect(() => {
    if (isEditMode) {
      setFormData({
        rating: editingReview.rating || 5,
        title: editingReview.title || '',
        body: editingReview.body || '',
      });
    } else {
      setFormData(EMPTY_FORM);
    }
  }, [editingReview, isEditMode]);

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: name === 'rating' ? Number(value) : value }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError(null);

    try {
      if (isEditMode) {
        await reviewService.update(editingReview._id, {
          rating: formData.rating,
          title: formData.title,
          body: formData.body,
        });
      } else {
        await reviewService.create({
          carparkId,
          carparkSource,
          carparkName,
          rating: formData.rating,
          title: formData.title,
          body: formData.body,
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

        <div className="mb-3">
          <label className="form-label">Rating</label>
          <select
            name="rating"
            className="form-select"
            value={formData.rating}
            onChange={handleChange}
            disabled={loading}
          >
            {[5, 4, 3, 2, 1].map((n) => (
              <option key={n} value={n}>{n} - {'\u2605'.repeat(n)}{'\u2606'.repeat(5 - n)}</option>
            ))}
          </select>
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
            disabled={loading}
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
            disabled={loading}
            required
          />
          <div className="form-text text-end">{formData.body.length} / 2000</div>
        </div>

        <div className="d-flex gap-2 justify-content-end">
          {isEditMode && (
            <button type="button" className="btn btn-outline-secondary" onClick={onCancel} disabled={loading}>
              Cancel
            </button>
          )}
          <button type="submit" className="btn btn-primary" disabled={loading}>
            {loading ? 'Saving...' : (isEditMode ? 'Save changes' : 'Submit review')}
          </button>
        </div>
      </div>
    </form>
  );
}

export default ReviewForm;
