import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { resetPassword, validateResetPasswordLink } from '../api/userApi';

function ResetPasswordPage({ onAddMessage }) {
  const navigate = useNavigate();
  const { id, token } = useParams();

  const [formData, setFormData] = useState({ password: '', confirmPassword: '' });
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isCheckingLink, setIsCheckingLink] = useState(true);
  const [isLinkValid, setIsLinkValid] = useState(false);

  useEffect(() => {
    let isCancelled = false;

    const checkResetLink = async () => {
      setIsCheckingLink(true);
      setIsLinkValid(false);

      try {
        await validateResetPasswordLink({ userId: id, token });
        if (!isCancelled) {
          setIsLinkValid(true);
        }
      } catch (err) {
        if (!isCancelled) {
          onAddMessage?.({
            type: 'danger',
            title: 'Invalid reset link',
            content: err instanceof Error ? err.message : 'Reset link is invalid or has expired.',
          });
          navigate('/', { replace: true });
        }
      } finally {
        if (!isCancelled) {
          setIsCheckingLink(false);
        }
      }
    };

    checkResetLink();
    return () => {
      isCancelled = true;
    };
  }, [id, token, navigate, onAddMessage]);

  const handleChange = (event) => {
    const { name, value } = event.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
  };

  const handleSubmit = async (event) => {
    event.preventDefault();

    if (!isLinkValid) {
      onAddMessage?.({
        type: 'danger',
        title: 'Reset password failed',
        content: 'Reset link is invalid or has expired. Please request a new link.',
      });
      return;
    }

    setIsSubmitting(true);
    try {
      await resetPassword({
        userId: id,
        token,
        newPassword: formData.password,
        confirmPassword: formData.confirmPassword,
      });
      onAddMessage?.({
        type: 'success',
        title: 'Password reset successful',
        content: 'Password updated successfully. You can now login with your new password.',
      });
      setFormData({ password: '', confirmPassword: '' });
    } catch (err) {
      onAddMessage?.({
        type: 'danger',
        title: 'Reset password failed',
        content: err instanceof Error ? err.message : 'Unable to reset password right now.',
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <main className="py-4">
      <h1 className="h3 fw-bold mb-2">Reset Password</h1>
      <p className="text-secondary mb-4">Enter and confirm your new password.</p>
      {isCheckingLink && <p className="text-muted mb-3">Validating reset link...</p>}

      <form onSubmit={handleSubmit}>
        <div className="form-group mb-3">
          <label className="form-label" htmlFor="password">Password</label>
          <input id="password" type="password" name="password" className="form-control" value={formData.password} onChange={handleChange} required minLength={8} />
        </div>
        <div className="form-group mb-3">
          <label className="form-label" htmlFor="confirmPassword">Confirm Password</label>
          <input id="confirmPassword" type="password" name="confirmPassword" className="form-control" value={formData.confirmPassword} onChange={handleChange} required minLength={8} />
        </div>
        <div className="d-flex justify-content-end">
          <button type="submit" className="btn btn-primary" disabled={isSubmitting || isCheckingLink || !isLinkValid}>
            {isSubmitting ? 'Resetting...' : 'Reset Password'}
          </button>
        </div>
      </form>

      <div className="text-center mt-4 small">
        <Link to="/">Back to Home</Link>
      </div>
    </main>
  );
}

export default ResetPasswordPage;
