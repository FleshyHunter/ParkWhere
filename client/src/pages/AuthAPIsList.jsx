import { useState } from 'react';
import userService from '../services/userService';
import PageHeader from '../components/PageHeader';

function AuthAPIsList({ onAddMessage }) {
  const [loginData, setLoginData] = useState({ email: '', password: '' });
  const [registerData, setRegisterData] = useState({ name: '', email: '', password: '', confirmPassword: '' });
  const [forgetEmail, setForgetEmail] = useState('');
  const [resetData, setResetData] = useState({ id: '', token: '', password: '', confirmPassword: '' });
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(false);

  const pushMessage = (type, title, content) => {
    onAddMessage?.({ type, title, content });
  };

  const withLoading = async (action, errorTitle) => {
    setLoading(true);
    try {
      await action();
    } catch (error) {
      pushMessage('danger', errorTitle, error instanceof Error ? error.message : 'Something went wrong.');
    } finally {
      setLoading(false);
    }
  };

  const handleRegister = async (e) => {
    e.preventDefault();
    await withLoading(async () => {
      const result = await userService.register(registerData);
      pushMessage('success', 'Register successful', result?.message || 'Account created.');
    }, 'Register failed');
  };

  const handleLogin = async (e) => {
    e.preventDefault();
    await withLoading(async () => {
      const result = await userService.login(loginData);
      pushMessage('success', 'Login successful', result?.message || 'Logged in.');
    }, 'Login failed');
  };

  const handleFetchProfile = async () => {
    await withLoading(async () => {
      const result = await userService.getProfile();
      setProfile(result?.user || null);
      pushMessage('success', 'Profile fetched', 'Profile fetched.');
    }, 'Get profile failed');
  };

  const handleLogout = async () => {
    await withLoading(async () => {
      const result = await userService.logout();
      setProfile(null);
      pushMessage('success', 'Logout successful', result?.message || 'Logged out.');
    }, 'Logout failed');
  };

  const handleForgetPassword = async (e) => {
    e.preventDefault();
    await withLoading(async () => {
      const result = await userService.forgetPassword(forgetEmail);
      pushMessage('success', 'Reset link requested', result?.message || 'Reset token generated.');

      if (result?.resetToken) {
        setResetData((prev) => ({ ...prev, token: result.resetToken }));
      }
    }, 'Forget password failed');
  };

  const handleValidateReset = async () => {
    await withLoading(async () => {
      await userService.validateResetLink(resetData.id, resetData.token);
      pushMessage('success', 'Reset link valid', 'Reset token is valid.');
    }, 'Validate reset link failed');
  };

  const handleResetPassword = async (e) => {
    e.preventDefault();
    await withLoading(async () => {
      const result = await userService.resetPassword(
        resetData.id,
        resetData.token,
        resetData.password,
        resetData.confirmPassword
      );
      pushMessage('success', 'Password reset', result?.messages?.join(' ') || 'Password reset successful.');
    }, 'Reset password failed');
  };

  return (
    <div className="container py-4">
      <PageHeader
        title="Auth APIs"
        className="mb-4"
      />

      <div className="row g-4">
        <div className="col-12 col-lg-6">
          <div className="card shadow-sm h-100">
            <div className="card-body">
              <h5 className="card-title">Register</h5>
              <form onSubmit={handleRegister}>
                <input className="form-control mb-2" placeholder="Name" value={registerData.name} onChange={(e) => setRegisterData((p) => ({ ...p, name: e.target.value }))} required />
                <input className="form-control mb-2" placeholder="Email" type="email" value={registerData.email} onChange={(e) => setRegisterData((p) => ({ ...p, email: e.target.value }))} required />
                <input className="form-control mb-2" placeholder="Password" type="password" value={registerData.password} onChange={(e) => setRegisterData((p) => ({ ...p, password: e.target.value }))} required />
                <input className="form-control mb-3" placeholder="Confirm Password" type="password" value={registerData.confirmPassword} onChange={(e) => setRegisterData((p) => ({ ...p, confirmPassword: e.target.value }))} required />
                <button className="btn btn-primary" disabled={loading}>Create Account</button>
              </form>
            </div>
          </div>
        </div>

        <div className="col-12 col-lg-6">
          <div className="card shadow-sm h-100">
            <div className="card-body">
              <h5 className="card-title">Login and Session</h5>
              <form onSubmit={handleLogin} className="mb-3">
                <input className="form-control mb-2" placeholder="Email" type="email" value={loginData.email} onChange={(e) => setLoginData((p) => ({ ...p, email: e.target.value }))} required />
                <input className="form-control mb-3" placeholder="Password" type="password" value={loginData.password} onChange={(e) => setLoginData((p) => ({ ...p, password: e.target.value }))} required />
                <button className="btn btn-success me-2" disabled={loading}>Login</button>
                <button type="button" className="btn btn-outline-secondary" onClick={handleLogout} disabled={loading}>Logout</button>
              </form>
              <button type="button" className="btn btn-outline-primary" onClick={handleFetchProfile} disabled={loading}>Get Profile</button>

              {profile && (
                <pre className="bg-light border rounded p-2 mt-3 mb-0 small">
                  {JSON.stringify(profile, null, 2)}
                </pre>
              )}
            </div>
          </div>
        </div>

        <div className="col-12 col-lg-6">
          <div className="card shadow-sm h-100">
            <div className="card-body">
              <h5 className="card-title">Forget Password</h5>
              <form onSubmit={handleForgetPassword}>
                <input className="form-control mb-3" placeholder="Email" type="email" value={forgetEmail} onChange={(e) => setForgetEmail(e.target.value)} required />
                <button className="btn btn-warning" disabled={loading}>Generate Reset Token</button>
              </form>
            </div>
          </div>
        </div>

        <div className="col-12 col-lg-6">
          <div className="card shadow-sm h-100">
            <div className="card-body">
              <h5 className="card-title">Reset Password</h5>
              <form onSubmit={handleResetPassword}>
                <input className="form-control mb-2" placeholder="User ID" value={resetData.id} onChange={(e) => setResetData((p) => ({ ...p, id: e.target.value }))} required />
                <input className="form-control mb-2" placeholder="Reset Token" value={resetData.token} onChange={(e) => setResetData((p) => ({ ...p, token: e.target.value }))} required />
                <div className="d-flex gap-2 mb-2">
                  <input className="form-control" placeholder="New Password" type="password" value={resetData.password} onChange={(e) => setResetData((p) => ({ ...p, password: e.target.value }))} required />
                  <input className="form-control" placeholder="Confirm Password" type="password" value={resetData.confirmPassword} onChange={(e) => setResetData((p) => ({ ...p, confirmPassword: e.target.value }))} required />
                </div>
                <button type="button" className="btn btn-outline-primary me-2" onClick={handleValidateReset} disabled={loading}>Validate Link</button>
                <button className="btn btn-danger" disabled={loading}>Reset Password</button>
              </form>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export default AuthAPIsList;
