import { useState } from 'react';
import { Link } from 'react-router-dom';
import { requestPasswordReset } from '../api/userApi';

function ForgotPasswordPage({ onAddMessage }) {
  const [email, setEmail] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async (event) => {
    event.preventDefault();
    setIsSubmitting(true);

    try {
      const result = await requestPasswordReset({ email });
      const content = result?.resetToken
        ? `Use this reset URL: /resetpassword/<user-id>/${result.resetToken}`
        : 'Password reset instructions were sent if this email exists in our system.';

      onAddMessage?.({
        type: 'success',
        title: 'Password reset requested',
        content,
      });
    } catch (err) {
      onAddMessage?.({
        type: 'danger',
        title: 'Password reset request failed',
        content: err instanceof Error ? err.message : 'Unable to process your request right now.',
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <main className="py-4">
      <h1 className="h3 fw-bold mb-2">Forgot Password</h1>
      <p className="text-secondary mb-4">Enter your email and we will generate reset instructions.</p>

      <form onSubmit={handleSubmit}>
        <div className="form-group mb-3">
          <label className="form-label" htmlFor="email">Email</label>
          <input id="email" type="email" name="email" className="form-control" value={email} onChange={(event) => setEmail(event.target.value)} required />
        </div>
        <div className="d-flex justify-content-end">
          <button type="submit" className="btn btn-primary" disabled={isSubmitting}>{isSubmitting ? 'Requesting...' : 'Reset Password'}</button>
        </div>
      </form>

      <div className="text-center small mt-3">
        <Link to="/">Back to Home</Link>
      </div>
    </main>
  );
}

export default ForgotPasswordPage;
