import { useEffect, useMemo, useState } from 'react';
import BrowserTitle from '../components/BrowserTitle';
import PageHeader from '../components/PageHeader';
import ReviewManagementList from '../components/Reviews/ReviewManagementList';
import reviewService from '../services/reviewService';
import { getDynamicReviewBoxStyle, getReviewImageUrl } from '../components/Reviews/reviewDisplay';

const DEFAULT_LIMIT = 10;
const MAX_LIMIT = 200;

const REVIEW_SOURCE_META = {
	hdb: { badgeClass: 'bg-success', label: 'HDB' },
	lta: { badgeClass: 'bg-primary', label: 'LTA' },
	ura: { badgeClass: 'bg-dark', label: 'URA' },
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

function ActivityPage() {
	const [reviews, setReviews] = useState([]);
	const [loading, setLoading] = useState(true);
	const [error, setError] = useState(null);
	const [selectedReview, setSelectedReview] = useState(null);
	const [editingReview, setEditingReview] = useState(null);
	const [editForm, setEditForm] = useState({ rating: 5, title: '', body: '', image: null, removeImage: false });
	const [savingEdit, setSavingEdit] = useState(false);
	const [deletingId, setDeletingId] = useState(null);
	const [searchInput, setSearchInput] = useState('');
	const [searchQuery, setSearchQuery] = useState('');
	const [limit, setLimit] = useState(DEFAULT_LIMIT);
	const [limitInput, setLimitInput] = useState(String(DEFAULT_LIMIT));
	const [currentPage, setCurrentPage] = useState(1);
	const [pagination, setPagination] = useState({
		page: 1,
		limit: DEFAULT_LIMIT,
		totalPages: 1,
		totalRecords: 0,
		hasPrev: false,
		hasNext: false,
	});

	const fetchReviews = async () => {
		try {
			setLoading(true);
			const data = await reviewService.listMine({
				page: currentPage,
				limit,
				q: searchQuery,
			});
			setReviews(data?.reviews || []);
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
	}, [currentPage, limit, searchQuery]);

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

	const activityStats = useMemo(() => {
		const totalReviews = pagination.totalRecords;
		const ratings = reviews
			.map((review) => Number(review.rating))
			.filter((rating) => Number.isFinite(rating));
		const averageRating = ratings.length > 0
			? (ratings.reduce((sum, rating) => sum + rating, 0) / ratings.length).toFixed(1)
			: '0.0';
		const uniqueCarparks = new Set(
			reviews.map((review) => `${review.carparkSource || 'unknown'}:${review.carparkId || review.carparkName || review._id}`),
		).size;
		const sourcesUsed = new Set(
			reviews.map((review) => String(review.carparkSource || '').toLowerCase()).filter(Boolean),
		).size;

		return {
			totalReviews,
			averageRating,
			uniqueCarparks,
			sourcesUsed,
		};
	}, [pagination.totalRecords, reviews]);

	const paginationPages = getPaginationWindow(pagination.page, pagination.totalPages);

	const handleDelete = async (id) => {
		if (!window.confirm('Delete this review? This cannot be undone.')) return;

		try {
			setDeletingId(id);
			await reviewService.remove(id);
			if (selectedReview?._id === id) {
				setSelectedReview(null);
			}
			if (editingReview?._id === id) {
				setEditingReview(null);
			}
			if (reviews.length === 1 && currentPage > 1) {
				setCurrentPage((prev) => prev - 1);
			} else {
				await fetchReviews();
			}
		} catch (err) {
			setError(err.message);
		} finally {
			setDeletingId(null);
		}
	};

	const handleEditOpen = (review) => {
		setEditingReview(review);
		setEditForm({
			rating: Number(review.rating) || 5,
			title: review.title || '',
			body: review.body || '',
			image: null,
			removeImage: false,
		});
	};

	const handleEditChange = (event) => {
		const { name, value } = event.target;
		setEditForm((prev) => ({
			...prev,
			[name]: name === 'rating' ? Number(value) : value,
		}));
	};

	const handleEditImageChange = (event) => {
		const file = event.target.files?.[0] || null;
		setEditForm((prev) => ({
			...prev,
			image: file,
			removeImage: false,
		}));
	};

	const handleEditRemoveImageChange = (event) => {
		const checked = event.target.checked;
		setEditForm((prev) => ({
			...prev,
			removeImage: checked,
			image: checked ? null : prev.image,
		}));
	};

	const handleEditSubmit = async (event) => {
		event.preventDefault();
		if (!editingReview?._id) return;

		const trimmedBody = String(editForm.body || '').trim();
		if (!trimmedBody) {
			setError('Review body is required.');
			return;
		}

		try {
			setSavingEdit(true);
			await reviewService.update(editingReview._id, {
				rating: Number(editForm.rating),
				title: String(editForm.title || '').trim(),
				body: trimmedBody,
				tags: Array.isArray(editingReview.tags) ? editingReview.tags : [],
				image: editForm.image,
				removeImage: editForm.removeImage,
			});
			setEditingReview(null);
			await fetchReviews();
		} catch (err) {
			setError(err.message);
		} finally {
			setSavingEdit(false);
		}
	};

	if (loading) {
		return (
			<div className="container py-5 text-center">
				<div className="spinner-border text-primary" role="status">
					<span className="visually-hidden">Loading...</span>
				</div>
				<p className="mt-3 text-muted">Loading your activity...</p>
			</div>
		);
	}

	if (error) {
		return (
			<>
				<BrowserTitle title="Activity" />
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
			<BrowserTitle title="Activity" />
			<div className="container py-4">
				<PageHeader
					title="My Activity"
					subtitle={`Total reviews: ${activityStats.totalReviews}`}
					actions={(
						<button className="btn btn-outline-primary" onClick={fetchReviews}>
							<i className="bi bi-arrow-clockwise me-2"></i>
							Refresh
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
										<h3 className="mb-0">{activityStats.totalReviews}</h3>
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
										<h3 className="mb-0">{activityStats.averageRating}</h3>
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
										<div className="bg-success bg-opacity-10 rounded p-3">
											<i className="bi bi-car-front text-success fs-4"></i>
										</div>
									</div>
									<div className="flex-grow-1 ms-3">
										<h6 className="text-muted mb-1">Carparks Reviewed</h6>
										<h3 className="mb-0">{activityStats.uniqueCarparks}</h3>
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
											<i className="bi bi-diagram-3 text-dark fs-4"></i>
										</div>
									</div>
									<div className="flex-grow-1 ms-3">
										<h6 className="text-muted mb-1">Sources Used</h6>
										<h3 className="mb-0">{activityStats.sourcesUsed}</h3>
									</div>
								</div>
							</div>
						</div>
					</div>
				</div>

				{activityStats.totalReviews > 0 && (
					<>
						<div className="card border-0 shadow-sm mb-4">
							<div className="card-body">
								<form className="row g-3 align-items-end" onSubmit={handleLimitSubmit}>
									<div className="col-12 col-md-6 col-lg-4 col-xxl-3">
										<div className="input-group">
											<label className="input-group-text" htmlFor="activityRecordsPerPage">Records Per Page</label>
											<input
												id="activityRecordsPerPage"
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
								<form className="input-group" onSubmit={handleSearchSubmit}>
									<span className="input-group-text bg-white"><i className="bi bi-search"></i></span>
									<input
										type="text"
										className="form-control"
										id="searchActivityReview"
										placeholder="Search by carpark, source, rating, title, or body..."
										value={searchInput}
										onChange={(event) => setSearchInput(event.target.value)}
									/>
									<button className="btn btn-outline-primary" type="submit">Search</button>
								</form>
							</div>
						</div>
					</>
				)}

				{activityStats.totalReviews === 0 ? (
					<div className="card border-0 shadow-sm">
						<div className="card-body text-center py-5">
							<div className="mb-4">
								<i className="bi bi-chat-square-text text-muted" style={{ fontSize: '5rem', opacity: 0.3 }}></i>
							</div>
							<h4 className="mb-3">No Reviews Yet</h4>
							<p className="text-muted mb-0">Your submitted reviews will appear here once you start reviewing carparks.</p>
						</div>
					</div>
				) : reviews.length === 0 ? (
					<div className="card border-0 shadow-sm">
						<div className="card-body text-center py-5">
							<div className="mb-4">
								<i className="bi bi-funnel text-muted" style={{ fontSize: '5rem', opacity: 0.3 }}></i>
							</div>
							<h4 className="mb-3">No Matching Reviews</h4>
							<p className="text-muted mb-0">Try adjusting the search term or page size.</p>
						</div>
					</div>
				) : (
					<>
						<ReviewManagementList
							reviews={reviews}
							containerId="activityReviewsContainer"
							cardClassName="activity-review-card"
							reviewSourceMeta={REVIEW_SOURCE_META}
							renderSummary={(review, { formatReviewDate }) => (
								<>
									<div className="col-sm-6 col-lg-2">
										<div className="d-flex align-items-start">
											<i className="bi bi-star-fill text-warning me-2 mt-1"></i>
											<div>
												<p className="text-muted small mb-1">Rating</p>
												<p className="mb-0 fw-semibold">{review.rating ?? 'N/A'}</p>
											</div>
										</div>
									</div>
									<div className="col-sm-6 col-lg-4">
										<div className="d-flex align-items-start">
											<i className="bi bi-type text-success me-2 mt-1"></i>
											<div>
												<p className="text-muted small mb-1">Title</p>
												<p className="mb-0 fw-semibold text-break">{review.title || '—'}</p>
											</div>
										</div>
									</div>
									<div className="col-sm-6 col-lg-3">
										<div className="d-flex align-items-start">
											<i className="bi bi-hash text-primary me-2 mt-1"></i>
											<div>
												<p className="text-muted small mb-1">Carpark ID</p>
												<p className="mb-0 fw-semibold text-break">{review.carparkId || 'N/A'}</p>
											</div>
										</div>
									</div>
									<div className="col-sm-6 col-lg-3">
										<div className="d-flex align-items-start">
											<i className="bi bi-calendar-plus text-info me-2 mt-1"></i>
											<div>
												<p className="text-muted small mb-1">Created</p>
												<p className="mb-0 fw-semibold">{formatReviewDate(review.createdAt)}</p>
											</div>
										</div>
									</div>
								</>
							)}
							renderActions={(review) => (
								<>
									<button
										type="button"
										className="btn btn-outline-secondary"
										onClick={() => setSelectedReview(review)}
									>
										<i className="bi bi-eye me-1"></i>
										View
									</button>
									<button
										type="button"
										className="btn btn-outline-primary"
										onClick={() => handleEditOpen(review)}
									>
										<i className="bi bi-pencil me-1"></i>
										Edit
									</button>
									<button
										type="button"
										className="btn btn-outline-danger"
										onClick={() => handleDelete(review._id)}
										disabled={deletingId === review._id}
									>
										<i className="bi bi-trash me-1"></i>
										{deletingId === review._id ? 'Deleting...' : 'Delete'}
									</button>
								</>
							)}
						/>

						<div className="card border-0 shadow-sm mt-4">
							<div className="card-footer bg-white border-top">
								<div className="d-flex justify-content-end align-items-center flex-wrap gap-2">
									<small className="text-muted">
										<i className="bi bi-info-circle me-1"></i>
										Use search and page size to find specific reviews quickly
									</small>
								</div>
							</div>
						</div>

						{pagination.totalPages > 1 && (
							<nav aria-label="Activity pagination" className="mt-4">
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

									<dt className="col-sm-3">Image</dt>
									<dd className="col-sm-9">
										{getReviewImageUrl(selectedReview) ? (
											<div>
												<img
													src={getReviewImageUrl(selectedReview)}
													alt={selectedReview.title || 'Review image'}
													className="img-fluid rounded border"
													style={{ maxHeight: '320px', objectFit: 'cover' }}
												/>
												<div className="text-muted small mt-2">
													{selectedReview.image?.originalName || 'Uploaded image'}
												</div>
											</div>
										) : '—'}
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
								<button type="button" className="btn btn-secondary me-auto" onClick={() => setSelectedReview(null)}>
									Close
								</button>
								<button
									type="button"
									className="btn btn-outline-primary"
									onClick={() => {
										setSelectedReview(null);
										handleEditOpen(selectedReview);
									}}
								>
									<i className="bi bi-pencil me-1"></i>
									Edit
								</button>
								<button
									type="button"
									className="btn btn-outline-danger"
									onClick={() => handleDelete(selectedReview._id)}
									disabled={deletingId === selectedReview._id}
								>
									<i className="bi bi-trash me-1"></i>
									Delete
								</button>
							</div>
						</div>
					</div>
				</div>
			)}

			{editingReview && (
				<div className="modal d-block bg-dark bg-opacity-50" onClick={() => setEditingReview(null)}>
					<div className="modal-dialog modal-dialog-centered modal-lg" onClick={(event) => event.stopPropagation()}>
						<div className="modal-content">
							<form onSubmit={handleEditSubmit}>
								<div className="modal-header">
									<h5 className="modal-title">
										<i className="bi bi-pencil-square me-2"></i>
										Edit Review
									</h5>
									<button type="button" className="btn-close" onClick={() => setEditingReview(null)}></button>
								</div>
								<div className="modal-body">
									<div className="mb-3">
										<label className="form-label" htmlFor="editReviewRating">Rating</label>
										<select
											id="editReviewRating"
											name="rating"
											className="form-select"
											value={editForm.rating}
											onChange={handleEditChange}
											disabled={savingEdit}
										>
											{[5, 4, 3, 2, 1].map((n) => (
												<option key={n} value={n}>{n} - {'\u2605'.repeat(n)}{'\u2606'.repeat(5 - n)}</option>
											))}
										</select>
									</div>

									<div className="mb-3">
										<label className="form-label" htmlFor="editReviewTitle">Title</label>
										<input
											id="editReviewTitle"
											name="title"
											type="text"
											className="form-control"
											value={editForm.title}
											onChange={handleEditChange}
											maxLength={200}
											disabled={savingEdit}
										/>
									</div>

									<div className="mb-3">
										<label className="form-label" htmlFor="editReviewBody">Review</label>
										<textarea
											id="editReviewBody"
											name="body"
											className="form-control"
											rows={6}
											value={editForm.body}
											onChange={handleEditChange}
											maxLength={2000}
											disabled={savingEdit}
											required
										/>
										<div className="form-text text-end">{String(editForm.body || '').length} / 2000</div>
									</div>

									<div className="mb-3">
										<label className="form-label" htmlFor="editReviewImage">Image</label>
										{editingReview?.image?.url && !editForm.removeImage && (
											<div className="mb-3">
												<img
													src={getReviewImageUrl(editingReview)}
													alt={editingReview.title || 'Current review image'}
													className="img-fluid rounded border"
													style={{ maxHeight: '240px', objectFit: 'cover' }}
												/>
											</div>
										)}
										<input
											id="editReviewImage"
											type="file"
											className="form-control"
											accept="image/png,image/jpeg,image/jpg,image/gif"
											onChange={handleEditImageChange}
											disabled={savingEdit || editForm.removeImage}
										/>
										<div className="form-text">Upload 1 image up to 1 MB. Select a new image to replace the current one.</div>
										{editingReview?.image?.url && (
											<div className="form-check mt-2">
												<input
													id="editReviewRemoveImage"
													type="checkbox"
													className="form-check-input"
													checked={editForm.removeImage}
													onChange={handleEditRemoveImageChange}
													disabled={savingEdit}
												/>
												<label className="form-check-label" htmlFor="editReviewRemoveImage">
													Remove current image
												</label>
											</div>
										)}
										{editForm.removeImage && (
											<div className="mt-2 small text-muted">The current image will be removed when you save.</div>
										)}
										{editForm.image && (
											<div className="mt-2 small text-muted">Selected file: {editForm.image.name}</div>
										)}
									</div>
								</div>
								<div className="modal-footer">
									<button type="button" className="btn btn-secondary me-auto" onClick={() => setEditingReview(null)} disabled={savingEdit}>
										Cancel
									</button>
									<button type="submit" className="btn btn-primary" disabled={savingEdit}>
										{savingEdit ? 'Saving...' : 'Save changes'}
									</button>
								</div>
							</form>
						</div>
					</div>
				</div>
			)}
		</>
	);
}

export default ActivityPage;
