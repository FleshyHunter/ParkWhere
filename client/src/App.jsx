import { useCallback, useEffect, useRef, useState } from 'react';
import { HelmetProvider } from 'react-helmet-async';
import { Navigate, Route, Routes, useLocation, useNavigate, useParams } from 'react-router-dom';
import Navbar from './components/Navbar';
import Footer from './components/Footer';
import Messages from './components/Messages';
import BrowsePage from './pages/BrowsePage';
import PushNotifications from './components/PushNotifications';
import AdBanner from './components/AdBanner';
import CarparkAPIsList from './pages/CarparkAPIsList';
import CarparkDetailsPage from './pages/CarparkDetailsPage';
import FindCarpark from './pages/FindCarpark';
import BusinessDashboardPage from './pages/BusinessDashboardPage';
import ContactUsAdsPage from './pages/ContactUsAdsPage';
import ActivityPage from './pages/ActivityPage';
import CreateUserPage from './pages/CreateUserPage';
import ForgotPasswordPage from './pages/ForgotPasswordPage';
import HomePage from './pages/HomePage';
import NotificationHistoryPage from './pages/NotificationHistoryPage';
import ResetPasswordPage from './pages/ResetPasswordPage';
import UpdateProfilePage from './pages/UpdateProfilePage';
import AdminUserForm from './pages/AdminUserForm';
import AdminUserList from './pages/AdminUserList';
import AdminReviewList from './pages/AdminReviewList';
import AdminAdModerationPage from './pages/AdminAdModerationPage';
import AdminCarparkList from './pages/AdminCarparkList';
import AdminCarparkForm from './pages/AdminCarparkForm';
import AdminSourceCarparkForm from './pages/AdminSourceCarparkForm';
import AuthAPIsList from './pages/AuthAPIsList';
import ChangeEmailRouteHandler from './routeHandlers/ChangeEmailRouteHandler';
import VerifyEmailRouteHandler from './routeHandlers/VerifyEmailRouteHandler';
import userService from './services/userService';
import businessAuthService from './services/businessAuthService';

const NOTIFICATION_READ_QUERY_PARAM = 'notificationReadId';

function EditUserPage({ onAddMessage }) {
	const navigate = useNavigate();
	const { id } = useParams();

	return (
		<AdminUserForm
			userId={id}
			onAddMessage={onAddMessage}
			onSuccess={(message) => {
				if (message) {
					onAddMessage?.(message);
				}
			}}
			onCancel={() => navigate('/admin/users')}
		/>
	);
}

function CreateUserAdminPage({ onAddMessage }) {
	const navigate = useNavigate();

	return (
		<AdminUserForm
			onAddMessage={onAddMessage}
			onSuccess={() => navigate('/admin/users')}
			onCancel={() => navigate('/admin/users')}
		/>
	);
}

function AdminRoute({ children, onAddMessage }) {
	const [isLoading, setIsLoading] = useState(true);
	const [isAuthorized, setIsAuthorized] = useState(false);
	const hasNotifiedRef = useRef(false);

	useEffect(() => {
		let isMounted = true;

		const checkAccess = async () => {
			try {
				const session = await userService.hydrateAuthSession();
				const role = (session?.user?.role || '').toLowerCase();

				if (isMounted) {
					setIsAuthorized(role === 'admin');
				}
			} catch {
				if (isMounted) {
					setIsAuthorized(false);
				}
			} finally {
				if (isMounted) {
					setIsLoading(false);
				}
			}
		};

		checkAccess();

		return () => {
			isMounted = false;
		};
	}, []);

	useEffect(() => {
		if (isLoading || isAuthorized || hasNotifiedRef.current) {
			return;
		}

		onAddMessage?.({
			type: 'danger',
			title: 'Access denied',
			content: 'You are not authorized to access admin pages.',
		});
		hasNotifiedRef.current = true;
	}, [isLoading, isAuthorized, onAddMessage]);

	if (isLoading) {
		return (
			<div className="container py-5 text-center">
				<div className="spinner-border text-primary" role="status">
					<span className="visually-hidden">Loading...</span>
				</div>
			</div>
		);
	}

	if (!isAuthorized) {
		return <Navigate to="/" replace />;
	}

	return children;
}

function BusinessRoute({ children, onAddMessage }) {
	const [isLoading, setIsLoading] = useState(true);
	const [isAuthorized, setIsAuthorized] = useState(false);
	const hasNotifiedRef = useRef(false);

	useEffect(() => {
		let isMounted = true;

		const checkAccess = async () => {
			try {
				let role = '';
				let status = '';

				try {
					const session = await userService.hydrateAuthSession();
					role = String(session?.user?.role || '').toLowerCase();
					status = String(session?.user?.status || '');
				} catch {
					const data = await businessAuthService.getProfile();
					role = String(data?.user?.role || '').toLowerCase();
					status = String(data?.user?.status || '');
				}

				if (isMounted) {
					setIsAuthorized(role === 'business' && status === 'Activated');
				}
			} catch {
				if (isMounted) {
					setIsAuthorized(false);
				}
			} finally {
				if (isMounted) {
					setIsLoading(false);
				}
			}
		};

		checkAccess();

		return () => {
			isMounted = false;
		};
	}, []);

	useEffect(() => {
		if (isLoading || isAuthorized || hasNotifiedRef.current) {
			return;
		}

		onAddMessage?.({
			type: 'danger',
			title: 'Access denied',
			content: 'You are not authorized to access business pages.',
		});
		hasNotifiedRef.current = true;
	}, [isLoading, isAuthorized, onAddMessage]);

	if (isLoading) {
		return (
			<div className="container py-5 text-center">
				<div className="spinner-border text-primary" role="status">
					<span className="visually-hidden">Loading...</span>
				</div>
			</div>
		);
	}

	if (!isAuthorized) {
		return <Navigate to="/" replace />;
	}

	return children;
}

