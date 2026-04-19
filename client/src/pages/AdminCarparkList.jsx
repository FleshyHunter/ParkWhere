import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import * as bootstrap from 'bootstrap';
import userService from '../services/userService';
import PageHeader from '../components/PageHeader';
import BrowserTitle from '../components/BrowserTitle';

const SOURCE_FILTERS = [
  { value: '', label: 'All Sources' },
  { value: 'HDB', label: 'HDB' },
  { value: 'URA', label: 'URA' },
  { value: 'LTA', label: 'LTA' },
  { value: 'CUSTOM', label: 'Custom' },
];

const STATUS_FILTERS = [
  { value: 'active', label: 'Active', buttonClass: 'btn-outline-success' },
  { value: 'inactive', label: 'Inactive', buttonClass: 'btn-outline-warning' },
  { value: 'deleted', label: 'Deleted', buttonClass: 'btn-outline-danger' },
];

const PAGE_SIZE_OPTIONS = [25, 50, 100];

function parsePositiveInt(value, fallback) {
  const n = Number.parseInt(value, 10);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

function clampLimit(value) {
  const n = parsePositiveInt(value, 50);
  return PAGE_SIZE_OPTIONS.includes(n) ? n : 50;
}

function formatDate(value) {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-SG', { dateStyle: 'medium', timeStyle: 'short' });
}

function AdminCarparkList() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const page = parsePositiveInt(searchParams.get('page'), 1);
  const limit = clampLimit(searchParams.get('limit'));
  const searchQuery = (searchParams.get('q') || '').trim();
  const sourceFilter = (searchParams.get('source') || '').toUpperCase();
  const rawStatus = (searchParams.get('status') || 'active').toLowerCase();
  const statusFilter = ['active', 'inactive', 'deleted'].includes(rawStatus) ? rawStatus : 'active';

  const [searchInput, setSearchInput] = useState(searchQuery);
  const [items, setItems] = useState([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [actioningRow, setActioningRow] = useState(null);
  const [pendingDelete, setPendingDelete] = useState(null);
  const [pendingInactive, setPendingInactive] = useState(null);
  const [inactiveReasonInput, setInactiveReasonInput] = useState('');
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    setSearchInput(searchQuery);
  }, [searchQuery]);

  const updateQueryParams = useCallback((updates) => {
    const next = new URLSearchParams(searchParams);
    Object.entries(updates).forEach(([key, value]) => {
      if (value === null || value === undefined || value === '') {
        next.delete(key);
      } else {
        next.set(key, String(value));
      }
    });
    setSearchParams(next, { replace: true });
  }, [searchParams, setSearchParams]);

  const fetchItems = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await userService.getAllCarparks({
        page,
        limit,
        q: searchQuery,
        source: sourceFilter,
        status: statusFilter,
      });
      setItems(Array.isArray(data?.items) ? data.items : []);
      setTotal(Number(data?.total) || 0);
      setTotalPages(Math.max(1, Number(data?.totalPages) || 1));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load carparks.');
    } finally {
      setLoading(false);
    }
  }, [page, limit, searchQuery, sourceFilter, statusFilter]);

  useEffect(() => { fetchItems(); }, [fetchItems]);

  const handleSearchSubmit = (event) => {
    event.preventDefault();
    updateQueryParams({ q: searchInput.trim(), page: 1 });
  };

  const handleSourceFilter = (value) => updateQueryParams({ source: value, page: 1 });
  const handleStatusFilter = (value) => updateQueryParams({ status: value, page: 1 });
  const handleLimitChange = (value) => updateQueryParams({ limit: value, page: 1 });
  const handlePageChange = (nextPage) => {
    if (nextPage < 1 || nextPage > totalPages) return;
    updateQueryParams({ page: nextPage });
  };

  const openDeleteModal = (row) => {
    setPendingDelete(row);
    const modalEl = document.getElementById('DeleteCarparkModal');
    if (modalEl) bootstrap.Modal.getOrCreateInstance(modalEl).show();
  };

  const confirmDelete = async () => {
    if (!pendingDelete) return;
    setActioningRow(pendingDelete.id);
    try {
      // All sources (HDB/URA/LTA/CUSTOM) now soft-delete; admins can restore
      // them later via the Deleted filter.
      if (pendingDelete.source === 'CUSTOM') {
        await userService.deleteCustomCarpark(pendingDelete.id);
      } else {
        await userService.softDeleteCarpark(pendingDelete.source, pendingDelete.id);
      }
      const modalEl = document.getElementById('DeleteCarparkModal');
      if (modalEl) bootstrap.Modal.getOrCreateInstance(modalEl).hide();
      setPendingDelete(null);
      fetchItems();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete carpark.');
    } finally {
      setActioningRow(null);
    }
  };

  const handleRestore = async (row) => {
    setActioningRow(row.id);
    try {
      await userService.restoreCarpark(row.source, row.id);
      fetchItems();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to restore carpark.');
    } finally {
      setActioningRow(null);
    }
  };

  const handleTogglePublish = async (row) => {
    // Going Inactive requires a reason — open the modal instead of firing
    // immediately. Going Active is one-click (clears the reason server-side).
    if (row.published) {
      setPendingInactive(row);
      setInactiveReasonInput(row.inactiveReason || '');
      const modalEl = document.getElementById('InactiveReasonModal');
      if (modalEl) bootstrap.Modal.getOrCreateInstance(modalEl).show();
      return;
    }
    setActioningRow(row.id);
    try {
      await userService.setCarparkPublished(row.source, row.id, true);
      fetchItems();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update publish state.');
    } finally {
      setActioningRow(null);
    }
  };

  const confirmMakeInactive = async () => {
    if (!pendingInactive || !inactiveReasonInput) return;
    setActioningRow(pendingInactive.id);
    try {
      await userService.setCarparkPublished(pendingInactive.source, pendingInactive.id, false, inactiveReasonInput);
      const modalEl = document.getElementById('InactiveReasonModal');
      if (modalEl) bootstrap.Modal.getOrCreateInstance(modalEl).hide();
      setPendingInactive(null);
      setInactiveReasonInput('');
      fetchItems();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to mark inactive.');
    } finally {
      setActioningRow(null);
    }
  };

  const handleExport = async () => {
    setExporting(true);
    setError('');
    try {
      await userService.downloadCustomCarparkExport();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to export carparks.');
    } finally {
      setExporting(false);
    }
  };

  const renderStatusBadge = (row) => {
    if (row.deleted) return <span className="badge text-bg-danger">Deleted</span>;
    if (row.published) return <span className="badge text-bg-success">Active</span>;
    return (
      <span className="badge text-bg-warning" title={row.inactiveReason || 'Inactive'}>
        Inactive{row.inactiveReason ? ` · ${row.inactiveReason}` : ''}
      </span>
    );
  };

  return (
    <>
      <BrowserTitle title="Carpark Management" />
      <section className="py-4">
        <PageHeader
          title="Carpark Management"
          subtitle="All carparks across HDB, URA, LTA, and admin-created custom entries"
          actions={(
            <>
              <button
                type="button"
                className="btn btn-outline-secondary"
                onClick={handleExport}
                disabled={exporting}
              >
                <i className="bi bi-download me-1" /> {exporting ? 'Exporting…' : 'Export Custom JSON'}
              </button>
              <button
                type="button"
                className="btn btn-success"
                onClick={() => navigate('/admin/carparks/create')}
              >
                <i className="bi bi-plus-circle me-1" /> Add Carpark
              </button>
            </>
          )}
        />

        {error && (
          <div className="alert alert-danger" role="alert">
            <strong>Error:</strong> {error}
          </div>
        )}

        <div className="card shadow-sm mb-3">
          <div className="card-body">
            <div className="row g-3 align-items-end mb-3">
              <div className="col-12 col-lg-auto">
                <div className="d-flex flex-wrap gap-2" role="group" aria-label="Filter by status">
                  {STATUS_FILTERS.map((filter) => (
                    <button
                      key={filter.value || 'active'}
                      type="button"
                      className={`btn ${filter.buttonClass} ${statusFilter === filter.value ? 'active' : ''}`}
                      onClick={() => handleStatusFilter(filter.value)}
                    >
                      {filter.label}
                    </button>
                  ))}
                </div>
              </div>
              <div className="col-6 col-lg-auto">
                <label className="form-label small mb-1">Source</label>
                <select
                  className="form-select form-select-sm"
                  value={sourceFilter}
                  onChange={(e) => handleSourceFilter(e.target.value)}
                >
                  {SOURCE_FILTERS.map((opt) => (
                    <option key={opt.value || 'all'} value={opt.value}>{opt.label}</option>
                  ))}
                </select>
              </div>
              <div className="col-6 col-lg-auto">
                <label className="form-label small mb-1">Page size</label>
                <select
                  className="form-select form-select-sm"
                  value={limit}
                  onChange={(e) => handleLimitChange(e.target.value)}
                >
                  {PAGE_SIZE_OPTIONS.map((n) => (
                    <option key={n} value={n}>{n}</option>
                  ))}
                </select>
              </div>
            </div>

            <form className="input-group" onSubmit={handleSearchSubmit}>
              <span className="input-group-text bg-white"><i className="bi bi-search"></i></span>
              <input
                type="text"
                className="form-control"
                id="searchCarpark"
                placeholder="Search by code, name, or address..."
                value={searchInput}
                onChange={(event) => setSearchInput(event.target.value)}
              />
              <button className="btn btn-outline-primary" type="submit">Search</button>
            </form>
          </div>
        </div>

        <div className="card shadow-sm">
          <div className="card-body p-0">
            {loading ? (
              <div className="p-5 text-center">
                <div className="spinner-border text-primary" role="status">
                  <span className="visually-hidden">Loading...</span>
                </div>
              </div>
            ) : items.length === 0 ? (
              <div className="p-5 text-center text-muted">
                No carparks match the current search or filters.
              </div>
            ) : (
              <div className="table-responsive">
                <table className="table table-hover align-middle mb-0">
                  <thead className="table-light">
                    <tr>
                      <th>Code</th>
                      <th>Status</th>
                      <th>Name / Address</th>
                      <th>Last updated</th>
                      <th className="text-end">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {items.map((row) => {
                      const isActioning = actioningRow === row.id;
                      const editPath = row.source === 'CUSTOM'
                        ? `/admin/carparks/edit/${row.id}`
                        : `/admin/carparks/edit/${row.source}/${row.id}`;
                      return (
                        <tr key={`${row.source}-${row.id}`}>
                          <td><code>{row.code}</code></td>
                          <td>{renderStatusBadge(row)}</td>
                          <td>
                            <div className="fw-semibold">{row.name || row.address || row.code}</div>
                            {row.name && row.address && row.name !== row.address && (
                              <div className="text-muted small">{row.address}</div>
                            )}
                          </td>
                          <td className="small text-muted">{formatDate(row.updatedAt)}</td>
                          <td className="text-end">
                            <div className="btn-group btn-group-sm">
                              <Link
                                to={`/carparks/${row.source}/${encodeURIComponent(row.code)}`}
                                className="btn btn-outline-primary"
                                title="View public details"
                                aria-label="View public details"
                              >
                                <i className="bi bi-eye" />
                              </Link>
                              {row.deleted ? (
                                <button
                                  type="button"
                                  className="btn btn-outline-success"
                                  onClick={() => handleRestore(row)}
                                  disabled={isActioning}
                                  title="Restore"
                                  aria-label="Restore"
                                >
                                  <i className="bi bi-arrow-counterclockwise" />
                                </button>
                              ) : (
                                <>
                                  <button
                                    type="button"
                                    className={`btn ${row.published ? 'btn-outline-warning' : 'btn-outline-success'}`}
                                    onClick={() => handleTogglePublish(row)}
                                    disabled={isActioning}
                                    title={row.published ? 'Make Inactive' : 'Make Active'}
                                    aria-label={row.published ? 'Make Inactive' : 'Make Active'}
                                  >
                                    <i className={`bi ${row.published ? 'bi-pause-circle' : 'bi-play-circle'}`} />
                                  </button>
                                  <Link
                                    to={editPath}
                                    className="btn btn-outline-secondary"
                                    title="Edit"
                                    aria-label="Edit"
                                  >
                                    <i className="bi bi-pencil" />
                                  </Link>
                                  <button
                                    type="button"
                                    className="btn btn-outline-danger"
                                    onClick={() => openDeleteModal(row)}
                                    disabled={isActioning}
                                    title="Delete"
                                    aria-label="Delete"
                                  >
                                    <i className="bi bi-trash" />
                                  </button>
                                </>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
          {!loading && total > 0 && (
            <div className="card-footer d-flex flex-wrap justify-content-between align-items-center gap-2">
              <small className="text-muted">
                Showing {(page - 1) * limit + 1}–{Math.min(page * limit, total)} of {total}
              </small>
              <nav aria-label="Carpark pagination">
                <ul className="pagination pagination-sm mb-0">
                  <li className={`page-item ${page <= 1 ? 'disabled' : ''}`}>
                    <button type="button" className="page-link" onClick={() => handlePageChange(page - 1)}>
                      Previous
                    </button>
                  </li>
                  <li className="page-item active" aria-current="page">
                    <span className="page-link">{page} / {totalPages}</span>
                  </li>
                  <li className={`page-item ${page >= totalPages ? 'disabled' : ''}`}>
                    <button type="button" className="page-link" onClick={() => handlePageChange(page + 1)}>
                      Next
                    </button>
                  </li>
                </ul>
              </nav>
            </div>
          )}
        </div>

        <div className="modal fade" id="InactiveReasonModal" tabIndex="-1" aria-hidden="true">
          <div className="modal-dialog modal-dialog-centered">
            <div className="modal-content">
              <div className="modal-header">
                <h5 className="modal-title">Mark as Inactive</h5>
                <button type="button" className="btn-close" data-bs-dismiss="modal" aria-label="Close" />
              </div>
              <div className="modal-body">
                <p className="mb-2">
                  Set <strong>{pendingInactive?.name || pendingInactive?.address || pendingInactive?.code}</strong> to Inactive?
                </p>
                <p className="text-muted small mb-3">
                  Drivers will still see this carpark on Browse and Find Carpark, but with the reason badge shown below.
                </p>
                <label className="form-label">Reason <span className="text-danger">*</span></label>
                <select
                  className="form-select"
                  value={inactiveReasonInput}
                  onChange={(e) => setInactiveReasonInput(e.target.value)}
                  required
                >
                  <option value="">Select a reason…</option>
                  <option value="Closed">Closed</option>
                  <option value="Renovation">Renovation</option>
                  <option value="Under Construction">Under Construction</option>
                </select>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-secondary" data-bs-dismiss="modal">Cancel</button>
                <button
                  type="button"
                  className="btn btn-warning"
                  onClick={confirmMakeInactive}
                  disabled={!inactiveReasonInput || Boolean(actioningRow)}
                >
                  {actioningRow ? 'Saving…' : 'Mark Inactive'}
                </button>
              </div>
            </div>
          </div>
        </div>

        <div className="modal fade" id="DeleteCarparkModal" tabIndex="-1" aria-hidden="true">
          <div className="modal-dialog modal-dialog-centered">
            <div className="modal-content">
              <div className="modal-header">
                <h5 className="modal-title">Delete Carpark</h5>
                <button type="button" className="btn-close" data-bs-dismiss="modal" aria-label="Close" />
              </div>
              <div className="modal-body">
                <p className="mb-2">
                  Delete <strong>{pendingDelete?.name || pendingDelete?.address || pendingDelete?.code}</strong>?
                </p>
                <p className="text-muted small mb-0">
                  This hides the carpark from the public Browse and details pages.
                  You can restore it later from the <strong>Deleted</strong> filter.
                </p>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-secondary" data-bs-dismiss="modal">
                  Cancel
                </button>
                <button
                  type="button"
                  className="btn btn-danger"
                  onClick={confirmDelete}
                  disabled={Boolean(actioningRow)}
                >
                  {actioningRow ? 'Deleting…' : 'Delete'}
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}

export default AdminCarparkList;
