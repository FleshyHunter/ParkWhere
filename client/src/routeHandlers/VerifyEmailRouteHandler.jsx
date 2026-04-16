import { useEffect } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import userService from '../services/userService';

function VerifyEmailRouteHandler({ onAddMessage }) {
  const { id, token } = useParams();
  const navigate = useNavigate();

  useEffect(() => {
    const requestKey = `verify-email-request:${id || 'missing'}:${token || 'missing'}`;
    const successKey = `verify-email-success:${id || 'missing'}:${token || 'missing'}`;

    if (sessionStorage.getItem(successKey) === '1') {
      navigate('/', { replace: true });
      return;
    }

    if (sessionStorage.getItem(requestKey) === 'in-progress') {
      return;
    }

    async function verify() {
      sessionStorage.setItem(requestKey, 'in-progress');

      try {
        const result = await userService.verifyEmail({ userId: id, token });
        const successMessage = result?.messages?.[0] || 'Email verified successfully.';

        sessionStorage.setItem(successKey, '1');
        onAddMessage?.({ type: 'success', title: 'Success', content: successMessage });
        navigate('/', { replace: true });
      } catch (err) {
        const errorMessage =
          err?.response?.data?.errors?.[0] ||
          err?.response?.data?.messages?.[0] ||
          'Verification link is invalid or has expired.';

        onAddMessage?.({ type: 'danger', title: 'Verification Failed', content: errorMessage });
        navigate('/', { replace: true });
      } finally {
        sessionStorage.removeItem(requestKey);
      }
    }

    verify();
  }, [id, navigate, onAddMessage, token]);

  return null;
}

export default VerifyEmailRouteHandler;
