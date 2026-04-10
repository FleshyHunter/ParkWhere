import { useEffect } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import userService from '../services/userService';

function ChangeEmailRouteHandler({ onAddMessage }) {
  const navigate = useNavigate();
  const { id, token } = useParams();

  useEffect(() => {
    const requestKey = `change-email-request:${id || 'missing'}:${token || 'missing'}`;
    const successKey = `change-email-success:${id || 'missing'}:${token || 'missing'}`;

    if (sessionStorage.getItem(successKey) === '1') {
      navigate('/', { replace: true });
      return;
    }

    if (sessionStorage.getItem(requestKey) === 'in-progress') {
      return;
    }

    const handleChangeEmail = async () => {
      sessionStorage.setItem(requestKey, 'in-progress');

      try {
        await userService.changeEmail({ userId: id, token });
        sessionStorage.setItem(successKey, '1');

        onAddMessage?.({
          type: 'success',
          title: 'Email updated',
          content: 'Your email has been updated successfully.',
        });
        navigate('/', { replace: true });
      } catch (err) {
        const message = err instanceof Error
          ? err.message
          : 'Change email link is invalid or has expired.';

        onAddMessage?.({
          type: 'danger',
          title: 'Unable to update email',
          content: message,
        });
        navigate('/', { replace: true });
      } finally {
        sessionStorage.removeItem(requestKey);
      }
    };

    handleChangeEmail();
  }, [id, navigate, onAddMessage, token]);

  return null;
}

export default ChangeEmailRouteHandler;
