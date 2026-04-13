import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import userService from '../services/userService';

function VerifyEmailRouteHandler({ onAddMessage }) {
  const { id, token } = useParams();
  const navigate = useNavigate();
  const [status, setStatus] = useState('pending');
  const [message, setMessage] = useState('');

  useEffect(() => {
    async function verify() {
      try {
        const result = await userService.verifyEmail({ userId: id, token });
        setStatus('success');
        setMessage(result?.messages?.[0] || 'Email verified successfully.');
        onAddMessage?.({ type: 'success', title: 'Success', content: result?.messages?.[0] });
        setTimeout(() => navigate('/auth'), 2500);
      } catch (err) {
        setStatus('error');
        setMessage(
          err?.response?.data?.errors?.[0] ||
          err?.response?.data?.messages?.[0] ||
          'Verification link is invalid or has expired.'
        );
        onAddMessage?.({ type: 'danger', title: 'Verification Failed', content: message });
        setTimeout(() => navigate('/auth'), 3500);
      }
    }
    verify();
    // eslint-disable-next-line
  }, [id, token]);

  return (
    <div className="container py-5 text-center">
      {status === 'pending' && (
        <>
          <div className="spinner-border text-primary" role="status">
            <span className="visually-hidden">Verifying...</span>
          </div>
          <div className="mt-3">Verifying your email...</div>
        </>
      )}
      {status !== 'pending' && (
        <div className={`alert ${status === 'success' ? 'alert-success' : 'alert-danger'}`}>{message}</div>
      )}
    </div>
  );
}

export default VerifyEmailRouteHandler;
