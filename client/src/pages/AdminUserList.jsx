import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import BrowserTitle from '../components/BrowserTitle';
import userService from '../services/userService';
import PageHeader from '../components/PageHeader';

const DEFAULT_LIMIT = 5;
const MAX_LIMIT = 200;

const STATUS_META = {
	Activated: { badgeClass: 'bg-success', label: 'Activated' },
	Unverified: { badgeClass: 'bg-warning text-dark', label: 'Unverified' },
	Deactivated: { badgeClass: 'bg-danger', label: 'Deactivated' },
};

const ROLE_META = {
	admin: { badgeClass: 'bg-danger', label: 'Admin' },
	business: { badgeClass: 'bg-warning text-dark', label: 'Business' },
	user: { badgeClass: 'bg-info text-dark', label: 'User' },
};

const ROLE_FILTERS = [
	{ value: '', label: 'All Roles' },
	{ value: 'admin', label: 'Admin' },
	{ value: 'business', label: 'Business' },
	{ value: 'user', label: 'User' },
];

const STATUS_FILTERS = [
	{ value: '', label: 'All Status', buttonClass: 'btn-outline-secondary' },
	{ value: 'Activated', label: 'Activated', buttonClass: 'btn-outline-success' },
	{ value: 'Unverified', label: 'Unverified', buttonClass: 'btn-outline-warning' },
	{ value: 'Deactivated', label: 'Deactivated', buttonClass: 'btn-outline-danger' },
];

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

function getMappedDeviceLabel(device) {
	const trimmedDeviceId = typeof device?.deviceId === 'string' ? device.deviceId.trim() : '';
	if (trimmedDeviceId && trimmedDeviceId !== 'undefined' && trimmedDeviceId !== 'null') {
		return trimmedDeviceId;
	}

	const trimmedUserAgent = typeof device?.userAgent === 'string' ? device.userAgent.trim() : '';
	if (trimmedUserAgent && trimmedUserAgent !== 'undefined' && trimmedUserAgent !== 'null') {
		return trimmedUserAgent;
	}

	return 'selected device';
}

function getMappedDeviceTitle(device) {
	const trimmedDeviceId = typeof device?.deviceId === 'string' ? device.deviceId.trim() : '';
	if (trimmedDeviceId && trimmedDeviceId !== 'undefined' && trimmedDeviceId !== 'null') {
		return trimmedDeviceId;
	}

	return 'Mapped device';
}

function isBusinessPendingApproval(user) {
	return String(user?.role || '').toLowerCase() === 'business' && String(user?.status || '') === 'Unverified';
}

