import { useMemo, useState } from 'react';
import userService from '../services/userService';

function CarparkPanel() {
  const [ltaData, setLtaData] = useState({ lastUpdated: null, items: [] });
  const [uraData, setUraData] = useState({ lastUpdated: null, items: [] });
  const [query, setQuery] = useState('');
  const [active, setActive] = useState('lta');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const filteredLta = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) {
      return ltaData.items;
    }

    return ltaData.items.filter((item) => {
      const area = String(item.Area || '').toLowerCase();
      const carparkNo = String(item.CarParkID || item.carparkNo || '').toLowerCase();
      return area.includes(q) || carparkNo.includes(q);
    });
  }, [ltaData.items, query]);

  const filteredUra = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) {
      return uraData.items;
    }

    return uraData.items.filter((item) => {
      const ppCode = String(item.ppCode || item.PPCode || '').toLowerCase();
      const name = String(item.development || item.name || '').toLowerCase();
      return ppCode.includes(q) || name.includes(q);
    });
  }, [uraData.items, query]);

  const loadLta = async () => {
    setLoading(true);
    setError('');
    try {
      const data = await userService.getLTALiveCarparkAvailability();
      setLtaData({
        lastUpdated: data?.lastUpdated || null,
        items: Array.isArray(data?.items) ? data.items : [],
      });
      setActive('lta');
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const loadUra = async () => {
    setLoading(true);
    setError('');
    try {
      const data = await userService.getURAParkingPlaces();
      setUraData({
        lastUpdated: data?.lastUpdated || null,
        items: Array.isArray(data?.items) ? data.items : [],
      });
      setActive('ura');
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="container py-4">
      <div className="d-flex flex-column flex-md-row justify-content-between align-items-start align-items-md-center gap-3 mb-4">
        <div>
          <h1 className="mb-1">Carpark APIs</h1>
          <p className="text-muted mb-0">Query live and static carpark datasets from server cache.</p>
        </div>
        <div className="d-flex flex-wrap gap-2">
          <button className="btn btn-primary" onClick={loadLta} disabled={loading}>
            <i className="bi bi-lightning-charge-fill me-2"></i>
            Load LTA Live
          </button>
          <button className="btn btn-outline-primary" onClick={loadUra} disabled={loading}>
            <i className="bi bi-building me-2"></i>
            Load URA Places
          </button>
        </div>
      </div>

      {error && (
        <div className="alert alert-danger" role="alert">
          <strong>Error:</strong> {error}
        </div>
      )}

      <div className="card shadow-sm mb-4">
        <div className="card-body">
          <div className="row g-3 align-items-end">
            <div className="col-12 col-lg-6">
              <label className="form-label">Search</label>
              <input
                className="form-control"
                placeholder="Search by area / code / name"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </div>
            <div className="col-12 col-lg-6 d-flex flex-wrap gap-2">
              <button
                type="button"
                className={`btn ${active === 'lta' ? 'btn-dark' : 'btn-outline-dark'}`}
                onClick={() => setActive('lta')}
              >
                LTA ({ltaData.items.length})
              </button>
              <button
                type="button"
                className={`btn ${active === 'ura' ? 'btn-dark' : 'btn-outline-dark'}`}
                onClick={() => setActive('ura')}
              >
                URA ({uraData.items.length})
              </button>
            </div>
          </div>
        </div>
      </div>

      {loading && (
        <div className="text-center py-5">
          <div className="spinner-border text-primary" role="status">
            <span className="visually-hidden">Loading...</span>
          </div>
        </div>
      )}

      {!loading && active === 'lta' && (
        <div className="card shadow-sm">
          <div className="card-header bg-white d-flex justify-content-between align-items-center">
            <strong>LTA Live Carpark Availability</strong>
            <small className="text-muted">
              Last updated: {ltaData.lastUpdated ? new Date(ltaData.lastUpdated).toLocaleString() : 'N/A'}
            </small>
          </div>
          <div className="table-responsive">
            <table className="table table-striped table-hover mb-0 align-middle">
              <thead className="table-light">
                <tr>
                  <th>Carpark</th>
                  <th>Area</th>
                  <th>Lots Available</th>
                  <th>Total Lots</th>
                  <th>Lat</th>
                  <th>Lng</th>
                </tr>
              </thead>
              <tbody>
                {filteredLta.map((item, idx) => (
                  <tr key={`${item.CarParkID || item.carparkNo || idx}-${idx}`}>
                    <td>{item.CarParkID || item.carparkNo || 'N/A'}</td>
                    <td>{item.Area || 'N/A'}</td>
                    <td>{item.AvailLots ?? item.LotsAvailable ?? 'N/A'}</td>
                    <td>{item.LotType ? `${item.LotType}` : item.TotalLots ?? 'N/A'}</td>
                    <td>{item.Latitude ?? 'N/A'}</td>
                    <td>{item.Longitude ?? 'N/A'}</td>
                  </tr>
                ))}
                {filteredLta.length === 0 && (
                  <tr>
                    <td colSpan="6" className="text-center text-muted py-4">No LTA records found.</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {!loading && active === 'ura' && (
        <div className="card shadow-sm">
          <div className="card-header bg-white d-flex justify-content-between align-items-center">
            <strong>URA Parking Places</strong>
            <small className="text-muted">
              Last updated: {uraData.lastUpdated ? new Date(uraData.lastUpdated).toLocaleString() : 'N/A'}
            </small>
          </div>
          <div className="table-responsive">
            <table className="table table-striped table-hover mb-0 align-middle">
              <thead className="table-light">
                <tr>
                  <th>PP Code</th>
                  <th>Development</th>
                  <th>Car Lots</th>
                  <th>Heavy Vehicle Lots</th>
                  <th>Motorcycle Lots</th>
                </tr>
              </thead>
              <tbody>
                {filteredUra.map((item, idx) => (
                  <tr key={`${item.ppCode || item.PPCode || idx}-${idx}`}>
                    <td>{item.ppCode || item.PPCode || 'N/A'}</td>
                    <td>{item.development || item.name || 'N/A'}</td>
                    <td>{item.noCar ?? 'N/A'}</td>
                    <td>{item.noHeavyVehicle ?? 'N/A'}</td>
                    <td>{item.noMotorcycle ?? 'N/A'}</td>
                  </tr>
                ))}
                {filteredUra.length === 0 && (
                  <tr>
                    <td colSpan="5" className="text-center text-muted py-4">No URA records found.</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

export default CarparkPanel;
