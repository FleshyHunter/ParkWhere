import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import userService from '../services/userService';
import PageHeader from '../components/PageHeader';
import BrowserTitle from '../components/BrowserTitle';
import { normalizeRates } from '../utils/carparkRates';

const ALLOWED_SOURCES = new Set(['HDB', 'URA', 'LTA']);
const STRUCTURE_BADGE_CLASS = {
  HDB: 'text-bg-primary',
  URA: 'text-bg-dark',
  LTA: 'text-bg-success',
};

function emptyRateRow() {
  return { period: '', time: '', rate: '' };
}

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

  // Universal fields
  const [displayNameOverride, setDisplayNameOverride] = useState('');
  const [adminNotes, setAdminNotes] = useState('');
  const [published, setPublished] = useState(true);
  const [inactiveReason, setInactiveReason] = useState('');

  // HDB
  const [carParkType, setCarParkType] = useState('');
  const [parkingSystem, setParkingSystem] = useState('');
  const [shortTermParking, setShortTermParking] = useState('');
  const [nightParking, setNightParking] = useState('');
  const [gantryHeight, setGantryHeight] = useState('');

  // Dropdown options sourced from existing HDB/URA records — keeps the edit
  // form consistent with the create form's dropdown style.
  const [fieldOptions, setFieldOptions] = useState({
    hdb: { carParkType: [], parkingSystem: [], shortTermParking: [], nightParking: [] },
    ura: { parkingSystem: [] },
    lta: { area: [] },
  });
  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const opts = await userService.getCustomCarparkFieldOptions();
        if (mounted && opts) setFieldOptions(opts);
      } catch {
        // Non-fatal — selects will just have empty option lists.
      }
    })();
    return () => { mounted = false; };
  }, []);
  const hdbOptions = fieldOptions.hdb || {};

  // URA
  const [development, setDevelopment] = useState('');
  const [noCar, setNoCar] = useState('');
  const [noHeavyVehicle, setNoHeavyVehicle] = useState('');
  const [noMotorcycle, setNoMotorcycle] = useState('');

  // Rate rows — same shape as the create form
  const [rateRows, setRateRows] = useState([emptyRateRow()]);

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
      setDisplayNameOverride(rec.displayNameOverride || '');
      setAdminNotes(rec.adminNotes || '');
      setPublished(rec.published !== false);
      setInactiveReason(rec.inactiveReason || '');

      setCarParkType(rec.car_park_type || '');
      setParkingSystem(rec.type_of_parking_system || '');
      setShortTermParking(rec.short_term_parking || '');
      setNightParking(rec.night_parking || '');
      setGantryHeight(rec.gantry_height ?? '');

      setDevelopment(rec.development || '');
      setNoCar(rec.noCar ?? '');
      setNoHeavyVehicle(rec.noHeavyVehicle ?? '');
      setNoMotorcycle(rec.noMotorcycle ?? '');

      const incomingRows = Array.isArray(data?.rateRows) ? data.rateRows : [];
      if (incomingRows.length > 0) {
        setRateRows(incomingRows.map((r) => ({ period: r.period || '', time: r.time || '', rate: r.rate || '' })));
      } else {
        // No admin overrides yet — derive starter rows from the public
        // details endpoint so the editor opens with exactly the rows drivers
        // see. Uses the same normalizer the public details page renders with.
        const code = source === 'HDB' ? rec.car_park_no
          : source === 'URA' ? rec.ppCode
          : source === 'LTA' ? rec.CarParkID
          : null;
        let starterRows = [];
        if (code) {
          try {
            const details = await userService.getCarparkDetails(source, code);
            starterRows = normalizeRates(details?.item || { source }, details?.rates || {});
          } catch {
            // Non-fatal — falls back to a single empty editable row below.
          }
        }
        setRateRows(starterRows.length > 0
          ? starterRows.map((r) => ({ period: r.period || '', time: r.time || '', rate: r.rate || '' }))
          : [emptyRateRow()]);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load carpark.');
    } finally {
      setLoading(false);
    }
  }, [source, id]);

  useEffect(() => { load(); }, [load]);

  const handleRateChange = (index, field, value) => {
    setRateRows((prev) => prev.map((row, i) => (i === index ? { ...row, [field]: value } : row)));
  };
  const addRateRow = () => setRateRows((prev) => [...prev, emptyRateRow()]);
  const removeRateRow = (index) => setRateRows((prev) => (prev.length === 1 ? prev : prev.filter((_, i) => i !== index)));
  const moveRateRow = (index, delta) => {
    setRateRows((prev) => {
      const target = index + delta;
      if (target < 0 || target >= prev.length) return prev;
      const next = [...prev];
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
  };

  const code = useMemo(() => extractCode(source, item), [source, item]);
  const sourceName = useMemo(() => extractSourceName(source, item), [source, item]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setNotice('');
    if (!published && !inactiveReason) {
      setError('Please pick a reason (Closed, Renovation, or Under Construction) before saving an Inactive carpark.');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        displayNameOverride: displayNameOverride.trim() || null,
        adminNotes: adminNotes.trim() || null,
        published,
        inactiveReason: published ? null : inactiveReason,
        rateRows: rateRows
          .map((row, index) => ({
            period: row.period.trim(),
            time: row.time.trim(),
            rate: row.rate.trim(),
            orderIndex: index,
          }))
          .filter((row) => row.period && row.time && row.rate),
      };

      if (source === 'HDB') {
        Object.assign(payload, {
          car_park_type: carParkType.trim() || null,
          type_of_parking_system: parkingSystem.trim() || null,
          short_term_parking: shortTermParking.trim() || null,
          night_parking: nightParking.trim() || null,
          gantry_height: gantryHeight === '' ? null : Number(gantryHeight),
        });
      } else if (source === 'URA') {
        Object.assign(payload, {
          development: development.trim() || null,
          noCar: noCar === '' ? null : noCar,
          noHeavyVehicle: noHeavyVehicle === '' ? null : noHeavyVehicle,
          noMotorcycle: noMotorcycle === '' ? null : noMotorcycle,
        });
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
        <div className="mb-3">
          <button type="button" className="btn btn-outline-secondary" onClick={() => navigate('/admin/carparks')}>
            <i className="bi bi-arrow-left me-1" /> Back
          </button>
        </div>
        <div className="alert alert-danger"><strong>Error:</strong> {error}</div>
      </section>
    );
  }

  return (
    <>
      <BrowserTitle title={`Edit ${source} · ${code}`} />
      <section className="py-4">
        <div className="mb-3">
          <button type="button" className="btn btn-outline-secondary" onClick={() => navigate('/admin/carparks')}>
            <i className="bi bi-arrow-left me-1" /> Back to Carpark Management
          </button>
        </div>

        <PageHeader
          title={`Edit ${source} Carpark`}
          subtitle={(
            <span className="d-flex align-items-center gap-2 flex-wrap">
              <span className={`badge ${STRUCTURE_BADGE_CLASS[source] || 'text-bg-secondary'}`}>{source}</span>
              <code>{code}</code>
              {sourceName && <span className="text-muted">· {sourceName}</span>}
            </span>
          )}
        />

        {error && <div className="alert alert-danger" role="alert"><strong>Error:</strong> {error}</div>}
        {notice && <div className="alert alert-success" role="alert">{notice}</div>}

        <form onSubmit={handleSubmit} className="d-flex flex-column gap-3">

          {/* Display & Status */}
          <div className="card shadow-sm">
            <div className="card-body">
              <h2 className="h6 fw-bold mb-3">Display & Status</h2>
              <div className="row g-3">
                <div className="col-12 col-md-8">
                  <label className="form-label">Display name override</label>
                  <input
                    type="text"
                    className="form-control"
                    value={displayNameOverride}
                    onChange={(e) => setDisplayNameOverride(e.target.value)}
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
                      checked={published}
                      onChange={(e) => setPublished(e.target.checked)}
                    />
                    <label className="form-check-label" htmlFor="publishedSwitch">
                      {published ? 'Active' : 'Inactive'}
                    </label>
                  </div>
                </div>
                {!published && (
                  <div className="col-12">
                    <label className="form-label">Reason <span className="text-danger">*</span></label>
                    <select
                      className="form-select"
                      value={inactiveReason}
                      onChange={(e) => setInactiveReason(e.target.value)}
                      required
                    >
                      <option value="">Select a reason…</option>
                      <option value="Closed">Closed</option>
                      <option value="Renovation">Renovation</option>
                      <option value="Under Construction">Under Construction</option>
                    </select>
                    <div className="form-text">Drivers will see this reason on the carpark badge.</div>
                  </div>
                )}
                <div className="col-12">
                  <label className="form-label">Admin notes</label>
                  <textarea
                    className="form-control"
                    rows={2}
                    value={adminNotes}
                    onChange={(e) => setAdminNotes(e.target.value)}
                    placeholder="Internal notes (not shown to public)"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* HDB Details */}
          {source === 'HDB' && (
            <div className="card shadow-sm">
              <div className="card-body">
                <h2 className="h6 fw-bold mb-3">HDB Details</h2>
                <div className="row g-3">
                  <div className="col-12 col-md-6">
                    <label className="form-label">Carpark Type</label>
                    <select className="form-select" value={carParkType} onChange={(e) => setCarParkType(e.target.value)}>
                      <option value="">— Select —</option>
                      {(hdbOptions.carParkType || []).map((v) => (
                        <option key={v} value={v}>{v}</option>
                      ))}
                    </select>
                  </div>
                  <div className="col-12 col-md-6">
                    <label className="form-label">Parking System</label>
                    <select className="form-select" value={parkingSystem} onChange={(e) => setParkingSystem(e.target.value)}>
                      <option value="">— Select —</option>
                      {(hdbOptions.parkingSystem || []).map((v) => (
                        <option key={v} value={v}>{v}</option>
                      ))}
                    </select>
                  </div>
                  <div className="col-12 col-md-6">
                    <label className="form-label">Visitor Parking</label>
                    <select className="form-select" value={shortTermParking} onChange={(e) => setShortTermParking(e.target.value)}>
                      <option value="">— Select —</option>
                      {(hdbOptions.shortTermParking || []).map((v) => (
                        <option key={v} value={v}>{v}</option>
                      ))}
                    </select>
                  </div>
                  <div className="col-12 col-md-6">
                    <label className="form-label">Night Parking</label>
                    <select className="form-select" value={nightParking} onChange={(e) => setNightParking(e.target.value)}>
                      <option value="">— Select —</option>
                      {(hdbOptions.nightParking || []).map((v) => (
                        <option key={v} value={v}>{v}</option>
                      ))}
                    </select>
                  </div>
                  <div className="col-12 col-md-6">
                    <label className="form-label">Gantry Height (m)</label>
                    <input type="number" step="0.1" min="0" className="form-control" value={gantryHeight} onChange={(e) => setGantryHeight(e.target.value)} />
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* URA Details */}
          {source === 'URA' && (
            <div className="card shadow-sm">
              <div className="card-body">
                <h2 className="h6 fw-bold mb-3">URA Details</h2>
                <div className="row g-3">
                  <div className="col-12">
                    <label className="form-label">Development</label>
                    <input type="text" className="form-control" value={development} onChange={(e) => setDevelopment(e.target.value)} />
                  </div>
                  <div className="col-12 col-md-4">
                    <label className="form-label">Car lots</label>
                    <input type="number" className="form-control" value={noCar} onChange={(e) => setNoCar(e.target.value)} />
                  </div>
                  <div className="col-12 col-md-4">
                    <label className="form-label">Heavy vehicle lots</label>
                    <input type="number" className="form-control" value={noHeavyVehicle} onChange={(e) => setNoHeavyVehicle(e.target.value)} />
                  </div>
                  <div className="col-12 col-md-4">
                    <label className="form-label">Motorcycle lots</label>
                    <input type="number" className="form-control" value={noMotorcycle} onChange={(e) => setNoMotorcycle(e.target.value)} />
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Parking rates — identical UI to the Create Carpark form */}
          <div className="card shadow-sm">
            <div className="card-body">
              <div className="d-flex justify-content-between align-items-center mb-3">
                <h2 className="h6 fw-bold mb-0">Parking rates</h2>
                <button type="button" className="btn btn-sm btn-outline-primary" onClick={addRateRow}>
                  <i className="bi bi-plus-circle me-1" /> Add rate row
                </button>
              </div>
              <p className="text-muted small mb-3">
                Use <em>Period</em> for the day label, <em>Time</em> for the window, and
                <em> Rate</em> for the amount text. Reorder with the arrow buttons.
                {source === 'LTA' && ' Filling these will override the LTA-published rate rows on the public details page.'}
                {source === 'URA' && ' Filling these will override the URA-published rate rows on the public details page.'}
                {source === 'HDB' && ' Filling these will override the default HDB rate text on the public details page.'}
              </p>
              {rateRows.map((row, index) => (
                <div className="row g-2 align-items-end mb-2" key={`rate-row-${index}`}>
                  <div className="col-12 col-md-3">
                    <label className="form-label small">Period</label>
                    <input type="text" className="form-control form-control-sm"
                      value={row.period}
                      onChange={(e) => handleRateChange(index, 'period', e.target.value)}
                      placeholder="Weekdays" />
                  </div>
                  <div className="col-12 col-md-3">
                    <label className="form-label small">Time</label>
                    <input type="text" className="form-control form-control-sm"
                      value={row.time}
                      onChange={(e) => handleRateChange(index, 'time', e.target.value)}
                      placeholder="7am - 5pm" />
                  </div>
                  <div className="col-12 col-md-4">
                    <label className="form-label small">Rate</label>
                    <input type="text" className="form-control form-control-sm"
                      value={row.rate}
                      onChange={(e) => handleRateChange(index, 'rate', e.target.value)}
                      placeholder="$1.20 per 30 min" />
                  </div>
                  <div className="col-12 col-md-2">
                    <div className="btn-group btn-group-sm w-100" role="group">
                      <button
                        type="button"
                        className="btn btn-outline-secondary"
                        onClick={() => moveRateRow(index, -1)}
                        disabled={index === 0}
                        aria-label="Move row up"
                      >
                        <i className="bi bi-arrow-up" />
                      </button>
                      <button
                        type="button"
                        className="btn btn-outline-secondary"
                        onClick={() => moveRateRow(index, 1)}
                        disabled={index === rateRows.length - 1}
                        aria-label="Move row down"
                      >
                        <i className="bi bi-arrow-down" />
                      </button>
                      <button
                        type="button"
                        className="btn btn-outline-danger"
                        onClick={() => removeRateRow(index)}
                        disabled={rateRows.length === 1}
                        aria-label="Remove rate row"
                      >
                        <i className="bi bi-trash" />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>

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
