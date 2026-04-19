import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import * as bootstrap from 'bootstrap';
import userService from '../services/userService';
import PageHeader from '../components/PageHeader';
import BrowserTitle from '../components/BrowserTitle';

const SORT_OPTIONS = [
  { value: 'updatedDesc', label: 'Recently updated' },
  { value: 'createdDesc', label: 'Recently created' },
  { value: 'nameAsc', label: 'Name (A–Z)' },
  { value: 'nameDesc', label: 'Name (Z–A)' },
  { value: 'structure', label: 'Structure' },
];

function formatDate(value) {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-SG', { dateStyle: 'medium', timeStyle: 'short' });
}

function AdminCarparkList() {
  const navigate = useNavigate();
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [deletingId, setDeletingId] = useState(null);
  const [pendingDelete, setPendingDelete] = useState(null);
  const [exporting, setExporting] = useState(false);

  const [query, setQuery] = useState('');
  const [structureFilter, setStructureFilter] = useState('ALL');
  const [publishedFilter, setPublishedFilter] = useState('ALL');
  const [sortBy, setSortBy] = useState('updatedDesc');

  const fetchItems = async () => {
    setLoading(true);
    setError('');
    try {
      const data = await userService.getCustomCarparks();
      setItems(Array.isArray(data?.items) ? data.items : []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load custom carparks.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchItems();
  }, []);

  const filteredItems = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = items.filter((item) => {
      if (structureFilter !== 'ALL' && item.carparkStructure !== structureFilter) return false;
      if (publishedFilter === 'PUBLISHED' && !item.published) return false;
      if (publishedFilter === 'DRAFT' && item.published) return false;
      if (!q) return true;
      const haystack = [item.code, item.name, item.address, item.area, item.postalCode]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });

    const byName = (a, b) => String(a.name || a.address || '').localeCompare(String(b.name || b.address || ''));

    switch (sortBy) {
      case 'nameAsc': return [...list].sort(byName);
      case 'nameDesc': return [...list].sort((a, b) => byName(b, a));
      case 'createdDesc':
        return [...list].sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
      case 'structure':
        return [...list].sort((a, b) => String(a.carparkStructure || '').localeCompare(String(b.carparkStructure || '')) || byName(a, b));
      case 'updatedDesc':
      default:
        return [...list].sort((a, b) => new Date(b.updatedAt || 0) - new Date(a.updatedAt || 0));
    }
  }, [items, query, structureFilter, publishedFilter, sortBy]);

  const openDeleteModal = (carpark) => {
    setPendingDelete(carpark);
    const modalEl = document.getElementById('DeleteCarparkModal');
    if (modalEl) {
      bootstrap.Modal.getOrCreateInstance(modalEl).show();
    }
  };

  const confirmDelete = async () => {
    if (!pendingDelete?._id) return;
    setDeletingId(pendingDelete._id);
    try {
      await userService.deleteCustomCarpark(pendingDelete._id);
      setItems((prev) => prev.filter((item) => item._id !== pendingDelete._id));
      const modalEl = document.getElementById('DeleteCarparkModal');
      if (modalEl) bootstrap.Modal.getOrCreateInstance(modalEl).hide();
      setPendingDelete(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete carpark.');
    } finally {
      setDeletingId(null);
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

  const structureBadgeClass = (structure) => {
    if (structure === 'HDB') return 'text-bg-primary';
    if (structure === 'URA') return 'text-bg-dark';
    if (structure === 'LTA') return 'text-bg-success';
    return 'text-bg-secondary';
  };

  return (
    <>
      <BrowserTitle title="Carpark Management" />
      <section className="py-4">
        <PageHeader
          title="Carpark Management"
          subtitle="Admin created carparks"
          actions={(
            <>
              <button
                type="button"
                className="btn btn-outline-secondary"
                onClick={handleExport}
                disabled={exporting || items.length === 0}
              >
                <i className="bi bi-download me-1" /> {exporting ? 'Exporting…' : 'Export JSON'}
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
            <div className="row g-2 align-items-end">
              <div className="col-12 col-md-5">
                <label className="form-label small mb-1">Search</label>
                <div className="input-group input-group-sm">
                  <span className="input-group-text bg-white">
                    <i className="bi bi-search" />
                  </span>
                  <input
                    type="text"
                    className="form-control"
                    placeholder="Search by code, name, address, area, or postal code"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                  />
                </div>
              </div>
              <div className="col-6 col-md-2">
                <label className="form-label small mb-1">Structure</label>
                <select
                  className="form-select form-select-sm"
                  value={structureFilter}
                  onChange={(e) => setStructureFilter(e.target.value)}
                >
                  <option value="ALL">All</option>
                  <option value="HDB">HDB</option>
                  <option value="URA">URA</option>
                  <option value="LTA">LTA</option>
                </select>
              </div>
              <div className="col-6 col-md-2">
                <label className="form-label small mb-1">Status</label>
                <select
                  className="form-select form-select-sm"
                  value={publishedFilter}
                  onChange={(e) => setPublishedFilter(e.target.value)}
                >
                  <option value="ALL">All</option>
                  <option value="PUBLISHED">Published</option>
                  <option value="DRAFT">Draft</option>
                </select>
              </div>
              <div className="col-12 col-md-3">
                <label className="form-label small mb-1">Sort</label>
                <select
                  className="form-select form-select-sm"
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value)}
                >
                  {SORT_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>{opt.label}</option>
                  ))}
                </select>
              </div>
            </div>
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
            ) : filteredItems.length === 0 ? (
              <div className="p-5 text-center text-muted">
                {items.length === 0
                  ? <>No custom carparks yet. Click <strong>Add Carpark</strong> to create one.</>
                  : 'No carparks match the current filters.'}
              </div>
            ) : (
              <div className="table-responsive">
                <table className="table table-hover align-middle mb-0">
                  <thead className="table-light">
                    <tr>
                      <th>Code</th>
                      <th>Structure</th>
                      <th>Status</th>
                      <th>Name / Address</th>
                      <th className="text-end">Car Lots</th>
                      <th>Last updated</th>
                      <th className="text-end">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredItems.map((carpark) => {
                      const creator = carpark.createdBy;
                      const modifier = carpark.lastModifiedBy;
                      const creatorLabel = creator?.name || creator?.email;
                      const modifierLabel = modifier?.name || modifier?.email;
                      return (
                        <tr key={carpark._id}>
                          <td><code>{carpark.code}</code></td>
                          <td>
                            <span className={`badge ${structureBadgeClass(carpark.carparkStructure)}`}>
                              {carpark.carparkStructure || '—'}
                            </span>
                          </td>
                          <td>
                            <span className={`badge ${carpark.published ? 'text-bg-success' : 'text-bg-warning'}`}>
                              {carpark.published ? 'Published' : 'Draft'}
                            </span>
                          </td>
                          <td>
                            <div className="fw-semibold">{carpark.name || carpark.address}</div>
                            {carpark.name && carpark.address && carpark.name !== carpark.address && (
                              <div className="text-muted small">{carpark.address}</div>
                            )}
                          </td>
                          <td className="text-end">
                            {carpark.totalCarLots != null ? carpark.totalCarLots : '—'}
                          </td>
                          <td className="small text-muted">
                            <div>{formatDate(carpark.updatedAt)}</div>
                            {modifierLabel && <div>by {modifierLabel}</div>}
                            {creatorLabel && creatorLabel !== modifierLabel && (
                              <div title={`Created ${formatDate(carpark.createdAt)}`} className="text-muted">
                                created by {creatorLabel}
                              </div>
                            )}
                          </td>
                          <td className="text-end">
                            <div className="btn-group btn-group-sm">
                              <Link
                                to={`/carparks/CUSTOM/${encodeURIComponent(carpark.code)}`}
                                className="btn btn-outline-primary"
                                title="Open public details page"
                              >
                                <i className="bi bi-eye" />
                              </Link>
                              <Link
                                to={`/admin/carparks/edit/${carpark._id}`}
                                className="btn btn-outline-secondary"
                              >
                                <i className="bi bi-pencil me-1" /> Edit
                              </Link>
                              <button
                                type="button"
                                className="btn btn-outline-danger"
                                onClick={() => openDeleteModal(carpark)}
                                disabled={deletingId === carpark._id}
                              >
                                <i className="bi bi-trash me-1" /> Delete
                              </button>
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
                  This removes all its rate rows and any reviews linked to this carpark.
                  This action cannot be undone.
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
                  disabled={Boolean(deletingId)}
                >
                  {deletingId ? 'Deleting…' : 'Delete'}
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
