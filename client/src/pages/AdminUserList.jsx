import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import userService from '../services/userService';
import PageHeader from '../components/PageHeader';

const DEFAULT_LIMIT = 5;
const MAX_LIMIT = 200;

const STATUS_META = {
  Activated: { badgeClass: 'bg-success', label: 'Activated' },
  Unverified: { badgeClass: 'bg-warning text-dark', label: 'Unverified' },
  Deactivated: { badgeClass: 'bg-danger', label: 'Deactivated' },
};

const ROLE_META = {
  admin: { badgeClass: 'bg-danger', label: 'Admin' },
  user: { badgeClass: 'bg-info text-dark', label: 'User' },
};

const ROLE_FILTERS = [
  { value: '', label: 'All Roles' },
  { value: 'admin', label: 'Admin' },
  { value: 'user', label: 'User' },
];

const STATUS_FILTERS = [
  { value: '', label: 'All Status', buttonClass: 'btn-outline-secondary' },
  { value: 'Activated', label: 'Activated', buttonClass: 'btn-outline-success' },
  { value: 'Unverified', label: 'Unverified', buttonClass: 'btn-outline-warning' },
  { value: 'Deactivated', label: 'Deactivated', buttonClass: 'btn-outline-danger' },
];

function parsePositiveInt(value, fallback) {
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function clampLimit(value) {
  return Math.min(parsePositiveInt(value, DEFAULT_LIMIT), MAX_LIMIT);
}

function getPaginationWindow(currentPage, totalPages) {
  const startPage = Math.max(1, currentPage - 2);
  const endPage = Math.min(totalPages, currentPage + 2);
  return Array.from({ length: endPage - startPage + 1 }, (_, index) => startPage + index);
}

function AdminUserList() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [users, setUsers] = useState([]);
  const [stats, setStats] = useState({ total: 0, activated: 0, deactivated: 0, newThisMonth: 0 });
  const [pagination, setPagination] = useState({
    page: 1,
    limit: DEFAULT_LIMIT,
    totalPages: 1,
    totalRecords: 0,
    hasPrev: false,
    hasNext: false,
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [selectedUser, setSelectedUser] = useState(null);
  const [deletingId, setDeletingId] = useState(null);
  const [searchInput, setSearchInput] = useState('');
  const [limitInput, setLimitInput] = useState(String(DEFAULT_LIMIT));

  const page = parsePositiveInt(searchParams.get('page'), 1);
  const limit = clampLimit(searchParams.get('limit'));
  const searchQuery = (searchParams.get('q') || '').trim();
  const selectedRole = (searchParams.get('role') || '').trim().toLowerCase();
  const selectedStatus = (searchParams.get('status') || '').trim();

  useEffect(() => {
    setSearchInput(searchQuery);
  }, [searchQuery]);

  useEffect(() => {
    setLimitInput(String(limit));
  }, [limit]);

  useEffect(() => {
    fetchUsers();
  }, [page, limit, searchQuery, selectedRole, selectedStatus]);

  const fetchUsers = async () => {
    try {
      setLoading(true);
      const data = await userService.getAllUsers({
        page,
        limit,
        q: searchQuery,
        role: selectedRole,
        status: selectedStatus,
      });
      setUsers(data?.users || []);
      setStats(data?.stats || { total: 0, activated: 0, deactivated: 0, newThisMonth: 0 });
      setPagination(data?.pagination || {
        page: 1,
        limit,
        totalPages: 1,
        totalRecords: 0,
        hasPrev: false,
        hasNext: false,
      });

      if (data?.pagination?.page && data.pagination.page !== page) {
        const nextParams = new URLSearchParams(searchParams);
        nextParams.set('page', String(data.pagination.page));
        setSearchParams(nextParams, { replace: true });
      }

      setError(null);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const updateQueryParams = (updates, options = {}) => {
    const nextParams = new URLSearchParams(searchParams);

    Object.entries(updates).forEach(([key, value]) => {
      if (value === undefined || value === null || `${value}`.trim() === '') {
        nextParams.delete(key);
      } else {
        nextParams.set(key, `${value}`);
      }
    });

    setSearchParams(nextParams, options);
  };

  const handleDelete = async (id) => {
    if (!window.confirm('Are you sure you want to delete this user?')) return;

    try {
      setDeletingId(id);
      await userService.deleteUser(id);

      if (users.length === 1 && pagination.page > 1) {
        updateQueryParams({ page: pagination.page - 1 });
      } else {
        fetchUsers();
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setDeletingId(null);
    }
  };

  const handleViewDetails = async (id) => {
    try {
      const user = await userService.getUserById(id);
      setSelectedUser(user);
    } catch (err) {
      setError(err.message);
    }
  };

  const handleSearchSubmit = (event) => {
    event.preventDefault();
    updateQueryParams({ q: searchInput.trim(), page: 1 });
  };

  const handleLimitSubmit = (event) => {
    event.preventDefault();
    updateQueryParams({ limit: clampLimit(limitInput), page: 1 });
  };

  const handleRoleFilter = (value) => {
    updateQueryParams({ role: value, page: 1 });
  };

  const handleStatusFilter = (value) => {
    updateQueryParams({ status: value, page: 1 });
  };

  const paginationPages = getPaginationWindow(pagination.page, pagination.totalPages);

  if (loading) {
    return (
      <div className="container py-5">
        <div className="text-center">
          <div className="spinner-border text-primary" role="status">
            <span className="visually-hidden">Loading...</span>
          </div>
          <p className="mt-3 text-muted">Loading users...</p>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="container py-5">
        <div className="alert alert-danger d-flex align-items-center" role="alert">
          <i className="bi bi-exclamation-triangle-fill me-2"></i>
          <div>
            <strong>Error:</strong> {error}
          </div>
        </div>
        <button className="btn btn-primary" onClick={fetchUsers}>
          <i className="bi bi-arrow-clockwise me-2"></i>
          Retry
        </button>
      </div>
    );
  }

  return (
    <div className="container py-4">
      <PageHeader
        title="User Management"
        subtitle={`Total users: ${stats.total}`}
        actions={(
          <button className="btn btn-primary" onClick={() => navigate('/admin/users/create')}>
            <i className="bi bi-plus-circle me-2"></i>
            Create User
          </button>
        )}
        className="mb-4"
      />

      <div className="row g-3 mb-4">
        <div className="col-md-3">
          <div className="card border-0 shadow-sm h-100">
            <div className="card-body">
              <div className="d-flex align-items-center">
                <div className="flex-shrink-0">
                  <div className="bg-primary bg-opacity-10 rounded p-3">
                    <i className="bi bi-people text-primary fs-4"></i>
                  </div>
                </div>
                <div className="flex-grow-1 ms-3">
                  <h6 className="text-muted mb-1">Total Users</h6>
                  <h3 className="mb-0">{stats.total}</h3>
                </div>
              </div>
            </div>
          </div>
        </div>
        <div className="col-md-3">
          <div className="card border-0 shadow-sm h-100">
            <div className="card-body">
              <div className="d-flex align-items-center">
                <div className="flex-shrink-0">
                  <div className="bg-success bg-opacity-10 rounded p-3">
                    <i className="bi bi-check-circle text-success fs-4"></i>
                  </div>
                </div>
                <div className="flex-grow-1 ms-3">
                  <h6 className="text-muted mb-1">Activated</h6>
                  <h3 className="mb-0">{stats.activated}</h3>
                </div>
              </div>
            </div>
          </div>
        </div>
        <div className="col-md-3">
          <div className="card border-0 shadow-sm h-100">
            <div className="card-body">
              <div className="d-flex align-items-center">
                <div className="flex-shrink-0">
                  <div className="bg-danger bg-opacity-10 rounded p-3">
                    <i className="bi bi-x-circle text-danger fs-4"></i>
                  </div>
                </div>
                <div className="flex-grow-1 ms-3">
                  <h6 className="text-muted mb-1">Deactivated</h6>
                  <h3 className="mb-0">{stats.deactivated}</h3>
                </div>
              </div>
            </div>
          </div>
        </div>
        <div className="col-md-3">
          <div className="card border-0 shadow-sm h-100">
            <div className="card-body">
              <div className="d-flex align-items-center">
                <div className="flex-shrink-0">
                  <div className="bg-warning bg-opacity-10 rounded p-3">
                    <i className="bi bi-person-plus text-warning fs-4"></i>
                  </div>
                </div>
                <div className="flex-grow-1 ms-3">
                  <h6 className="text-muted mb-1">New This Month</h6>
                  <h3 className="mb-0">{stats.newThisMonth}</h3>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="card border-0 shadow-sm mb-4">
        <div className="card-body">
          <form className="row g-3 align-items-end" onSubmit={handleLimitSubmit}>
            <div className="col-12 col-md-6 col-lg-4 col-xxl-3">
              <div className="input-group">
                <label className="input-group-text" htmlFor="usersPerPage">Records Per Page</label>
                <input
                  id="usersPerPage"
                  type="number"
                  min="1"
                  max={MAX_LIMIT}
                  className="form-control"
                  value={limitInput}
                  onChange={(event) => setLimitInput(event.target.value)}
                  required
                />
                <button type="submit" className="btn btn-outline-primary">
                  <i className="bi bi-check2-circle me-2"></i>
                  Apply
                </button>
              </div>
            </div>
            <div className="col-12 col-md-6 col-lg-8 col-xxl-9 text-md-end">
              <small className="text-muted">
                Page <strong>{pagination.page}</strong> of <strong>{pagination.totalPages}</strong>
              </small>
            </div>
          </form>
        </div>
      </div>

      <div className="card border-0 shadow-sm mb-4">
        <div className="card-body">
          <div className="row g-3 align-items-center mb-3">
            <div className="col-12 col-lg-6">
              <div className="d-flex flex-wrap gap-2" role="group" aria-label="Filter by role">
                {ROLE_FILTERS.map((filter) => (
                  <button
                    key={filter.value || 'all'}
                    type="button"
                    className={`btn btn-outline-primary ${selectedRole === filter.value ? 'active' : ''}`}
                    onClick={() => handleRoleFilter(filter.value)}
                  >
                    {filter.label}
                  </button>
                ))}
              </div>
            </div>
            <div className="col-12 col-lg-6">
              <div className="d-flex flex-wrap justify-content-lg-end gap-2" role="group" aria-label="Filter by status">
                {STATUS_FILTERS.map((filter) => (
                  <button
                    key={filter.value || 'all'}
                    type="button"
                    className={`btn ${filter.buttonClass} ${selectedStatus === filter.value ? 'active' : ''}`}
                    onClick={() => handleStatusFilter(filter.value)}
                  >
                    {filter.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <form className="input-group" onSubmit={handleSearchSubmit}>
            <span className="input-group-text bg-white"><i className="bi bi-search"></i></span>
            <input
              type="text"
              className="form-control"
              id="searchUser"
              placeholder="Search by name or email..."
              value={searchInput}
              onChange={(event) => setSearchInput(event.target.value)}
            />
            <button className="btn btn-outline-primary" type="submit">Search</button>
          </form>
        </div>
      </div>

      {users.length === 0 ? (
        <div className="card border-0 shadow-sm">
          <div className="card-body text-center py-5">
            <div className="mb-4">
              <i className="bi bi-people text-muted" style={{ fontSize: '5rem', opacity: 0.3 }}></i>
            </div>
            <h4 className="mb-3">No Users Yet</h4>
            <p className="text-muted mb-0">Try adjusting the search, filters, or page size.</p>
          </div>
        </div>
      ) : (
        <>
          <div className="row g-4" id="usersContainer">
            {users.map((user) => {
              const statusMeta = STATUS_META[user.status] || STATUS_META.Activated;
              const roleMeta = ROLE_META[user.role] || { badgeClass: 'bg-secondary', label: user.role };

              return (
                <div key={user._id} className="col-12 user-card">
                  <div className="card border-0 shadow-sm h-100">
                    <div className="card-header bg-white">
                      <div className="d-flex justify-content-between align-items-center gap-3 flex-wrap">
                        <h5 className="mb-0">
                          <i className="bi bi-person-circle me-2"></i>
                          {user.name || user.email}
                        </h5>
                        <div className="d-flex align-items-center gap-2">
                          <span className={`badge ${statusMeta.badgeClass}`}>{statusMeta.label}</span>
                        </div>
                      </div>
                    </div>
                    <div className="card-body">
                      <div className="row g-3 align-items-center">
                        <div className="col-sm-12 col-md-9">
                          <div className="row g-3 mb-3 mb-md-0">
                            <div className="col-sm-4 col-md-4">
                              <div className="d-flex align-items-start">
                                <i className="bi bi-envelope text-primary me-2 mt-1"></i>
                                <div>
                                  <p className="text-muted small mb-1">Email</p>
                                  <p className="mb-0 fw-semibold text-break">{user.email}</p>
                                </div>
                              </div>
                            </div>
                            <div className="col-sm-4 col-md-4">
                              <div className="d-flex align-items-start">
                                <i className="bi bi-shield text-success me-2 mt-1"></i>
                                <div>
                                  <p className="text-muted small mb-1">Role</p>
                                  <p className="mb-0">
                                    <span className={`badge ${roleMeta.badgeClass}`}>{roleMeta.label}</span>
                                  </p>
                                </div>
                              </div>
                            </div>
                            <div className="col-sm-4 col-md-4">
                              <div className="d-flex align-items-start">
                                <i className="bi bi-calendar-plus text-info me-2 mt-1"></i>
                                <div>
                                  <p className="text-muted small mb-1">Created Date</p>
                                  <p className="mb-0 fw-semibold">
                                    {user.createdAt ? new Intl.DateTimeFormat('en-GB', {
                                      day: '2-digit',
                                      month: 'short',
                                      year: 'numeric',
                                    }).format(new Date(user.createdAt)) : 'N/A'}
                                  </p>
                                </div>
                              </div>
                            </div>
                          </div>
                        </div>

                        <div className="col-sm-12 col-md-3 d-flex align-items-center justify-content-md-end">
                          <div className="btn-group flex-wrap" role="group">
                            <button
                              type="button"
                              className="btn btn-outline-secondary"
                              onClick={() => handleViewDetails(user._id)}
                            >
                              <i className="bi bi-eye me-1"></i>
                              View
                            </button>
                            <button
                              type="button"
                              className="btn btn-outline-primary"
                              onClick={() => navigate(`/admin/users/edit/${user._id}`)}
                            >
                              <i className="bi bi-pencil me-1"></i>
                              Edit
                            </button>
                            <button
                              type="button"
                              className="btn btn-outline-danger"
                              onClick={() => handleDelete(user._id)}
                              disabled={deletingId === user._id}
                            >
                              {deletingId === user._id ? (
                                <span className="spinner-border spinner-border-sm" role="status" aria-hidden="true"></span>
                              ) : (
                                <>
                                  <i className="bi bi-trash me-1"></i>
                                  Delete
                                </>
                              )}
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="card border-0 shadow-sm mt-4">
            <div className="card-footer bg-white border-top">
              <div className="d-flex justify-content-between align-items-center flex-wrap gap-2">
                <small className="text-muted">
                  Showing <strong>{users.length}</strong> of <strong>{pagination.totalRecords}</strong> users
                </small>
                <small className="text-muted">
                  <i className="bi bi-info-circle me-1"></i>
                  Use search and filters to find specific users
                </small>
              </div>
            </div>
          </div>

          {pagination.totalPages > 1 && (
            <nav aria-label="Users pagination" className="mt-4">
              <ul className="pagination justify-content-center flex-wrap">
                <li className={`page-item ${pagination.hasPrev ? '' : 'disabled'}`}>
                  <button
                    type="button"
                    className="page-link"
                    onClick={() => updateQueryParams({ page: pagination.page - 1 })}
                    disabled={!pagination.hasPrev}
                    aria-label="Previous"
                  >
                    <span aria-hidden="true">&laquo;</span>
                  </button>
                </li>
                {paginationPages.map((pageNumber) => (
                  <li key={pageNumber} className={`page-item ${pageNumber === pagination.page ? 'active' : ''}`}>
                    <button
                      type="button"
                      className="page-link"
                      onClick={() => updateQueryParams({ page: pageNumber })}
                    >
                      {pageNumber}
                    </button>
                  </li>
                ))}
                <li className={`page-item ${pagination.hasNext ? '' : 'disabled'}`}>
                  <button
                    type="button"
                    className="page-link"
                    onClick={() => updateQueryParams({ page: pagination.page + 1 })}
                    disabled={!pagination.hasNext}
                    aria-label="Next"
                  >
                    <span aria-hidden="true">&raquo;</span>
                  </button>
                </li>
              </ul>
            </nav>
          )}
        </>
      )}

      {selectedUser && (
        <div className="modal d-block bg-dark bg-opacity-50" onClick={() => setSelectedUser(null)}>
          <div className="modal-dialog modal-dialog-centered" onClick={(e) => e.stopPropagation()}>
            <div className="modal-content">
              <div className="modal-header">
                <h5 className="modal-title">
                  <i className="bi bi-person-circle me-2"></i>
                  User Details
                </h5>
                <button type="button" className="btn-close" onClick={() => setSelectedUser(null)}></button>
              </div>
              <div className="modal-body">
                <dl className="row mb-0">
                  <dt className="col-sm-4">Name</dt>
                  <dd className="col-sm-8">{selectedUser.name}</dd>

                  <dt className="col-sm-4">Email</dt>
                  <dd className="col-sm-8">{selectedUser.email}</dd>

                  <dt className="col-sm-4">Role</dt>
                  <dd className="col-sm-8">
                    <span className={`badge ${(ROLE_META[selectedUser.role] || { badgeClass: 'bg-secondary' }).badgeClass}`}>
                      {(ROLE_META[selectedUser.role] || { label: selectedUser.role }).label}
                    </span>
                  </dd>

                  <dt className="col-sm-4">Status</dt>
                  <dd className="col-sm-8">
                    <span className={`badge ${(STATUS_META[selectedUser.status] || STATUS_META.Activated).badgeClass}`}>
                      {(STATUS_META[selectedUser.status] || STATUS_META.Activated).label}
                    </span>
                  </dd>

                  <dt className="col-sm-4">User ID</dt>
                  <dd className="col-sm-8"><code>{selectedUser._id}</code></dd>

                  <dt className="col-sm-4">Created</dt>
                  <dd className="col-sm-8">{selectedUser.createdAt ? new Date(selectedUser.createdAt).toLocaleString() : 'N/A'}</dd>

                  <dt className="col-sm-4">Last Updated</dt>
                  <dd className="col-sm-8">{selectedUser.updatedAt ? new Date(selectedUser.updatedAt).toLocaleString() : 'N/A'}</dd>
                </dl>
              </div>
              <div className="modal-footer">
                <button
                  type="button"
                  className="btn btn-outline-warning"
                  onClick={() => {
                    setSelectedUser(null);
                    navigate(`/admin/users/edit/${selectedUser._id}`);
                  }}
                >
                  <i className="bi bi-pencil me-1"></i>Edit
                </button>
                <button type="button" className="btn btn-secondary" onClick={() => setSelectedUser(null)}>
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default AdminUserList;
