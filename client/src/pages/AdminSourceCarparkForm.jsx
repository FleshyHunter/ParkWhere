import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import userService from '../services/userService';
import PageHeader from '../components/PageHeader';
import BrowserTitle from '../components/BrowserTitle';

const ALLOWED_SOURCES = new Set(['HDB', 'URA', 'LTA']);

function extractCode(source, item) {
  if (source === 'HDB') return item?.car_park_no || '';
  if (source === 'URA') return item?.ppCode || '';
  if (source === 'LTA') return item?.CarParkID || '';
  return '';
}

function extractSourceName(source, item) {
  if (source === 'HDB') return item?.address || '';
  if (source === 'URA') return item?.development || '';
  if (source === 'LTA') return item?.Development || item?.Area || '';
  return '';
}

function AdminSourceCarparkForm() {
  const { source: rawSource, id } = useParams();
  const source = String(rawSource || '').toUpperCase();
  const navigate = useNavigate();

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [item, setItem] = useState(null);
  const [formData, setFormData] = useState({
    displayNameOverride: '',
    adminNotes: '',
    published: true,
    // HDB
    car_park_type: '',
    type_of_parking_system: '',
    short_term_parking: '',
    night_parking: '',
    free_parking: '',
    gantry_height: '',
    car_park_basement: '',
    parkingRateOverride: '',
    // URA
    development: '',
    noCar: '',
    noHeavyVehicle: '',
    noMotorcycle: '',
  });
  const [rateRows, setRateRows] = useState([]);

  const load = useCallback(async () => {
    if (!ALLOWED_SOURCES.has(source)) {
      setError('Source carpark edit only supports HDB, URA, or LTA.');
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const data = await userService.getSourceCarpark(source, id);
      const rec = data?.item || {};
      setItem(rec);
      setFormData((prev) => ({
        ...prev,
        displayNameOverride: rec.displayNameOverride || '',
        adminNotes: rec.adminNotes || '',
        published: rec.published !== false,
        car_park_type: rec.car_park_type || '',
        type_of_parking_system: rec.type_of_parking_system || '',
        short_term_parking: rec.short_term_parking || '',
        night_parking: rec.night_parking || '',
        free_parking: rec.free_parking || '',
        gantry_height: rec.gantry_height ?? '',
        car_park_basement: rec.car_park_basement || '',
        parkingRateOverride: rec.parkingRateOverride || '',
        development: rec.development || '',
        noCar: rec.noCar ?? '',
        noHeavyVehicle: rec.noHeavyVehicle ?? '',
        noMotorcycle: rec.noMotorcycle ?? '',
      }));
      setRateRows(Array.isArray(data?.rateRows) ? data.rateRows : []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load carpark.');
    } finally {
      setLoading(false);
    }
  }, [source, id]);

  useEffect(() => { load(); }, [load]);

  const handleChange = (e) => {
    const { name, value, type, checked } = e.target;
    setFormData((prev) => ({ ...prev, [name]: type === 'checkbox' ? checked : value }));
  };

  const updateRateField = (idx, field, value) => {
    setRateRows((prev) => prev.map((row, i) => (i === idx ? { ...row, [field]: value } : row)));
  };

  const addRateRow = () => {
    if (source === 'URA') {
      setRateRows((prev) => [...prev, {
        ppName: '', vehCat: 'Car', startTime: '', endTime: '',
        weekdayRate: '', weekdayMin: '', satdayRate: '', satdayMin: '',
        sunPHRate: '', sunPHMin: '', remarks: '', parkingSystem: '', parkCapacity: '',
      }]);
    } else if (source === 'LTA') {
      setRateRows((prev) => [...prev, {
        category: 'Car', weekdays_rate_1: '', weekdays_rate_2: '',
        saturday_rate: '', sunday_publicholiday_rate: '',
      }]);
    }
  };

  const removeRateRow = (idx) => {
    setRateRows((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const payload = {
        displayNameOverride: formData.displayNameOverride || null,
        adminNotes: formData.adminNotes || null,
        published: Boolean(formData.published),
      };
      if (source === 'HDB') {
        Object.assign(payload, {
          car_park_type: formData.car_park_type || null,
          type_of_parking_system: formData.type_of_parking_system || null,
          short_term_parking: formData.short_term_parking || null,
          night_parking: formData.night_parking || null,
          free_parking: formData.free_parking || null,
          gantry_height: formData.gantry_height === '' ? null : Number(formData.gantry_height),
          car_park_basement: formData.car_park_basement || null,
          parkingRateOverride: formData.parkingRateOverride || null,
        });
      } else if (source === 'URA') {
        Object.assign(payload, {
          development: formData.development || null,
          noCar: formData.noCar === '' ? null : formData.noCar,
          noHeavyVehicle: formData.noHeavyVehicle === '' ? null : formData.noHeavyVehicle,
          noMotorcycle: formData.noMotorcycle === '' ? null : formData.noMotorcycle,
        });
        payload.rateRows = rateRows;
      } else if (source === 'LTA') {
        payload.rateRows = rateRows;
      }
      await userService.updateSourceCarpark(source, id, payload);
      setNotice('Saved.');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save carpark.');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <section className="py-4 text-center">
        <div className="spinner-border text-primary" role="status">
          <span className="visually-hidden">Loading...</span>
        </div>
      </section>
    );
  }

  if (error && !item) {
    return (
      <section className="py-4">
        <div className="alert alert-danger"><strong>Error:</strong> {error}</div>
        <button className="btn btn-outline-secondary" onClick={() => navigate(-1)}>Back</button>
      </section>
    );
  }

  const code = extractCode(source, item);
  const sourceName = extractSourceName(source, item);

  return (
    <>
      <BrowserTitle title={`Edit ${source} · ${code}`} />
      <section className="py-4">
        <PageHeader
          title={`Edit ${source} Carpark`}
          subtitle={`${code}${sourceName ? ` · ${sourceName}` : ''}`}
          actions={(
            <button type="button" className="btn btn-outline-secondary" onClick={() => navigate('/admin/carparks')}>
              <i className="bi bi-arrow-left me-1" /> Back
            </button>
          )}
        />

        {error && <div className="alert alert-danger" role="alert"><strong>Error:</strong> {error}</div>}
        {notice && <div className="alert alert-success" role="alert">{notice}</div>}

        <form onSubmit={handleSubmit}>
          {/* Universal fields */}
          <div className="card shadow-sm mb-3">
            <div className="card-body">
              <h5 className="card-title">Display & Publishing</h5>
              <div className="row g-3">
                <div className="col-12 col-md-8">
                  <label className="form-label">Display name override</label>
                  <input
                    type="text"
                    className="form-control"
                    name="displayNameOverride"
                    value={formData.displayNameOverride}
                    onChange={handleChange}
                    placeholder={sourceName || 'Leave blank to use the source name'}
                  />
                  <div className="form-text">Shown on listings and the details page. Leave blank to use the source-provided name.</div>
                </div>
                <div className="col-12 col-md-4">
                  <label className="form-label d-block">Status</label>
                  <div className="form-check form-switch mt-2">
                    <input
                      className="form-check-input"
                      type="checkbox"
                      id="publishedSwitch"
                      name="published"
                      checked={formData.published}
                      onChange={handleChange}
                    />
                    <label className="form-check-label" htmlFor="publishedSwitch">
                      {formData.published ? 'Active (visible to public)' : 'Inactive (hidden)'}
                    </label>
                  </div>
                </div>
                <div className="col-12">
                  <label className="form-label">Admin notes</label>
                  <textarea
                    className="form-control"
                    name="adminNotes"
                    rows={2}
                    value={formData.adminNotes}
                    onChange={handleChange}
                    placeholder="Internal notes (not shown to public)"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* HDB-specific fields */}
          {source === 'HDB' && (
            <div className="card shadow-sm mb-3">
              <div className="card-body">
                <h5 className="card-title">Details</h5>
                <div className="row g-3">
                  <div className="col-12 col-md-6">
                    <label className="form-label">Carpark type</label>
                    <input type="text" className="form-control" name="car_park_type" value={formData.car_park_type} onChange={handleChange} />
                  </div>
                  <div className="col-12 col-md-6">
                    <label className="form-label">Parking system</label>
                    <input type="text" className="form-control" name="type_of_parking_system" value={formData.type_of_parking_system} onChange={handleChange} />
                  </div>
                  <div className="col-12 col-md-6">
                    <label className="form-label">Short-term parking</label>
                    <input type="text" className="form-control" name="short_term_parking" value={formData.short_term_parking} onChange={handleChange} />
                  </div>
                  <div className="col-12 col-md-6">
                    <label className="form-label">Night parking</label>
                    <input type="text" className="form-control" name="night_parking" value={formData.night_parking} onChange={handleChange} />
                  </div>
                  <div className="col-12 col-md-4">
                    <label className="form-label">Free parking</label>
                    <input type="text" className="form-control" name="free_parking" value={formData.free_parking} onChange={handleChange} />
                  </div>
                  <div className="col-12 col-md-4">
                    <label className="form-label">Gantry height (m)</label>
                    <input type="number" step="0.01" className="form-control" name="gantry_height" value={formData.gantry_height} onChange={handleChange} />
                  </div>
                  <div className="col-12 col-md-4">
                    <label className="form-label">Basement</label>
                    <input type="text" className="form-control" name="car_park_basement" value={formData.car_park_basement} onChange={handleChange} />
                  </div>
                </div>
              </div>
            </div>
          )}

          {source === 'HDB' && (
            <div className="card shadow-sm mb-3">
              <div className="card-body">
                <h5 className="card-title">Parking rate override</h5>
                <p className="text-muted small">HDB rates are a fixed default. Set an override here to show a custom rate on the details page for this carpark.</p>
                <textarea
                  className="form-control"
                  name="parkingRateOverride"
                  rows={4}
                  value={formData.parkingRateOverride}
                  onChange={handleChange}
                  placeholder="e.g., $0.60 per half-hour (weekdays) / $1.20 per half-hour (weekends)"
                />
              </div>
            </div>
          )}

          {/* URA-specific fields */}
          {source === 'URA' && (
            <div className="card shadow-sm mb-3">
              <div className="card-body">
                <h5 className="card-title">Details</h5>
                <div className="row g-3">
                  <div className="col-12">
                    <label className="form-label">Development</label>
                    <input type="text" className="form-control" name="development" value={formData.development} onChange={handleChange} />
                  </div>
                  <div className="col-12 col-md-4">
                    <label className="form-label">Car lots</label>
                    <input type="number" className="form-control" name="noCar" value={formData.noCar} onChange={handleChange} />
                  </div>
                  <div className="col-12 col-md-4">
                    <label className="form-label">Heavy vehicle lots</label>
                    <input type="number" className="form-control" name="noHeavyVehicle" value={formData.noHeavyVehicle} onChange={handleChange} />
                  </div>
                  <div className="col-12 col-md-4">
                    <label className="form-label">Motorcycle lots</label>
                    <input type="number" className="form-control" name="noMotorcycle" value={formData.noMotorcycle} onChange={handleChange} />
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* URA rate rows */}
          {source === 'URA' && (
            <div className="card shadow-sm mb-3">
              <div className="card-body">
                <div className="d-flex justify-content-between align-items-center mb-2">
                  <h5 className="card-title mb-0">Rates</h5>
                  <button type="button" className="btn btn-sm btn-outline-primary" onClick={addRateRow}>
                    <i className="bi bi-plus-lg me-1" /> Add row
                  </button>
                </div>
                {rateRows.length === 0 ? (
                  <p className="text-muted small mb-0">No rate rows. Click "Add row" to create one.</p>
                ) : (
                  rateRows.map((row, idx) => (
                    <div key={idx} className="border rounded p-3 mb-2">
                      <div className="row g-2">
                        <div className="col-6 col-md-3">
                          <label className="form-label small">Category</label>
                          <input className="form-control form-control-sm" value={row.vehCat || ''} onChange={(e) => updateRateField(idx, 'vehCat', e.target.value)} />
                        </div>
                        <div className="col-6 col-md-3">
                          <label className="form-label small">Start time</label>
                          <input className="form-control form-control-sm" value={row.startTime || ''} onChange={(e) => updateRateField(idx, 'startTime', e.target.value)} />
                        </div>
                        <div className="col-6 col-md-3">
                          <label className="form-label small">End time</label>
                          <input className="form-control form-control-sm" value={row.endTime || ''} onChange={(e) => updateRateField(idx, 'endTime', e.target.value)} />
                        </div>
                        <div className="col-6 col-md-3">
                          <label className="form-label small">Parking system</label>
                          <input className="form-control form-control-sm" value={row.parkingSystem || ''} onChange={(e) => updateRateField(idx, 'parkingSystem', e.target.value)} />
                        </div>
                        <div className="col-6 col-md-3">
                          <label className="form-label small">Weekday rate</label>
                          <input className="form-control form-control-sm" value={row.weekdayRate || ''} onChange={(e) => updateRateField(idx, 'weekdayRate', e.target.value)} />
                        </div>
                        <div className="col-6 col-md-3">
                          <label className="form-label small">Weekday min</label>
                          <input className="form-control form-control-sm" value={row.weekdayMin || ''} onChange={(e) => updateRateField(idx, 'weekdayMin', e.target.value)} />
                        </div>
                        <div className="col-6 col-md-3">
                          <label className="form-label small">Saturday rate</label>
                          <input className="form-control form-control-sm" value={row.satdayRate || ''} onChange={(e) => updateRateField(idx, 'satdayRate', e.target.value)} />
                        </div>
                        <div className="col-6 col-md-3">
                          <label className="form-label small">Sat min</label>
                          <input className="form-control form-control-sm" value={row.satdayMin || ''} onChange={(e) => updateRateField(idx, 'satdayMin', e.target.value)} />
                        </div>
                        <div className="col-6 col-md-3">
                          <label className="form-label small">Sun/PH rate</label>
                          <input className="form-control form-control-sm" value={row.sunPHRate || ''} onChange={(e) => updateRateField(idx, 'sunPHRate', e.target.value)} />
                        </div>
                        <div className="col-6 col-md-3">
                          <label className="form-label small">Sun/PH min</label>
                          <input className="form-control form-control-sm" value={row.sunPHMin || ''} onChange={(e) => updateRateField(idx, 'sunPHMin', e.target.value)} />
                        </div>
                        <div className="col-12">
                          <label className="form-label small">Remarks</label>
                          <input className="form-control form-control-sm" value={row.remarks || ''} onChange={(e) => updateRateField(idx, 'remarks', e.target.value)} />
                        </div>
                      </div>
                      <div className="text-end mt-2">
                        <button type="button" className="btn btn-sm btn-outline-danger" onClick={() => removeRateRow(idx)}>
                          <i className="bi bi-trash" /> Remove
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {/* LTA rate rows */}
          {source === 'LTA' && (
            <div className="card shadow-sm mb-3">
              <div className="card-body">
                <div className="d-flex justify-content-between align-items-center mb-2">
                  <h5 className="card-title mb-0">Rates</h5>
                  <button type="button" className="btn btn-sm btn-outline-primary" onClick={addRateRow}>
                    <i className="bi bi-plus-lg me-1" /> Add row
                  </button>
                </div>
                {rateRows.length === 0 ? (
                  <p className="text-muted small mb-0">No rate rows. Click "Add row" to create one.</p>
                ) : (
                  rateRows.map((row, idx) => (
                    <div key={idx} className="border rounded p-3 mb-2">
                      <div className="row g-2">
                        <div className="col-12 col-md-3">
                          <label className="form-label small">Category</label>
                          <input className="form-control form-control-sm" value={row.category || ''} onChange={(e) => updateRateField(idx, 'category', e.target.value)} />
                        </div>
                        <div className="col-12 col-md-3">
                          <label className="form-label small">Weekdays rate 1</label>
                          <input className="form-control form-control-sm" value={row.weekdays_rate_1 || ''} onChange={(e) => updateRateField(idx, 'weekdays_rate_1', e.target.value)} />
                        </div>
                        <div className="col-12 col-md-3">
                          <label className="form-label small">Weekdays rate 2</label>
                          <input className="form-control form-control-sm" value={row.weekdays_rate_2 || ''} onChange={(e) => updateRateField(idx, 'weekdays_rate_2', e.target.value)} />
                        </div>
                        <div className="col-12 col-md-3">
                          <label className="form-label small">Saturday rate</label>
                          <input className="form-control form-control-sm" value={row.saturday_rate || ''} onChange={(e) => updateRateField(idx, 'saturday_rate', e.target.value)} />
                        </div>
                        <div className="col-12 col-md-6">
                          <label className="form-label small">Sunday / PH rate</label>
                          <input className="form-control form-control-sm" value={row.sunday_publicholiday_rate || ''} onChange={(e) => updateRateField(idx, 'sunday_publicholiday_rate', e.target.value)} />
                        </div>
                      </div>
                      <div className="text-end mt-2">
                        <button type="button" className="btn btn-sm btn-outline-danger" onClick={() => removeRateRow(idx)}>
                          <i className="bi bi-trash" /> Remove
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          <div className="d-flex justify-content-end gap-2">
            <button type="button" className="btn btn-outline-secondary" onClick={() => navigate('/admin/carparks')} disabled={saving}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary" disabled={saving}>
              {saving ? 'Saving…' : 'Save Changes'}
            </button>
          </div>
        </form>
      </section>
    </>
  );
}

export default AdminSourceCarparkForm;
