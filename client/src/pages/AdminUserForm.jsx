import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import authTokenStore from '../services/authTokenStore';
import userService from '../services/userService';

const ACCOUNT_STATUS_META = {
  Activated: {
    icon: 'bi-check-circle-fill',
    iconClass: 'text-success',
    badgeClass: 'bg-success',
    label: 'Activated',
  },
  Unverified: {
    icon: 'bi-exclamation-circle-fill',
    iconClass: 'text-warning',
    badgeClass: 'bg-warning text-dark',
    label: 'Unverified',
  },
  Deactivated: {
    icon: 'bi-x-circle-fill',
    iconClass: 'text-danger',
    badgeClass: 'bg-danger',
    label: 'Deactivated',
  },
};

const EMPTY_FORM = {
  name: '',
  email: '',
  role: 'user',
  status: 'Activated',
};

function UserForm({ userId, onSuccess, onCancel, onAddMessage }) {
  const navigate = useNavigate();
  const [formData, setFormData] = useState(EMPTY_FORM);
  const [userRecord, setUserRecord] = useState(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const isEditMode = Boolean(userId);
  const currentUserId = authTokenStore.getAuthUserId();
  const isEditingOwnAccount = isEditMode && currentUserId && String(userId) === String(currentUserId);

  const showErrorMessage = (error, title = 'Error') => {
    const content = error?.message || 'Something went wrong. Please try again.';
    onAddMessage?.({ type: 'danger', title, content });
  };

  useEffect(() => {
    if (userId) {
      fetchUser();
    }
  }, [userId]);

  const fetchUser = async () => {
    try {
      setIsLoading(true);
      const user = await userService.getUserById(userId);
      setUserRecord(user);
      setFormData({
        name: user.name || '',
        email: user.email || '',
        role: user.role || 'user',
        status: user.status || 'Activated',
      });
    } catch (err) {
      showErrorMessage(err, 'Load failed');
    } finally {
      setIsLoading(false);
    }
  };

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setIsSubmitting(true);

    try {
      if (isEditMode) {
        const payload = {
          name: formData.name,
          email: formData.email,
        };

        if (!isEditingOwnAccount) {
          payload.role = formData.role;
          payload.status = formData.status;
        }

        const result = await userService.updateUser(userId, payload);

        const infos =
          Array.isArray(result?.messages) && result.messages.length > 0
            ? result.messages
            : ['User updated successfully.'];

        // setMessages({ errors: [], infos });

        if (onSuccess) {
          onSuccess({
            type: 'success',
            title: 'User updated',
            content: infos.join(' '),
          });
        }

        // Refresh sidebar info
        const refreshed = await userService.getUserById(userId);
        setUserRecord(refreshed);
      } else {
        const result = await userService.createUser({
          name: formData.name,
          email: formData.email,
          role: formData.role,
          status: formData.status,
        });

        const createdEmail = result?.user?.email || formData.email.trim();

        onAddMessage?.({
          type: 'success',
          title: 'User created',
          content: `User created successfully. A welcome email with login credentials has been sent to ${createdEmail}.`,
        });

        onSuccess?.();
        return;
      }
    } catch (err) {
      showErrorMessage(err, isEditMode ? 'Update failed' : 'Create failed');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleReset = () => {
    if (isEditMode) {
      fetchUser();
    } else {
      setFormData(EMPTY_FORM);
    }
  };

  const handleBack = () => {
    if (onCancel) {
      onCancel();
    } else {
      navigate('/admin/users');
    }
  };

  // ── Loading skeleton (edit mode only) ────────────────────────────────────────
  if (isLoading && isEditMode && !userRecord) {
    return (
      <div className="container py-5">
        <div className="text-center">
          <div className="spinner-border text-primary" role="status">
            <span className="visually-hidden">Loading...</span>
          </div>
          <p className="mt-3 text-muted">Loading user data...</p>
        </div>
      </div>
    );
  }

  // ── Sidebar values ────────────────────────────────────────────────────────────
  const displayUserId = userRecord?._id || userRecord?.id || '—';
  const normalizedStatus = userRecord?.status || 'Activated';
  const statusMeta = ACCOUNT_STATUS_META[normalizedStatus] || ACCOUNT_STATUS_META.Activated;
  const formattedCreatedAt = userRecord?.createdAt
    ? new Intl.DateTimeFormat('en-GB', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(userRecord.createdAt))
    : 'N/A';

  return (
    <main className="py-4">
      <div className="container">
        {/* ── Page Header ── */}
        <div className="d-flex justify-content-between align-items-center mb-4">
          <h1 className="mb-0">
            <i className={`bi ${isEditMode ? 'bi-pencil-square' : 'bi-person-plus-fill'} me-2`}></i>
            {isEditMode ? 'Edit User' : 'Create New User'}
          </h1>
          <button className="btn btn-outline-secondary" onClick={handleBack}>
            <i className="bi bi-arrow-left me-1"></i>Back to Users
          </button>
        </div>

        <form onSubmit={handleSubmit} noValidate>
          <div className="row g-4">
            {/* ── Left column: form cards ────────────────────────────────────── */}
            <div className="col-lg-9">

              {/* Personal Information */}
              <div className="card border-0 shadow-sm mb-4">
                <div className="card-header">
                  <h5 className="mb-0">
                    <i className="bi bi-person-circle me-2"></i>Personal Information
                  </h5>
                </div>
                <div className="card-body">
                  <div className="form-group mb-4">
                    <label htmlFor="user-form-name" className="form-label fw-semibold">
                      <i className="bi bi-person me-1 text-primary"></i>Full Name
                      <span className="text-danger ms-1">*</span>
                    </label>
                    <input
                      id="user-form-name"
                      type="text"
                      name="name"
                      className="form-control"
                      placeholder="Enter full name"
                      value={formData.name}
                      onChange={handleChange}
                      required
                    />
                    <small className="text-muted">Display name in the system</small>
                  </div>

                  <div className="form-group mb-0">
                    <label htmlFor="user-form-email" className="form-label fw-semibold">
                      <i className="bi bi-envelope me-1 text-primary"></i>Email Address
                      <span className="text-danger ms-1">*</span>
                    </label>
                    <input
                      id="user-form-email"
                      type="email"
                      name="email"
                      className="form-control"
                      placeholder="user@example.com"
                      value={formData.email}
                      onChange={handleChange}
                      required
                    />
                    {isEditMode ? (
                      <small className="text-muted">
                        Changing email sends a verification link to the new address.
                      </small>
                    ) : (
                      <small className="text-muted">
                        A welcome email with login credentials will be sent here.
                      </small>
                    )}
                  </div>
                </div>
              </div>

              {/* Role & Status */}
              <div className="card border-0 shadow-sm mb-4">
                <div className="card-header">
                  <h5 className="mb-0">
                    <i className="bi bi-shield me-2"></i>Role &amp; Account Status
                  </h5>
                </div>
                <div className="card-body">
                  <div className="row g-4">
                    <div className="col-12 col-md-6">
                      <label htmlFor="user-form-role" className="form-label fw-semibold">
                        <i className="bi bi-person-badge me-1 text-primary"></i>Role
                        <span className="text-danger ms-1">*</span>
                      </label>
                      <select
                        id="user-form-role"
                        name="role"
                        className="form-select"
                        value={formData.role}
                        onChange={handleChange}
                        disabled={isEditingOwnAccount}
                        required
                      >
                        <option value="user">User</option>
                        <option value="admin">Admin</option>
                      </select>
                      <small className="text-muted">
                        {isEditingOwnAccount
                          ? 'You cannot change your own role from the admin panel.'
                          : 'Controls access level in the system'}
                      </small>
                    </div>

                    <div className="col-12 col-md-6">
                      <label htmlFor="user-form-status" className="form-label fw-semibold">
                        <i className="bi bi-toggle-on me-1 text-primary"></i>Account Status
                        <span className="text-danger ms-1">*</span>
                      </label>
                      <select
                        id="user-form-status"
                        name="status"
                        className="form-select"
                        value={formData.status}
                        onChange={handleChange}
                        disabled={isEditingOwnAccount}
                        required
                      >
                        <option value="Activated">Activated</option>
                        <option value="Unverified">Unverified</option>
                        <option value="Deactivated">Deactivated</option>
                      </select>
                      <small className="text-muted">
                        {isEditingOwnAccount
                          ? 'You cannot change your own account status from the admin panel.'
                          : 'Controls whether user can log in'}
                      </small>
                    </div>
                  </div>
                </div>
              </div>

              {isEditingOwnAccount && (
                <div className="alert alert-warning d-flex align-items-start" role="alert">
                  <i className="bi bi-shield-lock-fill me-2 mt-1"></i>
                  <div>
                    <strong>Self-protection enabled.</strong> Your role and account status are locked while editing your own account.
                  </div>
                </div>
              )}

              {/* Password note (edit mode only) */}
              {isEditMode && (
                <div className="card border-0 shadow-sm mb-4">
                  <div className="card-header">
                    <h5 className="mb-0">
                      <i className="bi bi-shield-lock me-2"></i>Password
                    </h5>
                  </div>
                  <div className="card-body">
                    <div className="alert alert-info py-2 small mb-0">
                      <i className="bi bi-info-circle me-1"></i>
                      Admin cannot set a user's password directly. Users can reset their own password via the{' '}
                      <strong>Forgot Password</strong> flow.
                    </div>
                  </div>
                </div>
              )}

              {/* Actions */}
              <div className="card border-0 shadow-sm mb-4">
                <div className="card-body">
                  <div className="d-flex justify-content-between align-items-center flex-wrap gap-2">
                    <button
                      type="button"
                      className="btn btn-outline-secondary"
                      onClick={handleBack}
                    >
                      <i className="bi bi-arrow-left me-1"></i>Back to Users
                    </button>
                    <div className="d-flex gap-2">
                      <button
                        type="button"
                        className="btn btn-outline-secondary"
                        onClick={handleReset}
                        disabled={isSubmitting}
                      >
                        <i className="bi bi-arrow-clockwise me-1"></i>Reset
                      </button>
                      <button
                        type="submit"
                        className="btn btn-primary"
                        disabled={isSubmitting}
                      >
                        {isSubmitting ? (
                          <>
                            <span className="spinner-border spinner-border-sm me-2" role="status" aria-hidden="true"></span>
                            Saving...
                          </>
                        ) : (
                          <>
                            <i className={`bi ${isEditMode ? 'bi-save' : 'bi-plus-lg'} me-2`}></i>
                            {isEditMode ? 'Save Changes' : 'Create User'}
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* ── Right column: account info sidebar ─────────────────────────── */}
            <div className="col-lg-3">
              <div className="card border-0 shadow-sm sticky-top" style={{ top: '20px' }}>
                <div className="card-header bg-white">
                  <h6 className="mb-0">
                    <i className="bi bi-info-circle me-2"></i>Account Information
                  </h6>
                </div>
                <div className="card-body">
                  {isEditMode ? (
                    <>
                      <div className="mb-3">
                        <h6 className="text-muted small mb-2">USER ID</h6>
                        <code className="small">{displayUserId}</code>
                      </div>

                      <div className="mb-3">
                        <h6 className="text-muted small mb-2">CREATED DATE</h6>
                        <p className="mb-0 small">{formattedCreatedAt}</p>
                      </div>

                      <div className="mb-3">
                        <h6 className="text-muted small mb-2">ACCOUNT STATUS</h6>
                        <div className="text-center py-3">
                          <i
                            className={`bi ${statusMeta.icon} ${statusMeta.iconClass}`}
                            style={{ fontSize: '2rem' }}
                          ></i>
                          <p className="mb-0 small mt-2">
                            <span className={`badge ${statusMeta.badgeClass}`}>
                              {statusMeta.label}
                            </span>
                          </p>
                        </div>
                      </div>

                      <hr />

                      <div className="mb-0">
                        <h6 className="text-muted small mb-2">QUICK INFO</h6>
                        <ul className="small text-muted ps-3 mb-0">
                          <li className="mb-2">Email changes require new-email verification</li>
                          <li className="mb-2">Deactivated users cannot log in</li>
                          <li className="mb-0">Password resets must be initiated by the user</li>
                        </ul>
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="mb-3">
                        <h6 className="text-muted small mb-2">NEW USER</h6>
                        <p className="small text-muted mb-0">
                          A random password will be auto-generated and sent to the user's email upon creation.
                        </p>
                      </div>

                      <hr />

                      <div className="mb-0">
                        <h6 className="text-muted small mb-2">QUICK INFO</h6>
                        <ul className="small text-muted ps-3 mb-0">
                          <li className="mb-2">Password is auto-generated and emailed</li>
                          <li className="mb-2">User can reset password via Forgot Password</li>
                          <li className="mb-0">Set status to Activated for immediate access</li>
                        </ul>
                      </div>
                    </>
                  )}
                </div>
              </div>
            </div>
          </div>
        </form>
      </div>
    </main>
  );
}

export default UserForm;
