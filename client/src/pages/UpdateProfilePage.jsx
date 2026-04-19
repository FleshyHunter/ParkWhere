import { useEffect, useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import BrowserTitle from '../components/BrowserTitle';
import PushNotifications, { PUSH_SUBSCRIPTION_CHANGED_EVENT_NAME } from '../components/PushNotifications';
import userService from '../services/userService';
import authTokenStore from '../services/authTokenStore';
import PageHeader from '../components/PageHeader';

const initialFormData = {
	name: '',
	email: '',
	password: '',
	confirmPassword: '',
};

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

function UpdateProfilePage({ onAddMessage }) {
	const navigate = useNavigate();
	const [formData, setFormData] = useState(initialFormData);
	const [userProfile, setUserProfile] = useState(null);
	const [isSubmitting, setIsSubmitting] = useState(false);
	const [isSendingVerification, setIsSendingVerification] = useState(false);
	const [mappedDevices, setMappedDevices] = useState([]);
	const [isLoadingMappedDevices, setIsLoadingMappedDevices] = useState(false);
	const [deletingMappedDeviceId, setDeletingMappedDeviceId] = useState(null);

	const loadMappedDevices = useCallback(async () => {
		if (!authTokenStore.hasAuthSession()) {
			return;
		}

		try {
			setIsLoadingMappedDevices(true);
			const result = await userService.getMappedDevices();
			setMappedDevices(result?.devices || []);
		} catch (err) {
			onAddMessage?.({
				type: 'danger',
				title: 'Unable to load mapped devices',
				content: err instanceof Error ? err.message : 'Unable to retrieve mapped devices right now.',
			});
		} finally {
			setIsLoadingMappedDevices(false);
		}
	}, [onAddMessage]);

	useEffect(() => {
		let isActive = true;

		const loadUserProfile = async () => {
			try {
				let profileResult = null;

				if (!authTokenStore.hasAuthSession()) {
					profileResult = await userService.hydrateAuthSession();
				}

				if (!isActive) {
					return;
				}

				if (!authTokenStore.hasAuthSession()) {
					onAddMessage?.({
						type: 'warning',
						title: 'Not logged in',
						content: 'Please login to access your profile.',
					});
					navigate('/', { replace: true });
					return;
				}

				const result = profileResult || (await userService.getProfile());
				if (!isActive) {
					return;
				}

				setUserProfile(result?.user || null);
				setFormData((prev) => ({
					...prev,
					name: result?.user?.name || '',
					email: result?.user?.email || '',
				}));
			} catch (err) {
				if (!isActive) {
					return;
				}

				if (err instanceof Error && err.message === 'Unauthorized') {
					onAddMessage?.({
						type: 'warning',
						title: 'Session expired',
						content: 'Please login again to access your profile.',
					});
					navigate('/', { replace: true });
					return;
				}

				onAddMessage?.({
					type: 'danger',
					title: 'Unable to load profile',
					content: err instanceof Error ? err.message : 'Unable to retrieve your profile details right now.',
				});
			}
		};

		loadUserProfile();

		return () => {
			isActive = false;
		};
	}, [navigate, onAddMessage]);

	useEffect(() => {
		loadMappedDevices();
	}, [loadMappedDevices]);

	useEffect(() => {
		window.addEventListener(PUSH_SUBSCRIPTION_CHANGED_EVENT_NAME, loadMappedDevices);
		return () => {
			window.removeEventListener(PUSH_SUBSCRIPTION_CHANGED_EVENT_NAME, loadMappedDevices);
		};
	}, [loadMappedDevices]);

	const handleChange = (event) => {
		const { name, value } = event.target;
		setFormData((prev) => ({ ...prev, [name]: value }));
	};

	const handleSendVerificationEmail = async () => {
		setIsSendingVerification(true);
		try {
			const result = await userService.resendVerifyEmail();
			const successContent =
				Array.isArray(result?.messages) && result.messages.length > 0
					? result.messages.join(' ')
					: result?.message || 'Verification email has been sent.';

			onAddMessage?.({
				type: 'success',
				title: 'Verification email sent',
				content: successContent,
			});
		} catch (err) {
			onAddMessage?.({
				type: 'danger',
				title: 'Unable to send verification email',
				content: err instanceof Error ? err.message : 'Unable to send verification email right now.',
			});
		} finally {
			setIsSendingVerification(false);
		}
	};

	const handleDeleteMappedDevice = async (device) => {
		if (!device?.id || deletingMappedDeviceId) {
			return;
		}

		const mappedDeviceLabel = getMappedDeviceLabel(device);
		if (!window.confirm(`Delete mapped device ${mappedDeviceLabel}?`)) {
			return;
		}

		try {
			setDeletingMappedDeviceId(device.id);
			const result = await userService.deleteMappedDevice(device.id);
			const deletedDeviceId = result?.device?.deviceId || mappedDeviceLabel;
			setMappedDevices((currentDevices) => currentDevices.filter((entry) => entry.id !== device.id));
			onAddMessage?.({
				type: 'success',
				title: 'Mapped device deleted',
				content: `Deleted mapped device ${deletedDeviceId}.`,
			});
		} catch (err) {
			onAddMessage?.({
				type: 'danger',
				title: 'Unable to delete mapped device',
				content: err instanceof Error ? err.message : 'Unable to delete mapped device right now.',
			});
		} finally {
			setDeletingMappedDeviceId(null);
		}
	};

	const handleSubmit = async (event) => {
		event.preventDefault();
		setIsSubmitting(true);

		try {
			const result = await userService.updateProfile(formData);
			const successContent =
				Array.isArray(result?.messages) && result.messages.length > 0
					? result.messages.join(' ')
					: result?.message || 'Profile updated successfully.';

			onAddMessage?.({
				type: 'success',
				title: 'Profile updated',
				content: successContent,
			});

			setFormData((prev) => ({
				...prev,
				password: '',
				confirmPassword: '',
			}));

			// Refresh the displayed profile data
			const refreshed = await userService.getProfile();
			setUserProfile(refreshed?.user || null);
		} catch (err) {
			if (err instanceof Error && err.message === 'Unauthorized') {
				onAddMessage?.({
					type: 'warning',
					title: 'Session expired',
					content: 'Please login again to update your profile.',
				});
				navigate('/', { replace: true });
				return;
			}

			onAddMessage?.({
				type: 'danger',
				title: 'Update profile failed',
				content: err instanceof Error ? err.message : 'Unable to update profile right now.',
			});
		} finally {
			setIsSubmitting(false);
		}
	};

	const formattedCreatedDate = userProfile?.createdAt
		? new Intl.DateTimeFormat('en-GB', {
			day: '2-digit',
			month: 'short',
			year: 'numeric',
			hour: '2-digit',
			minute: '2-digit',
		}).format(new Date(userProfile.createdAt))
		: 'N/A';

	const displayUserId = userProfile?._id || userProfile?.id || 'N/A';
	const normalizedAccountStatus = userProfile?.status || 'Activated';
	const isUnverified = normalizedAccountStatus === 'Unverified';

	const accountStatusMeta = {
		Activated: {
			icon: 'bi-check-circle-fill',
			iconClass: 'text-success',
			badgeClass: 'bg-success',
			label: 'Activated',
		},
		Unverified: {
			icon: 'bi-exclamation-circle-fill',
			iconClass: 'text-warning',
			badgeClass: 'bg-warning text-dark',
			label: 'Unverified',
		},
		Deactivated: {
			icon: 'bi-x-circle-fill',
			iconClass: 'text-danger',
			badgeClass: 'bg-danger',
			label: 'Deactivated',
		},
	};
	const resolvedAccountStatus = accountStatusMeta[normalizedAccountStatus] || accountStatusMeta.Activated;

	return (
		<>
			<BrowserTitle title="Profile" />
			<main className="py-4">
				<div className="container">
					<PageHeader
						title="Profile"
						subtitle="Manage your name, email address and password."
						className="mb-4"
					/>
					<form onSubmit={handleSubmit} noValidate>
						<div className="row g-4">
							<div className="col-lg-9">
								<div className="card border-0 shadow-sm mb-4">
									<div className="card-header">
										<h5 className="mb-0">
											<i className="bi bi-person-circle me-2"></i>Personal Information
										</h5>
									</div>
									<div className="card-body">
										<div className="form-group mb-3">
											<label className="form-label" htmlFor="update-profile-name">
												<i className="bi bi-person me-1 text-primary"></i>Full Name
											</label>
											<input
												id="update-profile-name"
												type="text"
												name="name"
												className="form-control"
												placeholder="Enter full name"
												value={formData.name}
												onChange={handleChange}
												required
											/>
											<small className="text-muted">Your display name in the system</small>
										</div>

										<div className="form-group mb-0">
											<label className="form-label" htmlFor="update-profile-email">
												<i className="bi bi-envelope me-1 text-primary"></i>Email Address
											</label>
											<input
												id="update-profile-email"
												type="email"
												name="email"
												className="form-control"
												placeholder="Enter email address"
												value={formData.email}
												onChange={handleChange}
												required
											/>
											<small className="text-muted">Used for login and notifications. Changing email requires verification.</small>
										</div>
									</div>
								</div>

								<div className="card border-0 shadow-sm mb-4">
									<div className="card-header">
										<h5 className="mb-0">
											<i className="bi bi-shield-lock me-2"></i>Change Password
										</h5>
									</div>
									<div className="card-body">
										<div className="row g-4">
											<div className="col-12 col-md-6">
												<label className="form-label" htmlFor="update-profile-password">
													<i className="bi bi-key me-1 text-primary"></i>New Password
												</label>
												<input
													id="update-profile-password"
													type="password"
													name="password"
													className="form-control"
													placeholder="Enter new password"
													value={formData.password}
													onChange={handleChange}
												/>
												<small className="text-muted">Leave blank to keep current password</small>
											</div>
											<div className="col-12 col-md-6">
												<label className="form-label" htmlFor="update-profile-confirm-password">
													<i className="bi bi-key-fill me-1 text-primary"></i>Confirm Password
												</label>
												<input
													id="update-profile-confirm-password"
													type="password"
													name="confirmPassword"
													className="form-control"
													placeholder="Confirm new password"
													value={formData.confirmPassword}
													onChange={handleChange}
												/>
												<small className="text-muted">Re-enter password to confirm</small>
											</div>
										</div>

										<div className="alert alert-info mt-3 py-2 small mb-0">
											<i className="bi bi-info-circle me-1"></i>
											Leave password fields blank if you do not want to change your password.
										</div>
									</div>
								</div>

								<PushNotifications onAddMessage={onAddMessage} renderInline />

								<div className="card border-0 shadow-sm mb-4">
									<div className="card-header bg-white">
										<h5 className="mb-0">
											<i className="bi bi-phone me-2"></i>Mapped Devices
										</h5>
									</div>
									<div className="card-body">
										<p className="text-muted small mb-3">These devices can receive user-targeted push notifications for your account.</p>

										{isLoadingMappedDevices ? (
											<div className="text-muted small">Loading mapped devices...</div>
										) : mappedDevices.length === 0 ? (
											<div className="text-muted small">No mapped devices found for your account.</div>
										) : (
											<div className="list-group list-group-flush">
												{mappedDevices.map((device) => (
													<div key={device.id} className="list-group-item px-0">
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
																disabled={deletingMappedDeviceId === device.id}
															>
																{deletingMappedDeviceId === device.id ? (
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

								<div className="card border-0 shadow-sm mb-4">
									<div className="card-body d-flex flex-column flex-md-row justify-content-between align-items-md-center gap-3">
										<div>
											<h5 className="mb-1">
												<i className="bi bi-clock-history me-2"></i>Notification History
											</h5>
											<p className="text-muted mb-0 small">Review your recent remote push notifications, including scheduled and failed deliveries.</p>
										</div>
										<button
											type="button"
											className="btn btn-outline-primary"
											onClick={() => navigate('/notifications')}
										>
											<i className="bi bi-arrow-right-circle me-2"></i>
											Open History
										</button>
									</div>
								</div>

								<div className="card border-0 shadow-sm mb-4">
									<div className="card-body">
										<div className="d-flex justify-content-between align-items-center">
											<button
												type="button"
												className="btn btn-outline-secondary"
												onClick={() => navigate(-1)}
											>
												<i className="bi bi-arrow-left me-1"></i>Back
											</button>
											<button type="submit" className="btn btn-primary" disabled={isSubmitting}>
												<i className="bi bi-save me-2"></i>
												{isSubmitting ? 'Updating...' : 'Save Changes'}
											</button>
										</div>
									</div>
								</div>
							</div>

							<div className="col-lg-3">
								<div className="card border-0 shadow-sm sticky-top" style={{ top: '20px' }}>
									<div className="card-header bg-white">
										<h6 className="mb-0">
											<i className="bi bi-info-circle me-2"></i>Account Information
										</h6>
									</div>
									<div className="card-body">
										<div className="mb-3">
											<h6 className="text-muted small mb-2">USER ID</h6>
											<code className="small">{displayUserId}</code>
										</div>

										<div className="mb-3">
											<h6 className="text-muted small mb-2">CREATED DATE</h6>
											<p className="mb-0 small">{formattedCreatedDate}</p>
										</div>

										<div className="mb-3">
											<h6 className="text-muted small mb-2">ACCOUNT STATUS</h6>
											<div className="text-center py-2">
												<i
													className={`bi ${resolvedAccountStatus.icon} ${resolvedAccountStatus.iconClass}`}
													style={{ fontSize: '2rem' }}
												></i>
												<p className="mb-0 small mt-2">
													<span className={`badge ${resolvedAccountStatus.badgeClass}`}>
														{resolvedAccountStatus.label}
													</span>
												</p>
												{isUnverified && (
													<button
														type="button"
														className="btn btn-sm btn-warning mt-2"
														onClick={handleSendVerificationEmail}
														disabled={isSendingVerification}
													>
														<i className="bi bi-envelope-check me-1"></i>
														{isSendingVerification ? 'Sending...' : 'Send Verification Email'}
													</button>
												)}
											</div>
										</div>

										<hr />

										<div className="mb-0">
											<h6 className="text-muted small mb-2">QUICK INFO</h6>
											<ul className="small text-muted ps-3 mb-0">
												<li className="mb-2">Email changes require clicking a link sent to the new email</li>
												<li className="mb-2">Password updates are applied securely</li>
												<li className="mb-0">Contact support if account details look incorrect</li>
											</ul>
										</div>
									</div>
								</div>
							</div>
						</div>
					</form>
				</div>
			</main>
		</>
	);
}

export default UpdateProfilePage;
