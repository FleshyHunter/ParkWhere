import { useState } from 'react';
import userService from '../services/userService';

const initialFormData = {
  name: '',
  email: '',
  password: '',
  confirmPassword: '',
};

function CreateUserPage({ onAddMessage }) {
  const [formData, setFormData] = useState(initialFormData);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleChange = (event) => {
    const { name, value } = event.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setIsSubmitting(true);

    try {
      const result = await userService.register(formData);
      onAddMessage?.({
        type: 'success',
        title: 'Account created',
        content: result?.user?.email
          ? `User ${result.user.email} has been created successfully. Please click on the link sent to your email to verify your account.`
          : 'User has been created successfully. Please check your email to verify your account.',
      });
      setFormData(initialFormData);
    } catch (err) {
      onAddMessage?.({
        type: 'danger',
        title: 'Create user failed',
        content: err instanceof Error ? err.message : 'Unable to create user right now.',
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <main className="py-4">
      <section className="mx-auto">
        <h1 className="h2 mb-3">Create User</h1>
        <form onSubmit={handleSubmit}>
          <div className="mb-3">
            <label className="form-label" htmlFor="create-user-name">Name</label>
            <input id="create-user-name" type="text" name="name" className="form-control" value={formData.name} onChange={handleChange} required />
          </div>
          <div className="mb-3">
            <label className="form-label" htmlFor="create-user-email">Email</label>
            <input id="create-user-email" type="email" name="email" className="form-control" value={formData.email} onChange={handleChange} required />
          </div>
          <div className="mb-3">
            <label className="form-label" htmlFor="create-user-password">Password</label>
            <input id="create-user-password" type="password" name="password" className="form-control" value={formData.password} onChange={handleChange} required />
          </div>
          <div className="mb-0">
            <label className="form-label" htmlFor="create-user-confirm-password">Confirm Password</label>
            <input id="create-user-confirm-password" type="password" name="confirmPassword" className="form-control" value={formData.confirmPassword} onChange={handleChange} required />
          </div>
          <div className="d-flex justify-content-end mt-3">
            <button type="submit" className="btn btn-primary" disabled={isSubmitting}>{isSubmitting ? 'Creating...' : 'Create User'}</button>
          </div>
        </form>
      </section>
    </main>
  );
}

export default CreateUserPage;