function AdminUserList() {
	const navigate = useNavigate();
	const [searchParams, setSearchParams] = useSearchParams();
	const [users, setUsers] = useState([]);
	const [stats, setStats] = useState({ total: 0, activated: 0, deactivated: 0, newThisMonth: 0 });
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
	const [selectedUser, setSelectedUser] = useState(null);
	const [selectedUserDevices, setSelectedUserDevices] = useState([]);
	const [isLoadingUserDevices, setIsLoadingUserDevices] = useState(false);
	const [deletingDeviceId, setDeletingDeviceId] = useState(null);
	const [notificationForm, setNotificationForm] = useState({
		title: '',
		body: '',
		url: '',
		tag: '',
		category: '',
	});
	const [isSendingNotification, setIsSendingNotification] = useState(false);
	const [notificationResult, setNotificationResult] = useState(null);
	const [deletingId, setDeletingId] = useState(null);
	const [approvingUserId, setApprovingUserId] = useState(null);
	const [searchInput, setSearchInput] = useState('');
	const [limitInput, setLimitInput] = useState(String(DEFAULT_LIMIT));

	const page = parsePositiveInt(searchParams.get('page'), 1);
	const limit = clampLimit(searchParams.get('limit'));
	const searchQuery = (searchParams.get('q') || '').trim();
	const selectedRole = (searchParams.get('role') || '').trim().toLowerCase();
	const selectedStatus = (searchParams.get('status') || '').trim();

	useEffect(() => {
		setSearchInput(searchQuery);
	}, [searchQuery]);

	useEffect(() => {
		setLimitInput(String(limit));
	}, [limit]);

	const fetchUsers = useCallback(async () => {
		try {
			setLoading(true);
			const data = await userService.getAllUsers({
				page,
				limit,
				q: searchQuery,
				role: selectedRole,
				status: selectedStatus,
			});
			setUsers(data?.users || []);
			setStats(data?.stats || { total: 0, activated: 0, deactivated: 0, newThisMonth: 0 });
			setPagination(data?.pagination || {
				page: 1,
				limit,
				totalPages: 1,
				totalRecords: 0,
				hasPrev: false,
				hasNext: false,
			});

			if (data?.pagination?.page && data.pagination.page !== page) {
				const nextParams = new URLSearchParams(searchParams);
				nextParams.set('page', String(data.pagination.page));
				setSearchParams(nextParams, { replace: true });
			}

			setError(null);
		} catch (err) {
			setError(err.message);
		} finally {
			setLoading(false);
		}
	}, [limit, page, searchParams, searchQuery, selectedRole, selectedStatus, setSearchParams]);

	useEffect(() => {
		fetchUsers();
	}, [fetchUsers]);

	const updateQueryParams = (updates, options = {}) => {
		const nextParams = new URLSearchParams(searchParams);

		Object.entries(updates).forEach(([key, value]) => {
			if (value === undefined || value === null || `${value}`.trim() === '') {
				nextParams.delete(key);
			} else {
				nextParams.set(key, `${value}`);
			}
		});

		setSearchParams(nextParams, options);
	};

	const handleDelete = async (id) => {
		if (!window.confirm('Are you sure you want to delete this user?')) return;

		try {
			setDeletingId(id);
			await userService.deleteUser(id);

			if (users.length === 1 && pagination.page > 1) {
				updateQueryParams({ page: pagination.page - 1 });
			} else {
				fetchUsers();
			}
		} catch (err) {
			setError(err.message);
		} finally {
			setDeletingId(null);
		}
	};

	const handleApproveBusinessAccount = async (user) => {
		if (!user?._id || approvingUserId) {
			return;
		}

		if (!isBusinessPendingApproval(user)) {
			return;
		}

		const companyLabel = user.companyName ? ` for ${user.companyName}` : '';
		if (!window.confirm(`Approve business account${companyLabel}?`)) {
			return;
		}

		try {
			setApprovingUserId(user._id);
			setError(null);
			await userService.updateUser(user._id, { status: 'Activated' });

			setUsers((currentUsers) => currentUsers.map((entry) => (
				entry._id === user._id ? { ...entry, status: 'Activated' } : entry
			)));

			setSelectedUser((currentSelectedUser) => (
				currentSelectedUser && currentSelectedUser._id === user._id
					? { ...currentSelectedUser, status: 'Activated' }
					: currentSelectedUser
			));

			fetchUsers();
		} catch (err) {
			setError(err instanceof Error ? err.message : 'Unable to approve business account.');
		} finally {
			setApprovingUserId(null);
		}
	};

	const handleViewDetails = async (id) => {
		try {
			setIsLoadingUserDevices(true);
			setDeletingDeviceId(null);
			setNotificationResult(null);
			setNotificationForm({
				title: '',
				body: '',
				url: '',
				tag: '',
				category: '',
			});
			const [user, devicesData] = await Promise.all([
				userService.getUserById(id),
				userService.getUserDevices(id),
			]);
			setSelectedUser(user);
			setSelectedUserDevices(devicesData?.devices || []);
		} catch (err) {
			setError(err.message);
			setSelectedUserDevices([]);
		} finally {
			setIsLoadingUserDevices(false);
		}
	};

	const handleDeleteMappedDevice = async (device) => {
		if (!selectedUser?._id || !device?.id || deletingDeviceId) {
			return;
		}

		const mappedDeviceLabel = getMappedDeviceLabel(device);

		if (!window.confirm(`Delete mapped device ${mappedDeviceLabel}?`)) {
			return;
		}

		try {
			setDeletingDeviceId(device.id);
			setNotificationResult(null);
			const result = await userService.deleteUserDevice(selectedUser._id, device.id);
			const deletedDeviceId = result?.device?.deviceId || mappedDeviceLabel;
			setNotificationResult({
				type: 'success',
				message: `Deleted mapped device ${deletedDeviceId}.`,
				summary: null,
				results: [],
			});
			setSelectedUserDevices((currentDevices) => currentDevices.filter((entry) => entry.id !== device.id));
			setUsers((currentUsers) => currentUsers.map((entry) => (
				entry._id === selectedUser._id
					? { ...entry, mappedDevicesCount: Math.max((entry.mappedDevicesCount || 0) - 1, 0) }
					: entry
			)));
		} catch (err) {
			setError(err.message);
		} finally {
			setDeletingDeviceId(null);
		}
	};

	const handleNotificationFormChange = (field, value) => {
		setNotificationForm((currentForm) => ({
			...currentForm,
			[field]: value,
		}));
	};

	const handleSendNotification = async (event) => {
		event.preventDefault();

		if (!selectedUser?._id || isSendingNotification) {
			return;
		}

		try {
			setIsSendingNotification(true);
			setNotificationResult(null);

			const payload = Object.fromEntries(
				Object.entries(notificationForm).filter(([, value]) => typeof value === 'string' && value.trim() !== ''),
			);

			const result = await userService.sendUserNotification(selectedUser._id, payload);
			setNotificationResult({
				type: 'success',
				message: result?.message || 'Notification sent.',
				summary: result?.summary || null,
				results: result?.results || [],
			});
		} catch (err) {
			setNotificationResult({
				type: 'danger',
				message: err instanceof Error ? err.message : 'Unable to send notification.',
				summary: null,
				results: [],
			});
		} finally {
			setIsSendingNotification(false);
		}
	};

	const handleSearchSubmit = (event) => {
		event.preventDefault();
		updateQueryParams({ q: searchInput.trim(), page: 1 });
	};

	const handleLimitSubmit = (event) => {
		event.preventDefault();
		updateQueryParams({ limit: clampLimit(limitInput), page: 1 });
	};

	const handleRoleFilter = (value) => {
		updateQueryParams({ role: value, page: 1 });
	};

	const handleStatusFilter = (value) => {
		updateQueryParams({ status: value, page: 1 });
	};

	const paginationPages = getPaginationWindow(pagination.page, pagination.totalPages);

	if (loading) {
		return (
			<div className="container py-5">
				<div className="text-center">
					<div className="spinner-border text-primary" role="status">
						<span className="visually-hidden">Loading...</span>
					</div>
					<p className="mt-3 text-muted">Loading users...</p>
				</div>
			</div>
		);
	}

	if (error) {
		return (
			<div className="container py-5">
				<div className="alert alert-danger d-flex align-items-center" role="alert">
					<i className="bi bi-exclamation-triangle-fill me-2"></i>
					<div>
						<strong>Error:</strong> {error}
					</div>
				</div>
				<button className="btn btn-primary" onClick={fetchUsers}>
					<i className="bi bi-arrow-clockwise me-2"></i>
					Retry
				</button>
			</div>
		);
	}

	return (
		<>
			<BrowserTitle title={`Admin User List`} />
			<div className="container py-4">
				<PageHeader
					title="User Management"
					subtitle={`Total users: ${stats.total}`}
					actions={(
						<button className="btn btn-primary" onClick={() => navigate('/admin/users/create')}>
							<i className="bi bi-plus-circle me-2"></i>
							Create User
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
											<i className="bi bi-people text-primary fs-4"></i>
										</div>
									</div>
									<div className="flex-grow-1 ms-3">
										<h6 className="text-muted mb-1">Total Users</h6>
										<h3 className="mb-0">{stats.total}</h3>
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
											<i className="bi bi-check-circle text-success fs-4"></i>
										</div>
									</div>
									<div className="flex-grow-1 ms-3">
										<h6 className="text-muted mb-1">Activated</h6>
										<h3 className="mb-0">{stats.activated}</h3>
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
											<i className="bi bi-x-circle text-danger fs-4"></i>
										</div>
									</div>
									<div className="flex-grow-1 ms-3">
										<h6 className="text-muted mb-1">Deactivated</h6>
										<h3 className="mb-0">{stats.deactivated}</h3>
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
											<i className="bi bi-person-plus text-warning fs-4"></i>
										</div>
									</div>
									<div className="flex-grow-1 ms-3">
										<h6 className="text-muted mb-1">New This Month</h6>
										<h3 className="mb-0">{stats.newThisMonth}</h3>
									</div>
								</div>
							</div>
						</div>
					</div>
				</div>

				<div className="card border-0 shadow-sm mb-4">
					<div className="card-body">
						<form className="row g-3 align-items-end" onSubmit={handleLimitSubmit}>
							<div className="col-12 col-md-6 col-lg-4 col-xxl-3">
								<div className="input-group">
									<label className="input-group-text" htmlFor="usersPerPage">Records Per Page</label>
									<input
										id="usersPerPage"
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
						<div className="row g-3 align-items-center mb-3">
							<div className="col-12 col-lg-6">
								<div className="d-flex flex-wrap gap-2" role="group" aria-label="Filter by role">
									{ROLE_FILTERS.map((filter) => (
										<button
											key={filter.value || 'all'}
											type="button"
											className={`btn btn-outline-primary ${selectedRole === filter.value ? 'active' : ''}`}
											onClick={() => handleRoleFilter(filter.value)}
										>
											{filter.label}
										</button>
									))}
								</div>
							</div>
							<div className="col-12 col-lg-6">
								<div className="d-flex flex-wrap justify-content-lg-end gap-2" role="group" aria-label="Filter by status">
									{STATUS_FILTERS.map((filter) => (
										<button
											key={filter.value || 'all'}
											type="button"
											className={`btn ${filter.buttonClass} ${selectedStatus === filter.value ? 'active' : ''}`}
											onClick={() => handleStatusFilter(filter.value)}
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
								id="searchUser"
								placeholder="Search by name or email..."
								value={searchInput}
								onChange={(event) => setSearchInput(event.target.value)}
							/>
							<button className="btn btn-outline-primary" type="submit">Search</button>
						</form>
					</div>
				</div>

				{users.length === 0 ? (
					<div className="card border-0 shadow-sm">
						<div className="card-body text-center py-5">
							<div className="mb-4">
								<i className="bi bi-people text-muted" style={{ fontSize: '5rem', opacity: 0.3 }}></i>
							</div>
							<h4 className="mb-3">No Users Yet</h4>
							<p className="text-muted mb-0">Try adjusting the search, filters, or page size.</p>
						</div>
					</div>
				) : (
					<>
						<div className="row g-4" id="usersContainer">
							{users.map((user) => {
								const statusMeta = STATUS_META[user.status] || STATUS_META.Activated;
								const roleMeta = ROLE_META[user.role] || { badgeClass: 'bg-secondary', label: user.role };
								const isBusinessAccount = String(user?.role || '').toLowerCase() === 'business';
								const canApproveBusiness = isBusinessPendingApproval(user);

								return (
									<div key={user._id} className="col-12 user-card">
										<div className="card border-0 shadow-sm h-100">
											<div className="card-header bg-white">
												<div className="d-flex justify-content-between align-items-center gap-3 flex-wrap">
													<h5 className="mb-0">
														<i className="bi bi-person-circle me-2"></i>
														{user.name || user.email}
													</h5>
													<div className="d-flex align-items-center gap-2">
														<span className={`badge ${statusMeta.badgeClass}`}>{statusMeta.label}</span>
													</div>
												</div>
											</div>
											<div className="card-body">
												<div className="row g-3 align-items-center">
													<div className="col-sm-12 col-md-9">
														<div className="row g-3 mb-3 mb-md-0">
															<div className="col-sm-4 col-md-4">
																<div className="d-flex align-items-start">
																	<i className="bi bi-envelope text-primary me-2 mt-1"></i>
																	<div>
																		<p className="text-muted small mb-1">Email</p>
																		<p className="mb-0 fw-semibold text-break">{user.email}</p>
																	</div>
																</div>
															</div>
															<div className="col-sm-4 col-md-4">
																<div className="d-flex align-items-start">
																	<i className="bi bi-shield text-success me-2 mt-1"></i>
																	<div>
																		<p className="text-muted small mb-1">Role</p>
																		<p className="mb-0">
																			<span className={`badge ${roleMeta.badgeClass}`}>{roleMeta.label}</span>
																		</p>
																	</div>
																</div>
															</div>
															<div className="col-sm-4 col-md-4">
																<div className="d-flex align-items-start">
																	<i className="bi bi-calendar-plus text-info me-2 mt-1"></i>
																	<div>
																		<p className="text-muted small mb-1">Created Date</p>
																		<p className="mb-0 fw-semibold">
																			{user.createdAt ? new Intl.DateTimeFormat('en-GB', {
																				day: '2-digit',
																				month: 'short',
																				year: 'numeric',
																			}).format(new Date(user.createdAt)) : 'N/A'}
																		</p>
																	</div>
																</div>
															</div>
																<div className="col-sm-4 col-md-4">
																	<div className="d-flex align-items-start">
																		<i className="bi bi-phone text-warning me-2 mt-1"></i>
																		<div>
																			<p className="text-muted small mb-1">Mapped Devices</p>
																			<p className="mb-0 fw-semibold">{user.mappedDevicesCount || 0}</p>
																		</div>
																	</div>
																</div>
														</div>
													</div>

													<div className="col-sm-12 col-md-3 d-flex flex-column align-items-md-end gap-2">
														{canApproveBusiness && (
															<button
																type="button"
																className="btn btn-outline-success w-100"
																onClick={() => handleApproveBusinessAccount(user)}
																disabled={approvingUserId === user._id}
																title="Approve this pending business account"
															>
																{approvingUserId === user._id ? (
																	<span className="spinner-border spinner-border-sm" role="status" aria-hidden="true"></span>
																) : (
																	<>
																		<i className="bi bi-check2-circle me-1"></i>
																		Approve
																	</>
																)}
															</button>
														)}
														<div className="btn-group flex-wrap" role="group">
															<button
																type="button"
																className="btn btn-outline-secondary"
																onClick={() => handleViewDetails(user._id)}
																title="View"
																aria-label="View"
															>
																<i className="bi bi-eye"></i>
															</button>
															<button
																type="button"
																className="btn btn-outline-primary"
																onClick={() => navigate(`/admin/users/edit/${user._id}`)}
																title="Edit"
																aria-label="Edit"
															>
																<i className="bi bi-pencil"></i>
															</button>
															{isBusinessAccount && (
																<button
																	type="button"
																	className="btn btn-outline-success"
																	onClick={() => handleApproveBusinessAccount(user)}
																	disabled={!canApproveBusiness || approvingUserId === user._id}
																	title={canApproveBusiness ? 'Approve this pending business account' : 'Only pending business accounts can be approved'}
																	aria-label="Approve business account"
																>
																	{approvingUserId === user._id ? (
																		<span className="spinner-border spinner-border-sm" role="status" aria-hidden="true"></span>
																	) : (
																		<i className="bi bi-check2-circle"></i>
																	)}
																</button>
															)}
															<button
																type="button"
																className="btn btn-outline-danger"
																onClick={() => handleDelete(user._id)}
																disabled={deletingId === user._id || approvingUserId === user._id}
																title="Delete"
																aria-label="Delete"
															>
																{deletingId === user._id ? (
																	<span className="spinner-border spinner-border-sm" role="status" aria-hidden="true"></span>
																) : (
																	<i className="bi bi-trash"></i>
																)}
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
								<div className="d-flex justify-content-between align-items-center flex-wrap gap-2">
									<small className="text-muted">
										Showing <strong>{users.length}</strong> of <strong>{pagination.totalRecords}</strong> users
									</small>
									<small className="text-muted">
										<i className="bi bi-info-circle me-1"></i>
										Use search and filters to find specific users
									</small>
								</div>
							</div>
						</div>

						{pagination.totalPages > 1 && (
							<nav aria-label="Users pagination" className="mt-4">
								<ul className="pagination justify-content-center flex-wrap">
									<li className={`page-item ${pagination.hasPrev ? '' : 'disabled'}`}>
										<button
											type="button"
											className="page-link"
											onClick={() => updateQueryParams({ page: pagination.page - 1 })}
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
												onClick={() => updateQueryParams({ page: pageNumber })}
											>
												{pageNumber}
											</button>
										</li>
									))}
									<li className={`page-item ${pagination.hasNext ? '' : 'disabled'}`}>
										<button
											type="button"
											className="page-link"
											onClick={() => updateQueryParams({ page: pagination.page + 1 })}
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

				{selectedUser && (
					<div className="modal d-block bg-dark bg-opacity-50" onClick={() => setSelectedUser(null)}>
						<div className="modal-dialog modal-dialog-centered modal-lg" onClick={(e) => e.stopPropagation()}>
							<div className="modal-content">
								<div className="modal-header">
									<h5 className="modal-title">
										<i className="bi bi-person-circle me-2"></i>
										User Details
									</h5>
									<button type="button" className="btn-close" onClick={() => setSelectedUser(null)}></button>
								</div>
								<div className="modal-body">
									<dl className="row mb-4">
										<dt className="col-sm-4">Name</dt>
										<dd className="col-sm-8">{selectedUser.name}</dd>

										<dt className="col-sm-4">Email</dt>
										<dd className="col-sm-8">{selectedUser.email}</dd>

										<dt className="col-sm-4">Role</dt>
										<dd className="col-sm-8">
											<span className={`badge ${(ROLE_META[selectedUser.role] || { badgeClass: 'bg-secondary' }).badgeClass}`}>
												{(ROLE_META[selectedUser.role] || { label: selectedUser.role }).label}
											</span>
										</dd>

										<dt className="col-sm-4">Status</dt>
										<dd className="col-sm-8">
											<span className={`badge ${(STATUS_META[selectedUser.status] || STATUS_META.Activated).badgeClass}`}>
												{(STATUS_META[selectedUser.status] || STATUS_META.Activated).label}
											</span>
										</dd>

										{String(selectedUser.role || '').toLowerCase() === 'business' && (
											<>
												<dt className="col-sm-4">Company Name</dt>
												<dd className="col-sm-8">{selectedUser.companyName || 'N/A'}</dd>

												<dt className="col-sm-4">Company Description</dt>
												<dd className="col-sm-8">{selectedUser.companyDescription || 'N/A'}</dd>
											</>
										)}

										<dt className="col-sm-4">User ID</dt>
										<dd className="col-sm-8"><code>{selectedUser._id}</code></dd>

										<dt className="col-sm-4">Created</dt>
										<dd className="col-sm-8">{selectedUser.createdAt ? new Date(selectedUser.createdAt).toLocaleString() : 'N/A'}</dd>

										<dt className="col-sm-4">Last Updated</dt>
										<dd className="col-sm-8">{selectedUser.updatedAt ? new Date(selectedUser.updatedAt).toLocaleString() : 'N/A'}</dd>
									</dl>

									<div className="card border-0 bg-light mb-4">
										<div className="card-body">
											<div className="d-flex justify-content-between align-items-center gap-3 flex-wrap mb-3">
												<div>
													<h6 className="mb-1">Mapped Devices</h6>
													<p className="text-muted small mb-0">These devices will receive user-targeted push notifications.</p>
												</div>
												<span className="badge bg-primary-subtle text-primary-emphasis border">{selectedUserDevices.length} device{selectedUserDevices.length === 1 ? '' : 's'}</span>
											</div>

											{isLoadingUserDevices ? (
												<div className="text-muted small">Loading mapped devices...</div>
											) : selectedUserDevices.length === 0 ? (
												<div className="text-muted small">No mapped devices found for this user.</div>
											) : (
												<div className="list-group list-group-flush">
													{selectedUserDevices.map((device) => (
														<div key={device.id} className="list-group-item bg-transparent px-0">
															<div className="d-flex justify-content-between align-items-start gap-3 flex-wrap">
																<div>
																	<div className="fw-semibold mb-1 text-break">{getMappedDeviceTitle(device)}</div>
																	<div className="small text-muted text-break mb-1">User agent: {device.userAgent || 'Not available'}</div>
																	<div className="text-muted small text-break mb-1">{device.endpoint}</div>
																	<div className="small text-muted">Last used: {device.lastUsedAt ? new Date(device.lastUsedAt).toLocaleString() : 'Not available'}</div>
																</div>
																<button
																	type="button"
																	className="btn btn-sm btn-outline-danger"
																	onClick={() => handleDeleteMappedDevice(device)}
																	disabled={deletingDeviceId === device.id}
																>
																	{deletingDeviceId === device.id ? (
																		<span className="spinner-border spinner-border-sm" role="status" aria-hidden="true"></span>
																	) : (
																		<>
																			<i className="bi bi-trash me-1"></i>
																			Delete
																		</>
																	)}
																</button>
															</div>
														</div>
													))}
												</div>
											)}
										</div>
									</div>

									<div className="card border-0 shadow-sm">
										<div className="card-body">
											<h6 className="mb-3">Send Push Notification</h6>
											<form onSubmit={handleSendNotification}>
												<div className="row g-3">
													<div className="col-12 col-md-6">
														<label className="form-label">Title</label>
														<input className="form-control" value={notificationForm.title} onChange={(event) => handleNotificationFormChange('title', event.target.value)} required />
													</div>
													<div className="col-12 col-md-6">
														<label className="form-label">URL</label>
														<input className="form-control" value={notificationForm.url} onChange={(event) => handleNotificationFormChange('url', event.target.value)} placeholder="Optional" />
													</div>
													<div className="col-12">
														<label className="form-label">Body</label>
														<textarea className="form-control" rows="3" value={notificationForm.body} onChange={(event) => handleNotificationFormChange('body', event.target.value)} required />
													</div>
													<div className="col-12 col-md-6">
														<label className="form-label">Tag</label>
														<input className="form-control" value={notificationForm.tag} onChange={(event) => handleNotificationFormChange('tag', event.target.value)} placeholder="Optional" />
													</div>
													<div className="col-12 col-md-6">
														<label className="form-label">Category</label>
														<input className="form-control" value={notificationForm.category} onChange={(event) => handleNotificationFormChange('category', event.target.value)} placeholder="Optional" />
													</div>
												</div>

												{notificationResult && (
													<div className={`alert alert-${notificationResult.type} mt-3 mb-0`} role="alert">
														<div className="fw-semibold">{notificationResult.message}</div>
														{notificationResult.summary && (
															<div className="small mt-1">Sent: {notificationResult.summary.sentCount} | Failed: {notificationResult.summary.failedCount} | Devices: {notificationResult.summary.totalDevices}</div>
														)}
														{notificationResult.results?.length > 0 && (
															<div className="mt-3">
																<div className="small fw-semibold mb-2">Per-device results</div>
																<div className="list-group list-group-flush rounded overflow-hidden border">
																	{notificationResult.results.map((result) => (
																		<div key={`${result.notificationId}-${result.deviceId}`} className="list-group-item">
																			<div className="d-flex justify-content-between align-items-start gap-3 flex-wrap">
																				<div>
																					<div className="fw-semibold text-break">{result.deviceId}</div>
																					<div className="small text-muted text-break">{result.endpoint}</div>
																					{result.errorMessage && (
																						<div className="small text-danger mt-1">{result.errorMessage}</div>
																					)}
																				</div>
																				<span className={`badge ${result.status === 'sent' ? 'bg-success' : 'bg-danger'}`}>{result.status}</span>
																			</div>
																		</div>
																	))}
																</div>
															</div>
														)}
													</div>
												)}

												<div className="d-flex justify-content-end mt-3">
													<button type="submit" className="btn btn-primary" disabled={isSendingNotification || isLoadingUserDevices || selectedUserDevices.length === 0}>
														{isSendingNotification ? 'Sending...' : 'Send Notification'}
													</button>
												</div>
											</form>
										</div>
									</div>
								</div>
								<div className="modal-footer">
									{String(selectedUser?.role || '').toLowerCase() === 'business' && (
										<button
											type="button"
											className="btn btn-success"
											onClick={() => handleApproveBusinessAccount(selectedUser)}
											disabled={!isBusinessPendingApproval(selectedUser) || approvingUserId === selectedUser._id}
										>
											{approvingUserId === selectedUser._id ? (
												<>
													<span className="spinner-border spinner-border-sm me-2" role="status" aria-hidden="true"></span>
													Approving...
												</>
											) : (
												<>
													<i className="bi bi-check2-circle me-1"></i>Approve
												</>
											)}
										</button>
									)}
									<button
										type="button"
										className="btn btn-outline-warning"
										onClick={() => {
											setSelectedUser(null);
											navigate(`/admin/users/edit/${selectedUser._id}`);
										}}
									>
										<i className="bi bi-pencil me-1"></i>Edit
									</button>
									<button type="button" className="btn btn-secondary" onClick={() => setSelectedUser(null)}>
										Close
									</button>
								</div>
							</div>
						</div>
					</div>
				)}
			</div>
		</>
	);
}

export default AdminUserList;
