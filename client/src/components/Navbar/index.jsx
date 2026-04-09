import { useEffect, useRef, useState } from 'react';
import * as bootstrap from 'bootstrap';
import { NavLink, useNavigate } from 'react-router-dom';
import { hydrateAuthSession, loginUser, logoutUser } from '../../api/userApi';
import { hasAuthSession } from '../../api/authTokenStore';

function readAuthenticatedState() {
  return hasAuthSession();
}

function Navbar({ onAddMessage }) {
  const navigate = useNavigate();
  const loginButtonRef = useRef(null);
  const loginModalRef = useRef(null);
  const redirectAfterLoginRef = useRef(false);
  const [formData, setFormData] = useState({ email: '', password: '' });
  const [isAuthenticated, setIsAuthenticated] = useState(readAuthenticatedState);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isLoggingOut, setIsLoggingOut] = useState(false);

  useEffect(() => {
    let isMounted = true;

    const syncAuthState = async () => {
      await hydrateAuthSession();
      if (isMounted) {
        setIsAuthenticated(readAuthenticatedState());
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
      setFormData({ email: '', password: '' });

      if (loginButtonRef.current && !redirectAfterLoginRef.current) {
        loginButtonRef.current.focus();
      }

      if (redirectAfterLoginRef.current) {
        redirectAfterLoginRef.current = false;
        navigate('/');
      }
    };

    element.addEventListener('hidden.bs.modal', handleHidden);
    return () => {
      element.removeEventListener('hidden.bs.modal', handleHidden);
    };
  }, [navigate]);

  const getNavClassName = ({ isActive }) => `nav-link px-2${isActive ? ' link-dark' : ''}`;

  const openLoginModal = () => {
    const element = loginModalRef.current;
    if (!element) {
      return;
    }

    const modal = bootstrap.Modal.getOrCreateInstance(element);
    modal.show();
  };

  const handleChange = (event) => {
    const { name, value } = event.target;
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

    try {
      const loginResult = await loginUser(formData);

      setIsAuthenticated(true);
      onAddMessage?.({
        type: 'success',
        title: 'Login successful',
        content: loginResult?.message || 'You are now logged in.',
      });

      const modal = bootstrap.Modal.getOrCreateInstance(loginModalRef.current);
      redirectAfterLoginRef.current = true;
      modal.hide();
    } catch (err) {
      onAddMessage?.({
        type: 'danger',
        title: 'Login failed',
        content: err instanceof Error ? err.message : 'Unable to login right now.',
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleLogout = async () => {
    setIsLoggingOut(true);

    try {
      await logoutUser();
      setIsAuthenticated(false);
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
      <nav className="navbar navbar-expand-lg sticky-top py-4">
        <NavLink className="navbar-brand fw-bold" to="/">Carpark-Kaki</NavLink>
        <button className="navbar-toggler" type="button" data-bs-toggle="collapse" data-bs-target="#navbarNav">
          <span className="navbar-toggler-icon"></span>
        </button>
        <div className="collapse navbar-collapse" id="navbarNav">
          <ul className="navbar-nav ms-auto">
            <li className="nav-item"><NavLink className={getNavClassName} to="/">Home</NavLink></li>
            {!isAuthenticated && (
              <li className="nav-item"><NavLink className={getNavClassName} to="/createuser">Create User</NavLink></li>
            )}
            {isAuthenticated && (
              <li className="nav-item"><NavLink className={getNavClassName} to="/updateprofile">Update Profile</NavLink></li>
            )}
            <li className="nav-item"><NavLink className={getNavClassName} to="/carpark">Carpark APIs</NavLink></li>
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
                <h1 className="modal-title fs-5" id="LoginModalLabel">Login</h1>
                <button type="button" className="btn-close" data-bs-dismiss="modal" aria-label="Close"></button>
              </div>
              <div className="modal-body">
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
