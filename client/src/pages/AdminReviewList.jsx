import { useEffect, useState } from 'react';
import reviewService from '../services/reviewService';

function AdminReviewList() {
  const [reviews, setReviews] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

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

  const handleDelete = async (id) => {
    if (!window.confirm('Delete this review? This cannot be undone.')) return;
    try {
      await reviewService.adminDelete(id);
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

  return (
    <div className="container py-4">
      <div className="d-flex flex-column flex-md-row justify-content-between align-items-start align-items-md-center mb-4">
        <div>
          <h1 className="mb-1">Reviews Moderation</h1>
          <p className="text-muted mb-0">Total reviews: {reviews.length}</p>
        </div>
        <button className="btn btn-outline-primary" onClick={fetchReviews}>
          <i className="bi bi-arrow-clockwise me-2"></i>Refresh
        </button>
      </div>

      {error && (
        <div className="alert alert-danger d-flex align-items-center" role="alert">
          <i className="bi bi-exclamation-triangle-fill me-2"></i>
          <div><strong>Error:</strong> {error}</div>
        </div>
      )}

      {reviews.length === 0 ? (
        <div className="text-center py-5">
          <i className="bi bi-chat-square-text display-1 text-secondary"></i>
          <p className="lead text-muted mt-3">No reviews yet.</p>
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
                <th>Body</th>
                <th>Created</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {reviews.map((r) => (
                <tr key={r._id}>
                  <td>
                    <div className="fw-semibold">{r.carparkName || r.carparkId}</div>
                    <div className="text-muted small font-monospace">{r.carparkId}</div>
                  </td>
                  <td><span className="badge bg-secondary">{r.carparkSource}</span></td>
                  <td>
                    <div>{r.userName}</div>
                    <div className="text-muted small">{r.userEmail}</div>
                  </td>
                  <td>{r.rating} <i className="bi bi-star-fill text-warning"></i></td>
                  <td>{r.title || <span className="text-muted">—</span>}</td>
                  <td style={{ maxWidth: 320, whiteSpace: 'pre-wrap' }}>{r.body}</td>
                  <td className="text-muted small">{r.createdAt ? new Date(r.createdAt).toLocaleString() : 'N/A'}</td>
                  <td>
                    <button className="btn btn-sm btn-outline-danger" onClick={() => handleDelete(r._id)}>
                      <i className="bi bi-trash"></i>
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

export default AdminReviewList;
