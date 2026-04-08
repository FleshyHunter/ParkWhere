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
  const [formValidated, setFormValidated] = useState(false);
  const [passwordMsg, setPasswordMsg] = useState('');
  const [passwordMatchMsg, setPasswordMatchMsg] = useState('');
  const [passwordInvalid, setPasswordInvalid] = useState(false);
  const [passwordMatchInvalid, setPasswordMatchInvalid] = useState(false);

  useEffect(() => {
    let isCancelled = false;
    const invalidLinkNoticeKey = `reset-invalid-link-notified:${id || 'missing'}:${token || 'missing'}`;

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
          setIsLinkValid(false);
          const hasShownInvalidLinkMessage = sessionStorage.getItem(invalidLinkNoticeKey) === '1';
          if (!hasShownInvalidLinkMessage) {
            onAddMessage?.({
              type: 'danger',
              title: 'Invalid reset link',
              content: err instanceof Error ? err.message : 'Reset link is invalid or has expired.',
            });
            sessionStorage.setItem(invalidLinkNoticeKey, '1');
          }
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

  const validatePasswordFields = (password, confirmPassword) => {
    let hasError = false;

    if (!password) {
      setPasswordMsg('Password is required.');
      setPasswordInvalid(true);
      hasError = true;
    } else if (password.length < 8) {
      setPasswordMsg('Password must be at least 8 characters.');
      setPasswordInvalid(true);
      hasError = true;
    } else {
      setPasswordMsg('');
      setPasswordInvalid(false);
    }

    if (!confirmPassword) {
      setPasswordMatchMsg('Please confirm your password.');
      setPasswordMatchInvalid(true);
      hasError = true;
    } else if (password !== confirmPassword) {
      setPasswordMatchMsg('Passwords do not match.');
      setPasswordMatchInvalid(true);
      hasError = true;
    } else {
      setPasswordMatchMsg('');
      setPasswordMatchInvalid(false);
    }

    return !hasError;
  };

  const handleChange = (event) => {
    const { name, value } = event.target;
    const updated = { ...formData, [name]: value };
    setFormData(updated);

    if (name === 'password' || name === 'confirmPassword') {
      validatePasswordFields(updated.password, updated.confirmPassword);
    }
  };

  const isSubmitDisabled =
    isSubmitting ||
    isCheckingLink ||
    !isLinkValid ||
    !formData.password ||
    !formData.confirmPassword ||
    passwordInvalid ||
    passwordMatchInvalid;

  const handleSubmit = async (event) => {
    event.preventDefault();
    setFormValidated(true);

    if (!isLinkValid) {
      onAddMessage?.({
        type: 'danger',
        title: 'Reset password failed',
        content: 'Reset link is invalid or has expired. Please request a new link.',
      });
      return;
    }

    const isValid = validatePasswordFields(formData.password, formData.confirmPassword);
    if (!isValid) {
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
      navigate('/', { replace: true });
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
      <h1 className="h2 mb-3">Reset Password</h1>
      <p className="text-muted mb-4">Enter and confirm your new password.</p>
      {isCheckingLink && <p className="text-muted mb-3">Validating reset link...</p>}

      <form onSubmit={handleSubmit} noValidate className={formValidated ? 'was-validated' : ''}>
        <div className="form-group mb-3">
          <label className="form-label" htmlFor="password">Password</label>
          <input id="password" type="password" name="password" className={`form-control${passwordInvalid ? ' is-invalid' : ''}`} value={formData.password} onChange={handleChange} required minLength={8} />
          <div id="passwordMsg" className="invalid-feedback">{passwordMsg}</div>
        </div>
        <div className="form-group mb-3">
          <label className="form-label" htmlFor="confirmPassword">Confirm Password</label>
          <input id="confirmPassword" type="password" name="confirmPassword" className={`form-control${passwordMatchInvalid ? ' is-invalid' : ''}`} value={formData.confirmPassword} onChange={handleChange} required minLength={8} />
          <div id="passwordMatchMsg" className="invalid-feedback">{passwordMatchMsg}</div>
        </div>
        <div className="d-flex justify-content-end">
          <button type="submit" className="btn btn-primary" disabled={isSubmitDisabled}>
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
