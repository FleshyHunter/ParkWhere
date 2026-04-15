import { Link } from 'react-router-dom';
import { useEffect, useMemo, useState } from 'react';
import userService from '../services/userService';

const PAGE_SIZE = 24;

function formatLastUpdated(value) {
  if (!value) {
    return 'Live feed not loaded yet';
  }

  const timestamp = new Date(value);
  if (Number.isNaN(timestamp.getTime())) {
    return 'Unknown';
  }

  return timestamp.toLocaleString();
}

function formatAvailableLotValue(availableLots, totalLots) {
  if (availableLots != null) {
    return String(availableLots);
  }

  if (totalLots != null) {
    return 'Not available';
  }

  return 'N/A';
}

function formatTotalLotValue(totalLots, availableLots) {
  if (totalLots != null) {
    return String(totalLots);
  }

  if (availableLots != null) {
    return 'Unknown';
  }

  return 'N/A';
}

function formatLots(availableLots, totalLots) {
  const availableText = formatAvailableLotValue(availableLots, totalLots);
  const totalText = formatTotalLotValue(totalLots, availableLots);
  return `${availableText} / ${totalText}`;
}

function matchesSearchQuery(item, normalizedQuery) {
  if (!normalizedQuery) {
    return true;
  }

  const haystack = [item.code, item.title, item.subtitle, item.address, item.area, item.source]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();

  return haystack.includes(normalizedQuery);
}

function getAreaValue(item) {
  const value = item?.area || item?.subtitle;
  return typeof value === 'string' ? value.trim() : '';
}

function getShortTermParkingValue(item) {
  const value = item?.attributes?.shortTermParking;
  return typeof value === 'string' ? value.trim() : '';
}

function getNightParkingValue(item) {
  const value = item?.attributes?.nightParking;
  return typeof value === 'string' ? value.trim() : '';
}

function getUniqueSortedValues(values) {
  return Array.from(
    new Set(
      values.filter((value) => typeof value === 'string' && value.trim() !== ''),
    ),
  ).sort((left, right) => left.localeCompare(right));
}

function availabilityBadgeClass(item) {
  const status = item?.availabilityStatus || 'none';
  if (status === 'none' || status === 'static_only') {
    return 'text-bg-secondary';
  }

  if (status === 'live_only') {
    return 'text-bg-warning';
  }

  if (item.availableLots === 0) {
    return 'text-bg-danger';
  }

  if ((item.availableLots || 0) <= 20) {
    return 'text-bg-warning';
  }

  return 'text-bg-success';
}

