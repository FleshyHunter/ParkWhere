import { useCallback, useEffect, useRef, useState } from 'react';
import * as bootstrap from 'bootstrap';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { PUSH_NOTIFICATION_EVENT_NAME, USER_LOGIN_EVENT_NAME, OPEN_LOGIN_MODAL_EVENT_NAME } from '../PushNotifications';
import userService from '../../services/userService';
import businessAuthService from '../../services/businessAuthService';
import authTokenStore from '../../services/authTokenStore';
import parkWhereLogo from '../../assets/ParkWhere.png';

const CARPARK_MENU_ITEMS = [
	{ to: '/browse', label: 'Browse' },
	{ to: '/find-carpark', label: 'Find Carparks' },
	{ to: '/find-carpark?filter=ev', label: 'Find EV Chargers' },
];

const API_MENU_ITEMS = [
	{ to: '/api/carparks', label: 'Carpark API Explorer' },
	{ to: '/api/auth', label: 'Auth API Explorer' },
];

const PUBLIC_ACCOUNT_MENU_ITEMS = [
	{ to: '/createuser', label: 'Create Account' },
	{ to: '/forgetpassword', label: 'Forgot Password' },
];

const AUTHENTICATED_ACCOUNT_MENU_ITEMS = [
	{ to: '/activity', label: 'My Activity' },
	{ to: '/updateprofile', label: 'Profile' },
	{ to: '/notifications', label: 'Notification History' },
];

const ADMIN_MENU_ITEMS = [
	{ to: '/admin/users', label: 'User Management' },
	{ to: '/admin/ads', label: 'Advertisement Moderation' },
	{ to: '/admin/reviews', label: 'Review Moderation' },
	{ to: '/admin/carparks', label: 'Carpark Management' },
];

function readAuthenticatedState() {
	return authTokenStore.hasAuthSession();
}

function NavbarDropdown({ label, menuKey, items, actionItems = [], openMenuKey, setOpenMenuKey, menuRef, onItemClick }) {
	const location = useLocation();

	const isItemActive = (to) => {
		const [targetPathname, targetQuery = ''] = String(to).split('?');
		if (location.pathname !== targetPathname) {
			return false;
		}

		if (!targetQuery) {
			return !location.search;
		}

		const currentParams = new URLSearchParams(location.search);
		const targetParams = new URLSearchParams(targetQuery);

		for (const [key, value] of targetParams.entries()) {
			if (currentParams.get(key) !== value) {
				return false;
			}
		}

		return true;
	};

	return (
		<li className="nav-item dropdown" ref={menuRef} style={{ zIndex: 1030 }}>
			<button
				type="button"
				className={`btn btn-link nav-link px-2 dropdown-toggle${openMenuKey === menuKey ? ' show' : ''}`}
				aria-expanded={openMenuKey === menuKey}
				onClick={(event) => {
					event.preventDefault();
					event.stopPropagation();
					setOpenMenuKey((currentKey) => currentKey === menuKey ? null : menuKey);
				}}
			>
				{label}
			</button>
			<ul className={`dropdown-menu dropdown-menu-end${openMenuKey === menuKey ? ' show' : ''}`}>
				{items.map((item) => (
					<li key={item.to}>
						<Link
							className={`dropdown-item${isItemActive(item.to) ? ' active' : ''}`}
							to={item.to}
							onClick={() => {
								setOpenMenuKey(null);
								onItemClick?.();
							}}
						>
							{item.label}
						</Link>
					</li>
				))}
				{actionItems.length > 0 && items.length > 0 && <li><hr className="dropdown-divider" /></li>}
				{actionItems.map((item) => (
					<li key={item.key}>
						<button
							type="button"
							className="dropdown-item"
							onClick={() => {
								setOpenMenuKey(null);
								onItemClick?.();
								item.onClick();
							}}
							disabled={item.disabled}
						>
							{item.label}
						</button>
					</li>
				))}
			</ul>
		</li>
	);
}

