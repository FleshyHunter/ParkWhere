import { useEffect, useRef, useState } from 'react';
import * as bootstrap from 'bootstrap';
import { NavLink, useNavigate } from 'react-router-dom';
import userService from '../../services/userService';
import authTokenStore from '../../services/authTokenStore';
import parkWhereLogo from '../../assets/ParkWhere.png';

function readAuthenticatedState() {
  return authTokenStore.hasAuthSession();
}

function Navbar({ onAddMessage }) {
  const navigate = useNavigate();
  const loginButtonRef = useRef(null);
  const loginModalRef = useRef(null);
  const adminMenuRef = useRef(null);
  const [formData, setFormData] = useState({ email: '', password: '' });
  const [isAuthenticated, setIsAuthenticated] = useState(readAuthenticatedState);
  const [isAdmin, setIsAdmin] = useState(false);
  const [isAdminMenuOpen, setIsAdminMenuOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const [loginErrorMessage, setLoginErrorMessage] = useState('');

  useEffect(() => {
    let isMounted = true;

    const syncAuthState = async () => {
      try {
        const { isAuthenticated: authenticated, user } = await userService.getAuthSessionStatus();

        if (isMounted) {
          setIsAuthenticated(authenticated);
          setIsAdmin((user?.role || '').toLowerCase() === 'admin');
        }
      } catch {
        if (isMounted) {
          setIsAuthenticated(false);
          setIsAdmin(false);
        }
      }
    };

    syncAuthState();

    return () => {
      isMounted = false;
    };
  }, []);

  useEffect(() => {
    const element = loginModalRef.current;
    if (!element) {
      return undefined;
    }

    const handleHidden = () => {
      setLoginErrorMessage('');
      setFormData({ email: '', password: '' });

      if (loginButtonRef.current) {
        const previousScrollX = window.scrollX;
        const previousScrollY = window.scrollY;

        try {
          loginButtonRef.current.focus({ preventScroll: true });
        } catch {
          loginButtonRef.current.focus();
          if (window.scrollX !== previousScrollX || window.scrollY !== previousScrollY) {
            window.scrollTo(previousScrollX, previousScrollY);
          }
        }
      }
    };

    element.addEventListener('hidden.bs.modal', handleHidden);
    return () => {
      element.removeEventListener('hidden.bs.modal', handleHidden);
    };
  }, [navigate]);

  useEffect(() => {
    const handleClickOutside = (event) => {
      if (!adminMenuRef.current) {
        return;
      }

      if (!adminMenuRef.current.contains(event.target)) {
        setIsAdminMenuOpen(false);
      }
    };

    document.addEventListener('click', handleClickOutside);
    return () => {
      document.removeEventListener('click', handleClickOutside);
    };
  }, []);

  const getNavClassName = ({ isActive }) => `nav-link px-2${isActive ? ' link-dark' : ''}`;

  const openLoginModal = () => {
    const element = loginModalRef.current;
    if (!element) {
      return;
    }

    setLoginErrorMessage('');

    const modal = bootstrap.Modal.getOrCreateInstance(element);
    modal.show();
  };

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

  const handleSubmit = async (event) => {
    event.preventDefault();
    setIsSubmitting(true);
    setLoginErrorMessage('');

    try {
      const loginResult = await userService.login(formData);

      const hydratedSession = await userService.hydrateAuthSession();

      setIsAuthenticated(true);
      setIsAdmin((hydratedSession?.user?.role || '').toLowerCase() === 'admin');
      onAddMessage?.({
        type: 'success',
        title: 'Login successful',
        content: loginResult?.message || 'You are now logged in.',
      });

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
      setIsAuthenticated(false);
      setIsAdmin(false);
      setIsAdminMenuOpen(false);
      onAddMessage?.({
        type: 'success',
        title: 'Logout successful',
        content: 'You have been logged out.',
      });
      navigate('/');
    } catch (err) {
      onAddMessage?.({
        type: 'danger',
        title: 'Logout failed',
        content: err instanceof Error ? err.message : 'Unable to logout right now.',
      });
    } finally {
      setIsLoggingOut(false);
    }
  };

  return (
    <>
      <nav className="navbar navbar-expand-lg py-4">
        <NavLink className="navbar-brand fw-bold d-inline-flex align-items-center gap-2" to="/">
          <img src={parkWhereLogo} alt="ParkWhere logo" width="34" height="34" className="rounded" />
          <span>ParkWhere</span>
        </NavLink>
        <button className="navbar-toggler" type="button" data-bs-toggle="collapse" data-bs-target="#navbarNav">
          <span className="navbar-toggler-icon"></span>
        </button>
        <div className="collapse navbar-collapse" id="navbarNav">
          <ul className="navbar-nav ms-auto">
            <li className="nav-item"><NavLink className={getNavClassName} to="/">Home</NavLink></li>
            <li className="nav-item"><NavLink className={getNavClassName} to="/carparks">Carparks</NavLink></li>
            <li className="nav-item"><NavLink className={getNavClassName} to="/find-carpark">Find Carpark</NavLink></li>
            {!isAuthenticated && (
              <li className="nav-item"><NavLink className={getNavClassName} to="/createuser">Create User</NavLink></li>
            )}
            {isAuthenticated && (
              <li className="nav-item"><NavLink className={getNavClassName} to="/updateprofile">Update Profile</NavLink></li>
            )}
            {isAuthenticated && isAdmin && (
              <li className="nav-item dropdown" ref={adminMenuRef} style={{zIndex: 1030}}>
                <button
                  type="button"
                  className={`btn btn-link nav-link px-2 dropdown-toggle${isAdminMenuOpen ? ' show' : ''}`}
                  aria-expanded={isAdminMenuOpen}
                  onClick={(event) => {
                    event.preventDefault();
                    event.stopPropagation();
                    setIsAdminMenuOpen((prev) => !prev);
                  }}
                >
                  Admin
                </button>
                <ul className={`dropdown-menu dropdown-menu-end${isAdminMenuOpen ? ' show' : ''}`}>
                  <li>
                    <NavLink
                      className="dropdown-item"
                      to="/admin/users"
                      onClick={() => setIsAdminMenuOpen(false)}
                    >
                      User Management
                    </NavLink>
                  </li>
                  <li>
                    <NavLink
                      className="dropdown-item"
                      to="/admin/reviews"
                      onClick={() => setIsAdminMenuOpen(false)}
                    >
                      Review Moderation
                    </NavLink>
                  </li>
                </ul>
              </li>
            )}
            <li className="nav-item"><NavLink className={getNavClassName} to="/api/carparks">Carpark API Explorer</NavLink></li>
            <li className="nav-item"><NavLink className={getNavClassName} to="/api/auth">Auth API Explorer</NavLink></li>
            {!isAuthenticated && (
              <li className="nav-item">
                <button type="button" className="btn btn-link nav-link px-2" onClick={openLoginModal} ref={loginButtonRef}>Login</button>
              </li>
            )}
            {isAuthenticated && (
              <li className="nav-item">
                <button type="button" className="btn btn-link nav-link px-2" onClick={handleLogout} disabled={isLoggingOut}>
                  {isLoggingOut ? 'Logging out...' : 'Logout'}
                </button>
              </li>
            )}
          </ul>
        </div>
      </nav>

      <form onSubmit={handleSubmit}>
        <div className="modal fade" id="LoginModal" tabIndex="-1" aria-labelledby="LoginModalLabel" aria-hidden="true" ref={loginModalRef}>
          <div className="modal-dialog modal-dialog-centered">
            <div className="modal-content">
              <div className="modal-header">
                <h1 className="modal-title fs-5" id="LoginModalLabel">Login To Add A Review</h1>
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