function CarparksListingPage() {
  const [data, setData] = useState({ lastUpdated: null, summary: null, items: [] });
  const [query, setQuery] = useState('');
  const [sourceFilter, setSourceFilter] = useState('ALL');
  const [liveOnly, setLiveOnly] = useState(false);
  const [areaFilter, setAreaFilter] = useState('ALL');
  const [shortTermFilter, setShortTermFilter] = useState('ALL');
  const [nightParkingFilter, setNightParkingFilter] = useState('ALL');
  const [page, setPage] = useState(1);
  const [pageSearchInput, setPageSearchInput] = useState('1');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadListings = async () => {
    setLoading(true);
    setError('');

    try {
      const response = await userService.getCarparkListings();
      setData({
        lastUpdated: response?.lastUpdated || null,
        summary: response?.summary || null,
        items: Array.isArray(response?.items) ? response.items : [],
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load carpark listings.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadListings();
  }, []);

  useEffect(() => {
    setPage(1);
  }, [areaFilter, liveOnly, nightParkingFilter, query, shortTermFilter, sourceFilter]);

  const normalizedQuery = query.trim().toLowerCase();

  const baseFilteredItems = useMemo(
    () => data.items.filter((item) => {
      if (sourceFilter !== 'ALL' && item.source !== sourceFilter) {
        return false;
      }

      if (liveOnly && !item.liveDataAvailable) {
        return false;
      }

      return matchesSearchQuery(item, normalizedQuery);
    }),
    [data.items, liveOnly, normalizedQuery, sourceFilter],
  );

  const areaOptions = useMemo(
    () => getUniqueSortedValues(baseFilteredItems.map((item) => getAreaValue(item))),
    [baseFilteredItems],
  );
  const shortTermOptions = useMemo(
    () => getUniqueSortedValues(baseFilteredItems.map((item) => getShortTermParkingValue(item))),
    [baseFilteredItems],
  );
  const nightParkingOptions = useMemo(
    () => getUniqueSortedValues(baseFilteredItems.map((item) => getNightParkingValue(item))),
    [baseFilteredItems],
  );

  useEffect(() => {
    if (areaFilter !== 'ALL' && !areaOptions.includes(areaFilter)) {
      setAreaFilter('ALL');
    }
  }, [areaFilter, areaOptions]);

  useEffect(() => {
    if (shortTermFilter !== 'ALL' && !shortTermOptions.includes(shortTermFilter)) {
      setShortTermFilter('ALL');
    }
  }, [shortTermFilter, shortTermOptions]);

  useEffect(() => {
    if (nightParkingFilter !== 'ALL' && !nightParkingOptions.includes(nightParkingFilter)) {
      setNightParkingFilter('ALL');
    }
  }, [nightParkingFilter, nightParkingOptions]);

  const filteredItems = useMemo(
    () => baseFilteredItems
      .filter((item) => {
        if (areaFilter !== 'ALL' && getAreaValue(item) !== areaFilter) {
          return false;
        }

        if (shortTermFilter !== 'ALL' && getShortTermParkingValue(item) !== shortTermFilter) {
          return false;
        }

        if (nightParkingFilter !== 'ALL' && getNightParkingValue(item) !== nightParkingFilter) {
          return false;
        }

        return true;
      })
      .sort((left, right) => {
        if (left.liveDataAvailable !== right.liveDataAvailable) {
          return Number(right.liveDataAvailable) - Number(left.liveDataAvailable);
        }

        const rightAvailable = right.availableLots ?? -1;
        const leftAvailable = left.availableLots ?? -1;
        if (rightAvailable !== leftAvailable) {
          return rightAvailable - leftAvailable;
        }

        return String(left.title || '').localeCompare(String(right.title || ''));
      }),
    [areaFilter, baseFilteredItems, nightParkingFilter, shortTermFilter],
  );

  const totalPages = Math.max(1, Math.ceil(filteredItems.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const paginatedItems = filteredItems.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

  useEffect(() => {
    setPageSearchInput(String(currentPage));
  }, [currentPage]);

  const handlePageSearchSubmit = (event) => {
    event.preventDefault();
    const parsed = Number.parseInt(pageSearchInput, 10);
    if (!Number.isFinite(parsed)) {
      return;
    }

    setPage(Math.max(1, Math.min(totalPages, parsed)));
  };

  return (
    <section className="py-4">
      <div className="d-flex flex-column flex-lg-row justify-content-between align-items-start align-items-lg-center gap-3 mb-4">
        <div>
          <h1 className="mb-1">Carparks Listing</h1>
          <p className="text-muted mb-0">Browse HDB and URA carparks with their latest lots reported from the live LTA feed.</p>
        </div>
        <div className="d-flex flex-wrap gap-2 align-items-center">
          <span className="badge text-bg-light border">Updated: {formatLastUpdated(data.lastUpdated)}</span>
          <button type="button" className="btn btn-primary" onClick={loadListings} disabled={loading}>
            {loading ? 'Refreshing...' : 'Refresh Listings'}
          </button>
        </div>
      </div>

      <div className="row g-3 mb-4">
        <div className="col-12 col-md-4">
          <div className="card h-100 shadow-sm">
            <div className="card-body">
              <p className="text-muted text-uppercase small mb-2">Total carparks</p>
              <h2 className="display-6 mb-0">{data.summary?.totalItems ?? data.items.length}</h2>
            </div>
          </div>
        </div>
        <div className="col-12 col-md-4">
          <div className="card h-100 shadow-sm">
            <div className="card-body">
              <p className="text-muted text-uppercase small mb-2">HDB / URA split</p>
              <h2 className="h3 mb-0">{data.summary?.hdbItems ?? 0} / {data.summary?.uraItems ?? 0}</h2>
            </div>
          </div>
        </div>
        <div className="col-12 col-md-4">
          <div className="card h-100 shadow-sm">
            <div className="card-body">
              <p className="text-muted text-uppercase small mb-2">Live-matched records</p>
              <h2 className="display-6 mb-0">{data.summary?.liveItems ?? 0}</h2>
            </div>
          </div>
        </div>
      </div>

      <div className="card shadow-sm mb-4">
        <div className="card-body">
          <div className="row g-3 align-items-end">
            <div className="col-12 col-lg-6">
              <label className="form-label">Search</label>
              <input
                className="form-control"
                placeholder="Search by code, title, address, or area"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
              />
            </div>
            <div className="col-12 col-md-6 col-lg-3">
              <label className="form-label">Source</label>
              <select
                className="form-select"
                value={sourceFilter}
                onChange={(event) => setSourceFilter(event.target.value)}
              >
                <option value="ALL">All sources</option>
                <option value="HDB">HDB</option>
                <option value="URA">URA</option>
              </select>
            </div>
            <div className="col-12 col-md-6 col-lg-3">
              <div className="form-check form-switch mt-lg-4 pt-lg-2">
                <input
                  id="live-only-toggle"
                  className="form-check-input"
                  type="checkbox"
                  checked={liveOnly}
                  onChange={(event) => setLiveOnly(event.target.checked)}
                />
                <label className="form-check-label" htmlFor="live-only-toggle">Show only live-matched carparks</label>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="card shadow-sm mb-4">
        <div className="card-body">
          <div className="row g-3 align-items-end">
            <div className="col-12 col-lg-4">
              <label className="form-label">Area</label>
              <select
                className="form-select"
                value={areaFilter}
                onChange={(event) => setAreaFilter(event.target.value)}
              >
                <option value="ALL">All areas</option>
                {areaOptions.map((area) => (
                  <option key={area} value={area}>{area}</option>
                ))}
              </select>
            </div>
            <div className="col-12 col-md-6 col-lg-4">
              <label className="form-label">Short-term</label>
              <select
                className="form-select"
                value={shortTermFilter}
                onChange={(event) => setShortTermFilter(event.target.value)}
              >
                <option value="ALL">All short-term options</option>
                {shortTermOptions.map((value) => (
                  <option key={value} value={value}>{value}</option>
                ))}
              </select>
            </div>
            <div className="col-12 col-md-6 col-lg-4">
              <label className="form-label">Night parking</label>
              <select
                className="form-select"
                value={nightParkingFilter}
                onChange={(event) => setNightParkingFilter(event.target.value)}
              >
                <option value="ALL">All night parking options</option>
                {nightParkingOptions.map((value) => (
                  <option key={value} value={value}>{value}</option>
                ))}
              </select>
            </div>
          </div>
        </div>
      </div>

      {error && (
        <div className="alert alert-danger" role="alert">
          <strong>Error:</strong> {error}
        </div>
      )}

      <div className="card shadow-sm">
        <div className="card-body p-0">
          {loading ? (
            <div className="p-5 text-center">
              <div className="spinner-border text-primary" role="status">
                <span className="visually-hidden">Loading...</span>
              </div>
            </div>
          ) : paginatedItems.length === 0 ? (
            <div className="p-5 text-center text-muted">
              No carparks matched the current filters.
            </div>
          ) : (
            <div className="table-responsive">
              <table className="table table-hover align-middle mb-0">
                <thead className="table-light">
                  <tr>
                    <th scope="col">Carpark</th>
                    <th scope="col">Source</th>
                    <th scope="col">Area</th>
                    <th scope="col">Lots</th>
                    <th scope="col">Details</th>
                  </tr>
                </thead>
                <tbody>
                  {paginatedItems.map((item) => (
                    <tr key={`${item.source}-${item.code}`}>
                      <td>
                        <div className="fw-semibold">{item.title}</div>
                        <div className="text-muted small">{item.code}</div>
                        {item.address && <div className="text-muted small">{item.address}</div>}
                      </td>
                      <td>
                        <span className={`badge ${item.source === 'HDB' ? 'text-bg-primary' : 'text-bg-dark'}`}>
                          {item.source}
                        </span>
                      </td>
                      <td>{item.area || item.subtitle || 'Not reported'}</td>
                      <td>
                        <span className={`badge ${availabilityBadgeClass(item)}`}>
                          {formatLots(item.availableLots, item.totalLots)}
                        </span>
                      </td>
                      <td>
                        <div className="d-flex flex-column gap-2">
                          <div className="small text-muted">
                            {item.source === 'HDB' ? (
                              <>
                                <div>Short-term: {item.attributes?.shortTermParking || 'N/A'}</div>
                                <div>Night parking: {item.attributes?.nightParking || 'N/A'}</div>
                              </>
                            ) : (
                              <>
                                <div>Heavy vehicle lots: {item.attributes?.heavyVehicleLots ?? 'N/A'}</div>
                                <div>Motorcycle lots: {item.attributes?.motorcycleLots ?? 'N/A'}</div>
                              </>
                            )}
                          </div>
                          <div>
                            <Link
                              className="btn btn-sm btn-outline-primary"
                              to={`/carparks/${encodeURIComponent(item.source)}/${encodeURIComponent(item.code)}`}
                            >
                              View details
                            </Link>
                          </div>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {!loading && filteredItems.length > 0 && (
        <div className="d-flex flex-column flex-md-row justify-content-between align-items-center gap-3 mt-3">
          <p className="text-muted mb-0">
            Showing {(currentPage - 1) * PAGE_SIZE + 1} to {Math.min(currentPage * PAGE_SIZE, filteredItems.length)} of {filteredItems.length} carparks
          </p>
          <div className="d-flex flex-column flex-sm-row align-items-center gap-2">
            <form className="d-flex align-items-center gap-2" onSubmit={handlePageSearchSubmit}>
              <label className="small text-muted mb-0" htmlFor="page-search-input">Go to page</label>
              <input
                id="page-search-input"
                type="number"
                className="form-control form-control-sm"
                style={{ width: '92px' }}
                min={1}
                max={totalPages}
                value={pageSearchInput}
                onChange={(event) => setPageSearchInput(event.target.value)}
              />
              <button type="submit" className="btn btn-sm btn-outline-secondary">Go</button>
            </form>
            <div className="btn-group" role="group" aria-label="Pagination">
              <button
                type="button"
                className="btn btn-outline-secondary"
                onClick={() => setPage((value) => Math.max(1, value - 1))}
                disabled={currentPage === 1}
              >
                Previous
              </button>
              <button type="button" className="btn btn-outline-secondary" disabled>
                Page {currentPage} of {totalPages}
              </button>
              <button
                type="button"
                className="btn btn-outline-secondary"
                onClick={() => setPage((value) => Math.min(totalPages, value + 1))}
                disabled={currentPage === totalPages}
              >
                Next
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

export default CarparksListingPage;
