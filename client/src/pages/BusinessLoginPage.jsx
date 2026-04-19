import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import BrowserTitle from '../components/BrowserTitle';
import businessAuthService from '../services/businessAuthService';

function BusinessLoginPage() {
  const navigate = useNavigate();
  const [formData, setFormData] = useState({ email: '', password: '' });
  const [errorMessage, setErrorMessage] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async (event) => {
    event.preventDefault();
    setErrorMessage('');
    setIsSubmitting(true);

    try {
      await businessAuthService.login(formData);
      navigate('/business/dashboard');
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'Unable to login as business right now.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <section className="py-5">
      <BrowserTitle title="Business Login" />
      <div className="row justify-content-center">
        <div className="col-12 col-md-8 col-lg-5">
          <div className="card shadow-sm border-0">
            <div className="card-body p-4">
              <h1 className="h4 mb-1">Business Login</h1>
              <p className="text-muted mb-4">Sign in to create and manage your advertisements.</p>

              {errorMessage && (
                <div className="alert alert-danger" role="alert">{errorMessage}</div>
              )}

              <form onSubmit={handleSubmit} className="d-grid gap-3">
                <div>
                  <label className="form-label" htmlFor="business-login-email">Email</label>
                  <input
                    id="business-login-email"
                    type="email"
                    className="form-control"
                    value={formData.email}
                    onChange={(event) => setFormData((prev) => ({ ...prev, email: event.target.value }))}
                    required
                  />
                </div>
                <div>
                  <label className="form-label" htmlFor="business-login-password">Password</label>
                  <input
                    id="business-login-password"
                    type="password"
                    className="form-control"
                    value={formData.password}
                    onChange={(event) => setFormData((prev) => ({ ...prev, password: event.target.value }))}
                    required
                  />
                </div>
                <button type="submit" className="btn btn-primary" disabled={isSubmitting}>
                  {isSubmitting ? 'Signing in...' : 'Login as Business'}
                </button>
              </form>

              <div className="mt-3 small text-muted">
                Need a business account? Contact an admin to create one, then use this page to sign in.
              </div>
              <div className="mt-2">
                <Link to="/" className="link-secondary">Back to Home</Link>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

export default BusinessLoginPage;