function MobileNavbarSection({ heading, sectionId, items, actionItems = [], onNavigate }) {
	if (items.length === 0 && actionItems.length === 0) {
		return null;
	}

	return (
		<div className="accordion-item border-0 border-bottom rounded-0">
			<h2 className="accordion-header" id={`${sectionId}-heading`}>
				<button
					className="accordion-button collapsed px-0"
					type="button"
					data-bs-toggle="collapse"
					data-bs-target={`#${sectionId}-collapse`}
					aria-expanded="false"
					aria-controls={`${sectionId}-collapse`}
				>
					{heading}
				</button>
			</h2>
			<div
				id={`${sectionId}-collapse`}
				className="accordion-collapse collapse"
				aria-labelledby={`${sectionId}-heading`}
			>
				<div className="accordion-body px-0 pb-2 pt-1">
					<div className="nav flex-column gap-1">
						{items.map((item) => (
							<NavLink
								key={item.to}
								className="nav-link px-0"
								to={item.to}
								onClick={onNavigate}
							>
								{item.label}
							</NavLink>
						))}
						{actionItems.map((item) => (
							<button
								key={item.key}
								type="button"
								className="btn btn-link nav-link px-0 text-start"
								onClick={item.onClick}
								disabled={item.disabled}
							>
								{item.label}
							</button>
						))}
					</div>
				</div>
			</div>
		</div>
	);
}

