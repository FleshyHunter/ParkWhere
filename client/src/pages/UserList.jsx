import { useState, useEffect } from 'react';
import userService from '../services/userService';

function UserList() {
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [selectedUser, setSelectedUser] = useState(null);

  useEffect(() => {
    fetchUsers();
  }, []);

  const fetchUsers = async () => {
    try {
      setLoading(true);
      const data = await userService.getAllUsers();
      setUsers(data?.users || []);
      setError(null);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleDelete = async (id) => {
    if (window.confirm('Are you sure you want to delete this user?')) {
      try {
        await userService.deleteUser(id);
        fetchUsers(); // Refresh the list
      } catch (err) {
        setError(err.message);
      }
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
      <div className="d-flex flex-column flex-md-row justify-content-between align-items-start align-items-md-center mb-4">
        <div>
          <h1 className="mb-1">User Management</h1>
          <p className="text-muted mb-3 mb-md-0">Total Users: {users.length}</p>
        </div>
        <a href="#create" className="btn btn-primary">
          <i className="bi bi-person-plus-fill me-2"></i>
          Create New User
        </a>
      </div>

      {users.length === 0 ? (
        <div className="text-center py-5">
          <i className="bi bi-people display-1 text-secondary"></i>
          <p className="lead text-muted mt-3">No users found. Create one to get started!</p>
        </div>
      ) : (
        <div className="row g-3 g-md-4">
          {users.map((user) => (
            <div key={user._id} className="col-12 col-sm-6 col-lg-4 col-xl-3">
              <div className="card h-100 shadow-sm">
                <div className="card-body d-flex flex-column">
                  <div className="d-flex justify-content-between align-items-start mb-3">
                    <h5 className="card-title mb-0 text-truncate me-2">{user.name}</h5>
                    <span className={`badge ${user.role === 'admin' ? 'bg-danger' : 'bg-info'}`}>
                      {user.role}
                    </span>
                  </div>
                  <p className="card-text text-muted small mb-2">
                    <i className="bi bi-envelope me-1"></i>
                    <span className="text-break">{user.email}</span>
                  </p>
                  <p className="card-text text-muted small mb-2">
                    <i className="bi bi-calendar me-1"></i>
                    {user.createdAt ? new Date(user.createdAt).toLocaleDateString() : 'N/A'}
                  </p>
                  <p className="card-text text-muted small mb-3">
                    <i className="bi bi-key me-1"></i>
                    <span className="font-monospace small">{user._id}</span>
                  </p>
                  <div className="mt-auto d-flex gap-2">
                    <button 
                      className="btn btn-sm btn-outline-primary flex-fill"
                      onClick={() => handleViewDetails(user._id)}
                      title="View Details"
                    >
                      <i className="bi bi-eye"></i>
                    </button>
                    <button 
                      className="btn btn-sm btn-outline-warning flex-fill"
                      onClick={() => window.location.href = `#edit/${user._id}`}
                      title="Edit User"
                    >
                      <i className="bi bi-pencil"></i>
                    </button>
                    <button 
                      className="btn btn-sm btn-outline-danger flex-fill"
                      onClick={() => handleDelete(user._id)}
                      title="Delete User"
                    >
                      <i className="bi bi-trash"></i>
                    </button>
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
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
                    <span className={`badge ${selectedUser.role === 'admin' ? 'bg-danger' : 'bg-info'}`}>
                      {selectedUser.role}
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

export default UserList;
