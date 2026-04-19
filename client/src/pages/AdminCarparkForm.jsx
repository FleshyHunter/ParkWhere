import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import userService from '../services/userService';
import PageHeader from '../components/PageHeader';
import BrowserTitle from '../components/BrowserTitle';

const EMPTY_FORM = {
  carparkStructure: 'HDB',
  name: '',
  address: '',
  postalCode: '',
  area: '',
  latitude: '',
  longitude: '',
  totalCarLots: '',
  totalMotorcycleLots: '',
  totalHeavyCarLots: '',
  carParkType: '',
  parkingSystem: '',
  shortTermParking: '',
  nightParking: '',
  freeParking: '',
  gantryHeight: '',
  published: true,
  inactiveReason: '',
};

function emptyRateRow() {
  return { period: '', time: '', rate: '' };
}

function toNumberOrUndefined(value) {
  if (value === null || value === undefined || value === '') return undefined;
  const n = Number(value);
  return Number.isFinite(n) ? n : undefined;
}

function stripPostalSuffix(address) {
  return String(address || '')
    .replace(/\s*,?\s*SINGAPORE\s+\d{6}\s*$/i, '')
    .replace(/\s*,?\s*\d{6}\s*$/, '')
    .trim();
}

// OneMap SG's public search endpoint. First try the postal code verbatim;
// if that returns no building, fall back to a text search over the raw term
// so admins aren't stuck when OneMap's postal index lags.
async function onemapSearch(searchVal) {
  const trimmed = String(searchVal || '').trim();
  if (!trimmed) throw new Error('Enter a search value.');
  const url = `https://www.onemap.gov.sg/api/common/elastic/search?searchVal=${encodeURIComponent(trimmed)}&returnGeom=Y&getAddrDetails=Y&pageNum=1`;
  const response = await fetch(url);
  if (!response.ok) throw new Error(`OneMap lookup failed (${response.status}).`);
  const payload = await response.json();
  return Array.isArray(payload?.results) ? payload.results : [];
}

async function lookupPostalCode(postalCode, fallbackText) {
  const postal = String(postalCode || '').trim();
  if (!/^\d{6}$/.test(postal)) {
    throw new Error('Enter a 6-digit Singapore postal code.');
  }

  let results = await onemapSearch(postal);
  if (results.length === 0 && fallbackText && fallbackText.trim()) {
    results = await onemapSearch(fallbackText.trim());
  }
  if (results.length === 0) {
    throw new Error('No building found for that postal code or address.');
  }

  const first = results[0];
  const latitude = Number(first.LATITUDE);
  const longitude = Number(first.LONGITUDE);
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
    throw new Error('OneMap returned no coordinates for that search.');
  }

  const rawAddress = first.ADDRESS || first.SEARCHVAL || '';
  const address = stripPostalSuffix(rawAddress) || null;
  return { latitude, longitude, address };
}