function App() {
	const location = useLocation();
	const navigate = useNavigate();
	const [messages, setMessages] = useState([]);
	const shouldRenderGlobalPushNotifications = location.pathname !== '/updateprofile';

	const addMessage = useCallback((message) => {
		const id = typeof crypto !== 'undefined' && crypto.randomUUID
			? crypto.randomUUID()
			: `${Date.now()}-${Math.random().toString(16).slice(2)}`;
		const messageId = message?.id || id;

		setMessages((prev) => {
			const nextMessage = {
				id: messageId,
				canBeDismissed: true,
				...message,
			};

			const existingIndex = prev.findIndex((entry) => entry.id === messageId);

			if (existingIndex === -1) {
				return [...prev, nextMessage];
			}

			const nextMessages = [...prev];
			nextMessages[existingIndex] = nextMessage;
			return nextMessages;
		});
	}, []);

	const dismissMessage = useCallback((id) => {
		setMessages((prev) => prev.filter((message) => message.id !== id));
	}, []);

	useEffect(() => {
		const searchParams = new URLSearchParams(location.search);
		const notificationId = searchParams.get(NOTIFICATION_READ_QUERY_PARAM);

		if (!notificationId) {
			return;
		}

		let isActive = true;

		const clearNotificationReadQueryParam = () => {
			const nextSearchParams = new URLSearchParams(location.search);
			nextSearchParams.delete(NOTIFICATION_READ_QUERY_PARAM);
			navigate({
				pathname: location.pathname,
				search: nextSearchParams.toString() ? `?${nextSearchParams.toString()}` : '',
				hash: location.hash,
			}, { replace: true });
		};

		const markNotificationAsRead = async () => {
			try {
				await userService.setNotificationReadState(notificationId, true);
			} catch {
				// Ignore failures here so navigation still succeeds when a session is unavailable.
			} finally {
				if (isActive) {
					clearNotificationReadQueryParam();
				}
			}
		};

		markNotificationAsRead();

		return () => {
			isActive = false;
		};
	}, [location.hash, location.pathname, location.search, navigate]);

	return (
		<HelmetProvider>
			<div className="container d-flex flex-column min-vh-100">
				<Navbar onAddMessage={addMessage} />
				{shouldRenderGlobalPushNotifications && (
					<PushNotifications onAddMessage={addMessage} onDismissMessage={dismissMessage} />
				)}
				<Messages messages={messages} onDismiss={dismissMessage} />
				<main className="flex-grow-1 pb-5">
					<Routes>
						<Route path="/" element={<HomePage />} />
						<Route path="/browse" element={<BrowsePage />} />
						<Route path="/find-carpark" element={<FindCarpark />} />
						<Route path="/ads/advertise" element={<ContactUsAdsPage />} />
						<Route path="/business/dashboard" element={<BusinessRoute onAddMessage={addMessage}><BusinessDashboardPage /></BusinessRoute>} />
						<Route path="/activity" element={<ActivityPage />} />
						<Route path="/carparks/:source/:code" element={<CarparkDetailsPage />} />
						<Route path="/createuser" element={<CreateUserPage onAddMessage={addMessage} />} />
						<Route path="/forgetpassword" element={<ForgotPasswordPage onAddMessage={addMessage} />} />
						<Route path="/notifications" element={<NotificationHistoryPage onAddMessage={addMessage} />} />
						<Route path="/updateprofile" element={<UpdateProfilePage onAddMessage={addMessage} />} />
						<Route path="/resetpassword/:id/:token" element={<ResetPasswordPage onAddMessage={addMessage} />} />
						<Route path="/changeemail/:id/:token" element={<ChangeEmailRouteHandler onAddMessage={addMessage} />} />
						<Route path="/verifyemail/:id/:token" element={<VerifyEmailRouteHandler onAddMessage={addMessage} />} />
						<Route path="/api/carparks" element={<CarparkAPIsList onAddMessage={addMessage} />} />
						<Route path="/api/auth" element={<AuthAPIsList onAddMessage={addMessage} />} />
						<Route path="/admin/users" element={<AdminRoute onAddMessage={addMessage}><AdminUserList /></AdminRoute>} />
						<Route path="/admin/users/create" element={<AdminRoute onAddMessage={addMessage}><CreateUserAdminPage onAddMessage={addMessage} /></AdminRoute>} />
						<Route path="/admin/users/edit/:id" element={<AdminRoute onAddMessage={addMessage}><EditUserPage onAddMessage={addMessage} /></AdminRoute>} />
						<Route path="/admin/reviews" element={<AdminRoute onAddMessage={addMessage}><AdminReviewList /></AdminRoute>} />
						<Route path="/admin/ads" element={<AdminRoute onAddMessage={addMessage}><AdminAdModerationPage /></AdminRoute>} />
						<Route path="/admin/carparks" element={<AdminRoute onAddMessage={addMessage}><AdminCarparkList /></AdminRoute>} />
						<Route path="/admin/carparks/create" element={<AdminRoute onAddMessage={addMessage}><AdminCarparkForm /></AdminRoute>} />
						<Route path="/admin/carparks/edit/:id" element={<AdminRoute onAddMessage={addMessage}><AdminCarparkForm /></AdminRoute>} />
						<Route path="/admin/carparks/edit/:source/:id" element={<AdminRoute onAddMessage={addMessage}><AdminSourceCarparkForm /></AdminRoute>} />
						<Route path="*" element={<HomePage />} />
					</Routes>
				</main>
				<Footer />
				<AdBanner />
			</div>
		</HelmetProvider>
	);
}

export default App;