function Navbar({ onAddMessage }) {
	const navigate = useNavigate();
	const location = useLocation();
	const loginButtonRef = useRef(null);
	const loginModalRef = useRef(null);
	const mobileMenuRef = useRef(null);
	const carparkMenuRef = useRef(null);
	const accountMenuRef = useRef(null);
	const adminMenuRef = useRef(null);
	const apiMenuRef = useRef(null);
	const navbarCollapseRef = useRef(null);
	const [formData, setFormData] = useState({ email: '', password: '' });
	const [isAuthenticated, setIsAuthenticated] = useState(readAuthenticatedState);
	const [isAdmin, setIsAdmin] = useState(false);
	const [isBusiness, setIsBusiness] = useState(false);
	const [openMenuKey, setOpenMenuKey] = useState(null);
	const [isNavExpanded, setIsNavExpanded] = useState(false);
	const [isSubmitting, setIsSubmitting] = useState(false);
	const [isLoggingOut, setIsLoggingOut] = useState(false);
	const [loginErrorMessage, setLoginErrorMessage] = useState('');

	const closeNavbarMenus = useCallback(() => {
		setOpenMenuKey(null);
		setIsNavExpanded(false);
	}, []);

	useEffect(() => {
		let isMounted = true;

		const syncAuthState = async () => {
			if (!authTokenStore.hasAuthSession()) {
				if (isMounted) {
					setIsAuthenticated(false);
					setIsAdmin(false);
					setIsBusiness(false);
				}
				return;
			}

			try {
				const data = await userService.getProfile();
				const role = (data?.user?.role || '').toLowerCase();

				if (isMounted) {
					setIsAuthenticated(Boolean(data?.user?.id || data?.user?._id));
					setIsAdmin(role === 'admin');
					setIsBusiness(role === 'business');
				}
			} catch {
				try {
					const data = await businessAuthService.getProfile();
					const role = (data?.user?.role || '').toLowerCase();

					if (isMounted) {
						setIsAuthenticated(Boolean(data?.user?.id || data?.user?._id));
						setIsAdmin(false);
						setIsBusiness(role === 'business');
					}
				} catch {
					authTokenStore.clearAuthSession();
					if (isMounted) {
						setIsAuthenticated(false);
						setIsAdmin(false);
						setIsBusiness(false);
					}
				}
			}
		};

		syncAuthState();

		return () => {
			isMounted = false;
		};
	}, [location.pathname]);

	useEffect(() => {
		const element = loginModalRef.current;
		if (!element) {
			return undefined;
		}

		const handleHidden = () => {
			setLoginErrorMessage('');
			setFormData({ email: '', password: '' });
			// hidden.bs.modal fires after Bootstrap has done its own cleanup.
			// Remove any backdrop or body class that didn't get cleaned up
			// (e.g. an orphaned offcanvas-backdrop from the mobile login flow).
			document.querySelectorAll('.modal-backdrop, .offcanvas-backdrop').forEach((el) => el.remove());
			document.body.classList.remove('modal-open', 'overflow-hidden');
			document.body.style.overflow = '';
			document.body.style.paddingRight = '';

			if (loginButtonRef.current) {
				loginButtonRef.current.focus();
			}
		};

		element.addEventListener('hidden.bs.modal', handleHidden);
		return () => {
			element.removeEventListener('hidden.bs.modal', handleHidden);
		};
	}, [navigate]);

	useEffect(() => {
		const handleClickOutside = (event) => {
			const menuRefs = [carparkMenuRef, accountMenuRef, adminMenuRef, apiMenuRef];
			const clickedInsideAnyMenu = menuRefs.some((menuRef) => menuRef.current?.contains(event.target));

			if (!clickedInsideAnyMenu) {
				setOpenMenuKey(null);
			}
		};

		document.addEventListener('click', handleClickOutside);
		return () => {
			document.removeEventListener('click', handleClickOutside);
		};
	}, []);

	useEffect(() => {
		closeNavbarMenus();
	}, [location.pathname, location.search, closeNavbarMenus]);

	const openLoginModal = useCallback(() => {
		const element = loginModalRef.current;
		if (!element) {
			return;
		}

		setLoginErrorMessage('');

		const modal = bootstrap.Modal.getOrCreateInstance(element);
		modal.show();
	}, []);

	useEffect(() => {
		const handleOpenLoginModal = () => openLoginModal();
		window.addEventListener(OPEN_LOGIN_MODAL_EVENT_NAME, handleOpenLoginModal);
		return () => {
			window.removeEventListener(OPEN_LOGIN_MODAL_EVENT_NAME, handleOpenLoginModal);
		};
	}, [openLoginModal]);

	const closeMobileMenu = useCallback(() => {
		const element = mobileMenuRef.current;
		if (!element) {
			return;
		}

		bootstrap.Offcanvas.getOrCreateInstance(element).hide();
	}, []);

	useEffect(() => {
		const element = mobileMenuRef.current;
		if (!element) {
			return undefined;
		}

		const handleOffcanvasHidden = () => {
			document.querySelectorAll('.offcanvas-backdrop').forEach((el) => el.remove());
			document.body.classList.remove('overflow-hidden');
			document.body.style.overflow = '';
			document.body.style.paddingRight = '';
		};

		element.addEventListener('hidden.bs.offcanvas', handleOffcanvasHidden);
		return () => {
			element.removeEventListener('hidden.bs.offcanvas', handleOffcanvasHidden);
		};
	}, []);

	const handleNavbarToggle = useCallback(() => {
		setIsNavExpanded((currentValue) => !currentValue);
	}, []);

	const getNavClassName = ({ isActive }) => `nav-link px-2${isActive ? ' link-dark' : ''}`;

	const handleChange = (event) => {
		const { name, value } = event.target;
		if (loginErrorMessage) {
			setLoginErrorMessage('');
		}
		setFormData((prev) => ({ ...prev, [name]: value }));
	};

	const handleForgotPasswordClick = (event) => {
		event.preventDefault();

		const element = loginModalRef.current;
		if (element) {
			const modal = bootstrap.Modal.getOrCreateInstance(element);
			modal.hide();
		}

		navigate('/forgetpassword');
	};

	const handleCreateUserClick = (event) => {
		event.preventDefault();

		const element = loginModalRef.current;
		if (element) {
			const modal = bootstrap.Modal.getOrCreateInstance(element);
			modal.hide();
		}

		navigate('/createuser');
	};

	const handleMobileLoginClick = useCallback(() => {
		const element = mobileMenuRef.current;
		if (!element || !bootstrap.Offcanvas.getInstance(element)) {
			openLoginModal();
			return;
		}

		const handleHidden = () => {
			element.removeEventListener('hidden.bs.offcanvas', handleHidden);
			openLoginModal();
		};

		element.addEventListener('hidden.bs.offcanvas', handleHidden);
		closeMobileMenu();
	}, [closeMobileMenu, openLoginModal]);

	const handleMobileLogout = () => {
		closeMobileMenu();
		handleLogout();
	};

	const handleSubmit = async (event) => {
		event.preventDefault();
		setIsSubmitting(true);
		setLoginErrorMessage('');

		try {
			const loginResult = await userService.login(formData);

			const hydratedSession = await userService.getProfile();

			setIsAuthenticated(true);
			setIsAdmin((hydratedSession?.user?.role || '').toLowerCase() === 'admin');
			setIsBusiness((hydratedSession?.user?.role || '').toLowerCase() === 'business');
			onAddMessage?.({
				type: 'success',
				title: 'Login successful',
				content: loginResult?.message || 'You are now logged in.',
			});
			if (typeof window !== 'undefined') {
				window.dispatchEvent(new CustomEvent(USER_LOGIN_EVENT_NAME));
				window.dispatchEvent(new CustomEvent(PUSH_NOTIFICATION_EVENT_NAME, {
					detail: {
						title: 'Login successful',
						body: loginResult?.message || 'You are now logged in to ParkWhere.',
						tag: 'parkwhere-login-success',
						url: window.location.pathname || '/',
					},
				}));
			}

			const modal = bootstrap.Modal.getOrCreateInstance(loginModalRef.current);
			modal.hide();
		} catch (err) {
			setLoginErrorMessage(err instanceof Error ? err.message : 'Unable to login right now.');
		} finally {
			setIsSubmitting(false);
		}
	};

	const handleLogout = async () => {
		setIsLoggingOut(true);

		try {
			await userService.logout();
		} catch {
			// Business auth does not currently expose a logout endpoint; clear local session either way.
		} finally {
			authTokenStore.clearAuthSession();
			setIsAuthenticated(false);
			setIsAdmin(false);
			setIsBusiness(false);
			closeNavbarMenus();
			onAddMessage?.({
				type: 'success',
				title: 'Logout successful',
				content: 'You have been logged out.',
			});
			navigate('/');
			setIsLoggingOut(false);
		}
	};

	const accountActionItems = isAuthenticated
		? [{
			key: 'logout',
			label: isLoggingOut ? 'Logging out...' : 'Logout',
			onClick: handleLogout,
			disabled: isLoggingOut,
		}]
		: [];

	const mobileAccountActionItems = isAuthenticated
		? [{
			key: 'logout',
			label: isLoggingOut ? 'Logging out...' : 'Logout',
			onClick: handleMobileLogout,
			disabled: isLoggingOut,
		}]
		: [];

	return (
		<>
			<nav className="navbar py-3 d-lg-none">
				<div className="container-fluid px-0">
					<NavLink className="navbar-brand fw-bold d-inline-flex align-items-center gap-2" to="/">
						<img src={parkWhereLogo} alt="ParkWhere logo" width="34" height="34" className="rounded" />
						<span>ParkWhere</span>
					</NavLink>
					<button
						className="navbar-toggler border-0 shadow-none px-0"
						type="button"
						data-bs-toggle="offcanvas"
						data-bs-target="#mobileNavbar"
						aria-controls="mobileNavbar"
						aria-label="Open navigation"
					>
						<span className="navbar-toggler-icon"></span>
					</button>
				</div>
			</nav>

			<div className="offcanvas offcanvas-end d-lg-none" tabIndex="-1" id="mobileNavbar" aria-labelledby="mobileNavbarLabel" ref={mobileMenuRef}>
				<div className="offcanvas-header border-bottom">
					<div className="d-flex align-items-center gap-2">
						<img src={parkWhereLogo} alt="ParkWhere logo" width="34" height="34" className="rounded" />
						<h5 className="offcanvas-title mb-0" id="mobileNavbarLabel">ParkWhere</h5>
					</div>
					<button type="button" className="btn-close" data-bs-dismiss="offcanvas" aria-label="Close"></button>
				</div>
				<div className="offcanvas-body d-flex flex-column">
					<div className="nav flex-column gap-2 pb-3 border-bottom">
						<NavLink className="nav-link px-0" to="/" onClick={closeMobileMenu}>Home</NavLink>
						{!isAuthenticated && (
							<>
								<button type="button" className="btn btn-link nav-link px-0 text-start" onClick={handleMobileLoginClick}>Login</button>
							</>
						)}
						{isAuthenticated && isBusiness && (
							<NavLink className="nav-link px-0" to="/business/dashboard" onClick={closeMobileMenu}>Business Ads</NavLink>
						)}
					</div>

					<div className="accordion accordion-flush" id="mobileNavbarSections">
						<MobileNavbarSection
							heading="Carparks"
							sectionId="mobile-carparks"
							items={CARPARK_MENU_ITEMS}
							onNavigate={closeMobileMenu}
						/>
						<MobileNavbarSection
							heading="Explore"
							sectionId="mobile-explore"
							items={API_MENU_ITEMS}
							onNavigate={closeMobileMenu}
						/>
						{isAuthenticated && isAdmin && (
							<MobileNavbarSection
								heading="Admin"
								sectionId="mobile-admin"
								items={ADMIN_MENU_ITEMS}
								onNavigate={closeMobileMenu}
							/>
						)}
						{!isAuthenticated && (
							<MobileNavbarSection
								heading="Account"
								sectionId="mobile-account-public"
								items={PUBLIC_ACCOUNT_MENU_ITEMS}
								onNavigate={closeMobileMenu}
							/>
						)}
						{isAuthenticated && (
							<MobileNavbarSection
								heading="Account"
								sectionId="mobile-account-authenticated"
								items={AUTHENTICATED_ACCOUNT_MENU_ITEMS}
								actionItems={mobileAccountActionItems}
								onNavigate={closeMobileMenu}
							/>
						)}
					</div>
				</div>
			</div>

			<nav className="navbar navbar-expand-lg py-4 d-none d-lg-flex">
				<NavLink className="navbar-brand fw-bold d-inline-flex align-items-center gap-2" to="/">
					<img src={parkWhereLogo} alt="ParkWhere logo" width="34" height="34" className="rounded" />
					<span>ParkWhere</span>
				</NavLink>
				<button
					className={`navbar-toggler${isNavExpanded ? '' : ' collapsed'}`}
					type="button"
					onClick={handleNavbarToggle}
					aria-controls="navbarNav"
					aria-expanded={isNavExpanded}
					aria-label="Toggle navigation"
				>
					<span className="navbar-toggler-icon"></span>
				</button>
				<div className="collapse navbar-collapse" id="navbarNav" ref={navbarCollapseRef}>
					<ul className="navbar-nav ms-auto">
						<li className="nav-item"><NavLink className={getNavClassName} to="/" onClick={closeNavbarMenus}>Home</NavLink></li>
						<NavbarDropdown
							label="Carparks"
							menuKey="carparks"
							items={CARPARK_MENU_ITEMS}
							openMenuKey={openMenuKey}
							setOpenMenuKey={setOpenMenuKey}
							menuRef={carparkMenuRef}
							onItemClick={closeNavbarMenus}
						/>
						<li className="nav-item"><NavLink className={getNavClassName} to="/ads/advertise" onClick={closeNavbarMenus}>Advertise With Us</NavLink></li>
						{isAuthenticated && isBusiness && (
							<li className="nav-item"><NavLink className={getNavClassName} to="/business/dashboard" onClick={closeNavbarMenus}>Business Ads</NavLink></li>
						)}
						{isAuthenticated && isAdmin && (
							<NavbarDropdown
								label="Admin"
								menuKey="admin"
								items={ADMIN_MENU_ITEMS}
								openMenuKey={openMenuKey}
								setOpenMenuKey={setOpenMenuKey}
								menuRef={adminMenuRef}
								onItemClick={closeNavbarMenus}
							/>
						)}
						<NavbarDropdown
							label="Explore"
							menuKey="explore"
							items={API_MENU_ITEMS}
							openMenuKey={openMenuKey}
							setOpenMenuKey={setOpenMenuKey}
							menuRef={apiMenuRef}
							onItemClick={closeNavbarMenus}
						/>
						{!isAuthenticated && (
							<li className="nav-item">
								<button type="button" className="btn btn-link nav-link px-2" onClick={() => {
									closeNavbarMenus();
									openLoginModal();
								}} ref={loginButtonRef}>Login</button>
							</li>
						)}
						{isAuthenticated && (
							<NavbarDropdown
								label="Account"
								menuKey="account"
								items={AUTHENTICATED_ACCOUNT_MENU_ITEMS}
								actionItems={accountActionItems}
								openMenuKey={openMenuKey}
								setOpenMenuKey={setOpenMenuKey}
								menuRef={accountMenuRef}
								onItemClick={closeNavbarMenus}
							/>
						)}
					</ul>
				</div>
			</nav>

			<form onSubmit={handleSubmit}>
				<div className="modal fade" id="LoginModal" tabIndex="-1" aria-labelledby="LoginModalLabel" aria-hidden="true" ref={loginModalRef}>
					<div className="modal-dialog modal-dialog-centered">
						<div className="modal-content">
							<div className="modal-header">
								<h1 className="modal-title fs-5" id="LoginModalLabel">Login</h1>
								<button type="button" className="btn-close" data-bs-dismiss="modal" aria-label="Close"></button>
							</div>
							<div className="modal-body">
								{loginErrorMessage && (
									<div className="alert alert-danger" role="alert">{loginErrorMessage}</div>
								)}
								<div className="mb-3">
									<label className="form-label" htmlFor="modal-email">Email</label>
									<input
										id="modal-email"
										type="email"
										name="email"
										className="form-control"
										value={formData.email}
										onChange={handleChange}
										required
									/>
								</div>
								<div className="mb-3">
									<label className="form-label" htmlFor="modal-password">Password</label>
									<input
										id="modal-password"
										type="password"
										name="password"
										className="form-control"
										value={formData.password}
										onChange={handleChange}
										required
									/>
								</div>
								<NavLink to="/forgetpassword" className="link-primary" onClick={handleForgotPasswordClick}>Forgot your password?</NavLink>
								<br />
								<NavLink to="/createuser" className="link-primary" onClick={handleCreateUserClick}>Do not have an account? Create one now.</NavLink>
							</div>
							<div className="modal-footer">
								<button type="button" className="btn btn-secondary" data-bs-dismiss="modal">Close</button>
								<button type="submit" className="btn btn-primary" disabled={isSubmitting}>
									{isSubmitting ? 'Signing in...' : 'Login'}
								</button>
							</div>
						</div>
					</div>
				</div>
			</form>
		</>
	);
}

export default Navbar;