function AdminCarparkForm() {
  const { id } = useParams();
  const navigate = useNavigate();
  const isEdit = Boolean(id);

  const [form, setForm] = useState(EMPTY_FORM);
  const [rateRows, setRateRows] = useState([emptyRateRow()]);
  const [loading, setLoading] = useState(isEdit);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [successMessage, setSuccessMessage] = useState('');

  const [fieldOptions, setFieldOptions] = useState({
    hdb: { carParkType: [], parkingSystem: [], shortTermParking: [], nightParking: [] },
    ura: { parkingSystem: [] },
    lta: { area: [] },
  });

  const [postalLookup, setPostalLookup] = useState({ loading: false, error: '', message: '' });
  const [duplicates, setDuplicates] = useState({ candidates: [], acknowledged: false });
  const [showPreview, setShowPreview] = useState(false);

  // Track whether the form has been modified vs. its initial snapshot so we
  // can warn on navigate-away. Snapshot is captured after the initial load.
  const [dirty, setDirty] = useState(false);
  const initialSnapshotRef = useRef(null);

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const opts = await userService.getCustomCarparkFieldOptions();
        if (mounted && opts) setFieldOptions(opts);
      } catch {
        // Non-fatal — datalists end up empty.
      }
    })();
    return () => { mounted = false; };
  }, []);

  useEffect(() => {
    if (!isEdit) {
      initialSnapshotRef.current = JSON.stringify({ form: EMPTY_FORM, rateRows: [emptyRateRow()] });
      return undefined;
    }
    let mounted = true;
    (async () => {
      try {
        const data = await userService.getCustomCarparkById(id);
        if (!mounted) return;
        const item = data?.item || {};
        const loadedForm = {
          carparkStructure: item.carparkStructure || 'HDB',
          name: item.name && item.name !== item.address ? item.name : '',
          address: item.address || '',
          postalCode: item.postalCode || '',
          area: item.area || '',
          latitude: item.latitude ?? '',
          longitude: item.longitude ?? '',
          totalCarLots: item.totalCarLots ?? '',
          totalMotorcycleLots: item.totalMotorcycleLots ?? '',
          totalHeavyCarLots: item.totalHeavyCarLots ?? '',
          carParkType: item.carParkType || '',
          parkingSystem: item.parkingSystem || '',
          shortTermParking: item.shortTermParking || '',
          nightParking: item.nightParking || '',
          freeParking: item.freeParking || '',
          gantryHeight: item.gantryHeight ?? '',
          published: item.published !== false,
          inactiveReason: item.inactiveReason || '',
        };
        setForm(loadedForm);
        const rows = Array.isArray(data?.rateRows) ? data.rateRows : [];
        const loadedRateRows = rows.length > 0
          ? rows.map((r) => ({ period: r.period || '', time: r.time || '', rate: r.rate || '' }))
          : [emptyRateRow()];
        setRateRows(loadedRateRows);
        initialSnapshotRef.current = JSON.stringify({ form: loadedForm, rateRows: loadedRateRows });
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to load carpark.');
      } finally {
        if (mounted) setLoading(false);
      }
    })();
    return () => { mounted = false; };
  }, [id, isEdit]);

  // Recompute dirty flag whenever form or rateRows change vs. initial snapshot.
  useEffect(() => {
    if (initialSnapshotRef.current == null) return;
    const current = JSON.stringify({ form, rateRows });
    setDirty(current !== initialSnapshotRef.current);
  }, [form, rateRows]);

  // Native tab-close / refresh warning while dirty. The in-app navigation
  // guard (useBlocker) was removed because it requires a data router
  // (createBrowserRouter); the app uses the declarative <BrowserRouter>, so
  // useBlocker throws and blanks the page. Relying on beforeunload + the
  // explicit Cancel button is the pragmatic fallback.
  useEffect(() => {
    const handler = (e) => {
      if (!dirty) return undefined;
      e.preventDefault();
      e.returnValue = '';
      return '';
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [dirty]);

  const handleFieldChange = (key, value) => {
    setForm((prev) => {
      const next = { ...prev, [key]: value };
      if (key === 'carparkStructure' && value !== prev.carparkStructure) {
        next.carParkType = '';
        next.parkingSystem = '';
        next.shortTermParking = '';
        next.nightParking = '';
        next.freeParking = '';
        next.gantryHeight = '';
        next.area = '';
      }
      return next;
    });
  };

  const handleRateChange = (index, key, value) => {
    setRateRows((prev) => prev.map((row, i) => (i === index ? { ...row, [key]: value } : row)));
  };

  const addRateRow = () => setRateRows((prev) => [...prev, emptyRateRow()]);
  const removeRateRow = (index) => {
    setRateRows((prev) => (prev.length <= 1 ? [emptyRateRow()] : prev.filter((_, i) => i !== index)));
  };
  const moveRateRow = (index, delta) => {
    setRateRows((prev) => {
      const target = index + delta;
      if (target < 0 || target >= prev.length) return prev;
      const next = [...prev];
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
  };

  const handlePostalLookup = async () => {
    setPostalLookup({ loading: true, error: '', message: '' });
    try {
      const { latitude, longitude, address } = await lookupPostalCode(form.postalCode, form.address);
      setForm((prev) => ({
        ...prev,
        latitude,
        longitude,
        address: address || prev.address,
      }));
      setPostalLookup({ loading: false, error: '', message: address ? `Found: ${address}` : 'Coordinates filled.' });
    } catch (err) {
      setPostalLookup({ loading: false, error: err instanceof Error ? err.message : 'Lookup failed.', message: '' });
    }
  };

  // --- Live duplicate check (debounced) ---------------------------------
  useEffect(() => {
    if (!form.address || form.address.trim().length < 3) {
      setDuplicates({ candidates: [], acknowledged: false });
      return undefined;
    }
    const handle = window.setTimeout(async () => {
      try {
        const data = await userService.checkCustomCarparkDuplicate({
          address: form.address,
          name: form.name,
        });
        const candidates = Array.isArray(data?.candidates) ? data.candidates : [];
        setDuplicates((prev) => ({
          candidates,
          acknowledged: candidates.length === 0 ? true : prev.acknowledged,
        }));
      } catch {
        // Non-fatal — server will block on submit if needed.
      }
    }, 400);
    return () => window.clearTimeout(handle);
  }, [form.address, form.name]);

  // --- Leaflet map preview -----------------------------------------------
  const mapContainerRef = useRef(null);
  const mapRef = useRef(null);
  const markerRef = useRef(null);
  const lat = Number(form.latitude);
  const lng = Number(form.longitude);
  const coordsValid = Number.isFinite(lat) && Number.isFinite(lng);

  useEffect(() => {
    if (!coordsValid || !mapContainerRef.current) return undefined;
    if (!mapRef.current) {
      mapRef.current = L.map(mapContainerRef.current, { zoomControl: true }).setView([lat, lng], 17);
      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '&copy; OpenStreetMap contributors',
      }).addTo(mapRef.current);
    }
    if (markerRef.current) {
      markerRef.current.setLatLng([lat, lng]);
    } else {
      markerRef.current = L.marker([lat, lng]).addTo(mapRef.current);
    }
    mapRef.current.setView([lat, lng], 17);
    return undefined;
  }, [coordsValid, lat, lng]);

  useEffect(() => () => {
    if (mapRef.current) {
      mapRef.current.remove();
      mapRef.current = null;
      markerRef.current = null;
    }
  }, []);

  const validateDetails = () => {
    const missing = [];
    if (!form.address.trim()) missing.push('Address');
    if (!form.carparkStructure) missing.push('Carpark Structure');

    if (form.carparkStructure === 'HDB') {
      if (!form.carParkType.trim()) missing.push('Carpark Type');
      if (!form.parkingSystem.trim()) missing.push('Parking System');
      if (!form.shortTermParking.trim()) missing.push('Visitor Parking');
      if (!form.nightParking.trim()) missing.push('Night Parking');
      const gantry = Number(form.gantryHeight);
      if (!Number.isFinite(gantry) || gantry <= 0) missing.push('Gantry Height');
    } else if (form.carparkStructure === 'URA') {
      if (!form.parkingSystem.trim()) missing.push('Parking System');
    } else if (form.carparkStructure === 'LTA') {
      if (!form.area.trim()) missing.push('Location Area');
    }
    return missing;
  };

  const buildPayload = (overrideDuplicates = false) => ({
    carparkStructure: form.carparkStructure,
    name: form.name.trim() || null,
    address: form.address.trim(),
    postalCode: form.postalCode.trim() || null,
    area: form.area.trim() || null,
    latitude: toNumberOrUndefined(form.latitude) ?? null,
    longitude: toNumberOrUndefined(form.longitude) ?? null,
    totalCarLots: toNumberOrUndefined(form.totalCarLots) ?? null,
    totalMotorcycleLots: toNumberOrUndefined(form.totalMotorcycleLots) ?? null,
    totalHeavyCarLots: toNumberOrUndefined(form.totalHeavyCarLots) ?? null,
    carParkType: form.carParkType.trim() || null,
    parkingSystem: form.parkingSystem.trim() || null,
    shortTermParking: form.shortTermParking.trim() || null,
    nightParking: form.nightParking.trim() || null,
    freeParking: form.freeParking.trim() || null,
    gantryHeight: toNumberOrUndefined(form.gantryHeight) ?? null,
    published: Boolean(form.published),
    inactiveReason: form.published ? null : (form.inactiveReason || null),
    overrideDuplicates,
    rateRows: rateRows
      .map((row, index) => ({
        period: row.period.trim(),
        time: row.time.trim(),
        rate: row.rate.trim(),
        orderIndex: index,
      }))
      .filter((row) => row.period && row.time && row.rate),
  });

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSuccessMessage('');

    const missingFields = validateDetails();
    if (missingFields.length > 0) {
      setError(`Please fill the required field${missingFields.length > 1 ? 's' : ''}: ${missingFields.join(', ')}.`);
      return;
    }

    if (!isEdit && duplicates.candidates.length > 0 && !duplicates.acknowledged) {
      setError('Potential duplicates detected. Review the list above and tick "Create anyway" to proceed.');
      return;
    }

    setSubmitting(true);
    try {
      const payload = buildPayload(Boolean(duplicates.acknowledged));
      if (isEdit) {
        await userService.updateCustomCarpark(id, payload);
        setSuccessMessage('Carpark updated.');
      } else {
        await userService.createCustomCarpark(payload);
        setSuccessMessage('Carpark created.');
      }
      // Clear dirty flag so the navigation guard doesn't fire.
      initialSnapshotRef.current = JSON.stringify({ form, rateRows });
      setDirty(false);
      navigate('/admin/carparks');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save carpark.');
    } finally {
      setSubmitting(false);
    }
  };

  const structure = form.carparkStructure;
  const hdbOptions = fieldOptions.hdb || {};
  const uraOptions = fieldOptions.ura || {};

  // --- Preview snapshot of what the public details page would show -------
  const previewFacilityRows = useMemo(() => {
    const rows = [];
    const push = (label, value) => {
      if (value === null || value === undefined || String(value).trim() === '') return;
      rows.push({ label, value });
    };
    if (structure === 'HDB') {
      push('Carpark Type', form.carParkType);
      push('Parking System', form.parkingSystem);
      push('Visitor Parking', form.shortTermParking);
      push('Night Parking', form.nightParking);
      push('Free Parking', form.freeParking);
      const gantry = Number(form.gantryHeight);
      if (Number.isFinite(gantry) && gantry > 0) push('Gantry Height', `${gantry.toFixed(1)} m`);
    } else if (structure === 'URA') {
      push('Parking System', form.parkingSystem);
    } else if (structure === 'LTA') {
      push('Location Area', form.area);
    }
    return rows;
  }, [structure, form]);

  if (loading) {
    return (
      <section className="py-4 text-center">
        <div className="spinner-border text-primary" role="status">
          <span className="visually-hidden">Loading…</span>
        </div>
      </section>
    );
  }

  return (
    <>
      <BrowserTitle title={isEdit ? 'Edit Carpark' : 'Add Carpark'} />
      <section className="py-4">
        <div className="mb-3">
          <Link to="/admin/carparks" className="btn btn-outline-secondary">
            <i className="bi bi-arrow-left me-1" /> Back to Carpark Management
          </Link>
        </div>
        <PageHeader title={isEdit ? 'Edit Carpark' : 'Add Carpark'} />

        {error && (
          <div className="alert alert-danger" role="alert">
            <strong>Error:</strong> {error}
          </div>
        )}
        {successMessage && (
          <div className="alert alert-success" role="alert">{successMessage}</div>
        )}

        {!isEdit && duplicates.candidates.length > 0 && (
          <div className="alert alert-warning" role="alert">
            <div className="fw-semibold mb-2">
              <i className="bi bi-exclamation-triangle me-2" />
              Possible duplicate — these existing carparks look similar:
            </div>
            <ul className="mb-2 small">
              {duplicates.candidates.slice(0, 6).map((c, i) => (
                <li key={`${c.source}-${c.code}-${i}`}>
                  <span className="badge text-bg-secondary me-1">{c.source}</span>
                  <code className="me-1">{c.code}</code>
                  {c.label && <span>{c.label}</span>}
                </li>
              ))}
            </ul>
            <div className="form-check">
              <input
                type="checkbox"
                className="form-check-input"
                id="ack-duplicates"
                checked={duplicates.acknowledged}
                onChange={(e) => setDuplicates((prev) => ({ ...prev, acknowledged: e.target.checked }))}
              />
              <label className="form-check-label small" htmlFor="ack-duplicates">
                I&rsquo;ve reviewed the list and want to create this carpark anyway.
              </label>
            </div>
          </div>
        )}

        <form onSubmit={handleSubmit} className="d-flex flex-column gap-3">
          <div className="card shadow-sm">
            <div className="card-body">
              <h2 className="h6 fw-bold mb-3">Basic information</h2>
              <div className="row g-3">
                <div className="col-12 col-md-4">
                  <label className="form-label">
                    Carpark Structure <span className="text-danger">*</span>
                  </label>
                  <select
                    className="form-select"
                    value={form.carparkStructure}
                    onChange={(e) => handleFieldChange('carparkStructure', e.target.value)}
                    required
                  >
                    <option value="HDB">HDB</option>
                    <option value="URA">URA</option>
                    <option value="LTA">LTA</option>
                  </select>
                  <div className="form-text">
                    Changes which Details fields appear below. Switching structure resets those fields.
                  </div>
                </div>

                <div className="col-12 col-md-8">
                  <label className="form-label">Name</label>
                  <input
                    type="text"
                    className="form-control"
                    value={form.name}
                    onChange={(e) => handleFieldChange('name', e.target.value)}
                    placeholder="Optional — defaults to the address if blank (e.g. Junction 8 Carpark)"
                  />
                </div>

                <div className="col-12">
                  <label className="form-label">
                    Address <span className="text-danger">*</span>
                  </label>
                  <input
                    type="text"
                    className="form-control"
                    value={form.address}
                    onChange={(e) => handleFieldChange('address', e.target.value)}
                    placeholder="e.g. 9 Bishan Pl"
                    required
                  />
                </div>

                <div className="col-12 col-md-5">
                  <label className="form-label">Postal Code</label>
                  <div className="input-group">
                    <input
                      type="text"
                      inputMode="numeric"
                      pattern="\d{6}"
                      maxLength={6}
                      className="form-control"
                      value={form.postalCode}
                      onChange={(e) => handleFieldChange('postalCode', e.target.value.replace(/\D/g, ''))}
                      placeholder="6-digit postal code"
                    />
                    <button
                      type="button"
                      className="btn btn-outline-primary"
                      onClick={handlePostalLookup}
                      disabled={postalLookup.loading || !form.postalCode}
                    >
                      {postalLookup.loading ? 'Looking up…' : 'Lookup'}
                    </button>
                  </div>
                  {postalLookup.error && (
                    <div className="form-text text-danger">{postalLookup.error}</div>
                  )}
                  {postalLookup.message && !postalLookup.error && (
                    <div className="form-text text-success">{postalLookup.message}</div>
                  )}
                  {!postalLookup.error && !postalLookup.message && (
                    <div className="form-text">
                      Fills coordinates via OneMap SG. Falls back to address text if the postal isn&rsquo;t found.
                    </div>
                  )}
                </div>

                <div className="col-6 col-md-3">
                  <label className="form-label">Latitude</label>
                  <input
                    type="number"
                    step="any"
                    className="form-control"
                    value={form.latitude}
                    onChange={(e) => handleFieldChange('latitude', e.target.value)}
                    placeholder="1.3521"
                  />
                </div>
                <div className="col-6 col-md-4">
                  <label className="form-label">Longitude</label>
                  <input
                    type="number"
                    step="any"
                    className="form-control"
                    value={form.longitude}
                    onChange={(e) => handleFieldChange('longitude', e.target.value)}
                    placeholder="103.8198"
                  />
                </div>

                {coordsValid && (
                  <div className="col-12">
                    <label className="form-label small text-muted">
                      Map preview (drag the map to verify the pin is on the right building)
                    </label>
                    <div
                      ref={mapContainerRef}
                      style={{ height: 240, borderRadius: 8, overflow: 'hidden' }}
                      className="border"
                    />
                  </div>
                )}
              </div>
            </div>
          </div>

          <div className="card shadow-sm">
            <div className="card-body">
              <h2 className="h6 fw-bold mb-3">Lot totals</h2>
              <p className="text-muted small mb-3">
                Only capacity totals — live availability requires an API feed.
              </p>
              <div className="row g-3">
                <div className="col-12 col-md-4">
                  <label className="form-label">Total car lots</label>
                  <input type="number" min="0" className="form-control"
                    value={form.totalCarLots}
                    onChange={(e) => handleFieldChange('totalCarLots', e.target.value)} />
                </div>
                <div className="col-12 col-md-4">
                  <label className="form-label">Total motorcycle lots</label>
                  <input type="number" min="0" className="form-control"
                    value={form.totalMotorcycleLots}
                    onChange={(e) => handleFieldChange('totalMotorcycleLots', e.target.value)} />
                </div>
                <div className="col-12 col-md-4">
                  <label className="form-label">Total heavy lots</label>
                  <input type="number" min="0" className="form-control"
                    value={form.totalHeavyCarLots}
                    onChange={(e) => handleFieldChange('totalHeavyCarLots', e.target.value)} />
                </div>
              </div>
            </div>
          </div>

          <div className="card shadow-sm">
            <div className="card-body">
              <h2 className="h6 fw-bold mb-3">Details</h2>
              {structure === 'HDB' && (
                <div className="row g-3">
                  <div className="col-12 col-md-6">
                    <label className="form-label">Carpark Type <span className="text-danger">*</span></label>
                    <select className="form-select" value={form.carParkType}
                      onChange={(e) => handleFieldChange('carParkType', e.target.value)}>
                      <option value="">— Select —</option>
                      {(hdbOptions.carParkType || []).map((v) => <option key={v} value={v}>{v}</option>)}
                    </select>
                  </div>
                  <div className="col-12 col-md-6">
                    <label className="form-label">Parking System <span className="text-danger">*</span></label>
                    <select className="form-select" value={form.parkingSystem}
                      onChange={(e) => handleFieldChange('parkingSystem', e.target.value)}>
                      <option value="">— Select —</option>
                      {(hdbOptions.parkingSystem || []).map((v) => <option key={v} value={v}>{v}</option>)}
                    </select>
                  </div>
                  <div className="col-12 col-md-6">
                    <label className="form-label">Visitor Parking <span className="text-danger">*</span></label>
                    <select className="form-select" value={form.shortTermParking}
                      onChange={(e) => handleFieldChange('shortTermParking', e.target.value)}>
                      <option value="">— Select —</option>
                      {(hdbOptions.shortTermParking || []).map((v) => <option key={v} value={v}>{v}</option>)}
                    </select>
                  </div>
                  <div className="col-12 col-md-6">
                    <label className="form-label">Night Parking <span className="text-danger">*</span></label>
                    <select className="form-select" value={form.nightParking}
                      onChange={(e) => handleFieldChange('nightParking', e.target.value)}>
                      <option value="">— Select —</option>
                      {(hdbOptions.nightParking || []).map((v) => <option key={v} value={v}>{v}</option>)}
                    </select>
                  </div>
                  <div className="col-12 col-md-6">
                    <label className="form-label">Gantry Height (m) <span className="text-danger">*</span></label>
                    <input type="number" step="0.1" min="0" className="form-control"
                      value={form.gantryHeight}
                      onChange={(e) => handleFieldChange('gantryHeight', e.target.value)}
                      placeholder="e.g. 2.1" />
                  </div>
                </div>
              )}

              {structure === 'URA' && (
                <div className="row g-3">
                  <div className="col-12 col-md-6">
                    <label className="form-label">Parking System <span className="text-danger">*</span></label>
                    <select className="form-select" value={form.parkingSystem}
                      onChange={(e) => handleFieldChange('parkingSystem', e.target.value)}>
                      <option value="">— Select —</option>
                      {(uraOptions.parkingSystem || []).map((v) => <option key={v} value={v}>{v}</option>)}
                    </select>
                  </div>
                </div>
              )}

              {structure === 'LTA' && (
                <div className="row g-3">
                  <div className="col-12 col-md-6">
                    <label className="form-label">Location Area <span className="text-danger">*</span></label>
                    <input
                      type="text"
                      className="form-control"
                      value={form.area}
                      onChange={(e) => handleFieldChange('area', e.target.value)}
                      placeholder="e.g. Marina, Orchard, Jurong Lake District"
                    />
                  </div>
                </div>
              )}
            </div>
          </div>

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

          <div className="card shadow-sm">
            <div className="card-body">
              <h2 className="h6 fw-bold mb-3">Status</h2>
              <div className="form-check form-switch">
                <input
                  type="checkbox"
                  className="form-check-input"
                  id="published-toggle"
                  checked={form.published}
                  onChange={(e) => handleFieldChange('published', e.target.checked)}
                />
                <label className="form-check-label" htmlFor="published-toggle">
                  {form.published ? 'Active' : 'Inactive'}
                </label>
              </div>
              <div className="form-text mb-3">
                Active carparks render normally. Inactive carparks still appear publicly but with a reason badge so drivers know why.
              </div>
              {!form.published && (
                <div>
                  <label className="form-label">Reason <span className="text-danger">*</span></label>
                  <select
                    className="form-select"
                    value={form.inactiveReason}
                    onChange={(e) => handleFieldChange('inactiveReason', e.target.value)}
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
            </div>
          </div>

          {/* Preview */}
          <div className="card shadow-sm">
            <div className="card-body">
              <div className="d-flex justify-content-between align-items-center mb-2">
                <h2 className="h6 fw-bold mb-0">Public details preview</h2>
                <button
                  type="button"
                  className="btn btn-sm btn-outline-secondary"
                  onClick={() => setShowPreview((v) => !v)}
                >
                  {showPreview ? 'Hide preview' : 'Show preview'}
                </button>
              </div>
              {showPreview && (
                <div className="border rounded p-3 bg-white">
                  <h3 className="h5 fw-bold mb-1">
                    {form.name.trim() || form.address.trim() || '— untitled —'}
                  </h3>
                  {form.address.trim() && form.address.trim() !== form.name.trim() && (
                    <p className="text-muted mb-2">{form.address}</p>
                  )}

                  <h4 className="h6 mt-3">Details</h4>
                  {previewFacilityRows.length === 0 ? (
                    <p className="text-muted small mb-2">No details filled yet.</p>
                  ) : (
                    <dl className="row mb-2 small">
                      {previewFacilityRows.map((r) => (
                        <span key={r.label} className="d-contents">
                          <dt className="col-sm-4 text-muted fw-normal">{r.label}</dt>
                          <dd className="col-sm-8 mb-1">{r.value}</dd>
                        </span>
                      ))}
                    </dl>
                  )}

                  <h4 className="h6 mt-3">Parking rates</h4>
                  {rateRows.every((r) => !r.period && !r.time && !r.rate) ? (
                    <p className="text-muted small mb-0">No rate rows.</p>
                  ) : (
                    <table className="table table-sm mb-0">
                      <thead className="table-light">
                        <tr>
                          <th>Period</th><th>Time</th><th>Rate</th>
                        </tr>
                      </thead>
                      <tbody>
                        {rateRows.filter((r) => r.period || r.time || r.rate).map((r, i) => (
                          <tr key={`preview-${i}`}>
                            <td>{r.period || '—'}</td>
                            <td>{r.time || '—'}</td>
                            <td style={{ whiteSpace: 'pre-line' }}>{r.rate || '—'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>
              )}
            </div>
          </div>

          <div className="d-flex gap-2 justify-content-end">
            <Link to="/admin/carparks" className="btn btn-outline-secondary">Cancel</Link>
            <button type="submit" className="btn btn-success" disabled={submitting}>
              {submitting ? 'Saving…' : (isEdit ? 'Save changes' : 'Create carpark')}
            </button>
          </div>
        </form>
      </section>
    </>
  );
}

export default AdminCarparkForm;
