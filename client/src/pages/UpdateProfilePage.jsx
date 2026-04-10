import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import userService from '../services/userService';
import authTokenStore from '../services/authTokenStore';

const initialFormData = {
  name: '',
  email: '',
  password: '',
  confirmPassword: '',
};

function UpdateProfilePage({ onAddMessage }) {
  const navigate = useNavigate();
  const [formData, setFormData] = useState(initialFormData);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    let isActive = true;

    const loadUserProfile = async () => {
      try {
        let profileResult = null;

        if (!authTokenStore.hasAuthSession()) {
          profileResult = await userService.hydrateAuthSession();
        }

        if (!isActive) {
          return;
        }

        if (!authTokenStore.hasAuthSession()) {
          onAddMessage?.({
            type: 'warning',
            title: 'Not logged in',
            content: 'Please login to access your profile.',
          });
          navigate('/', { replace: true });
          return;
        }

        const result = profileResult || await userService.getProfile();
        if (!isActive) {
          return;
        }

        setFormData((prev) => ({
          ...prev,
          name: result?.user?.name || '',
          email: result?.user?.email || '',
        }));
      } catch (err) {
        if (!isActive) {
          return;
        }

        onAddMessage?.({
          type: 'danger',
          title: 'Unable to load profile',
          content: err instanceof Error ? err.message : 'Unable to retrieve your profile details right now.',
        });
      }
    };

    loadUserProfile();

    return () => {
      isActive = false;
    };
  }, [navigate, onAddMessage]);

  const handleChange = (event) => {
    const { name, value } = event.target;
    setFormData((prev) => ({
      ...prev,
      [name]: value,
    }));
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setIsSubmitting(true);

    try {
      const result = await userService.updateProfile(formData);
      const successContent = Array.isArray(result?.messages) && result.messages.length > 0
        ? result.messages.join(' ')
        : result?.message || 'Profile updated successfully.';

      onAddMessage?.({
        type: 'success',
        title: 'Profile updated',
        content: successContent,
      });

      setFormData((prev) => ({
        ...prev,
        password: '',
        confirmPassword: '',
      }));
    } catch (err) {
      onAddMessage?.({
        type: 'danger',
        title: 'Update profile failed',
        content: err instanceof Error ? err.message : 'Unable to update profile right now.',
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <main className="py-4">
      <section className="mx-auto">
        <h1 className="h2 mb-3">Update Profile</h1>
        <form onSubmit={handleSubmit}>
          <div className="mb-3">
            <label className="form-label" htmlFor="update-profile-name">Name</label>
            <input id="update-profile-name" type="text" name="name" className="form-control" value={formData.name} onChange={handleChange} required />
          </div>
          <div className="mb-3">
            <label className="form-label" htmlFor="update-profile-email">Email</label>
            <input id="update-profile-email" type="email" name="email" className="form-control" value={formData.email} onChange={handleChange} required />
          </div>
          <div className="mb-3">
            <label className="form-label" htmlFor="update-profile-password">New Password (Optional)</label>
            <input id="update-profile-password" type="password" name="password" className="form-control" value={formData.password} onChange={handleChange} />
          </div>
          <div className="mb-3">
            <label className="form-label" htmlFor="update-profile-confirm-password">Confirm New Password (Optional)</label>
            <input id="update-profile-confirm-password" type="password" name="confirmPassword" className="form-control" value={formData.confirmPassword} onChange={handleChange} />
          </div>
          <div className="d-flex justify-content-end">
            <button type="submit" className="btn btn-primary" disabled={isSubmitting}>{isSubmitting ? 'Updating...' : 'Update Profile'}</button>
          </div>
        </form>
      </section>
    </main>
  );
}

export default UpdateProfilePage;
