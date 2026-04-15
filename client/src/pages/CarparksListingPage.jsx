import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useEffect, useMemo, useRef, useState } from 'react';
import userService from '../services/userService';
import PageHeader from '../components/PageHeader';

const PAGE_SIZE = 24;
const LOT_TYPE_OPTIONS = ['car', 'motorcycle', 'heavy'];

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

function getAvailableLotsByType(item, lotType) {
  if (lotType === 'motorcycle') {
    return item?.availableMotorcycleLots ?? null;
  }

  if (lotType === 'heavy') {
    return item?.availableHeavyCarLots ?? null;
  }

  return item?.availableCarLots ?? item?.availableLots ?? null;
}

function getAvailabilityStatusByType(item, lotType) {
  if (lotType === 'motorcycle') {
    return item?.lotAvailabilityStatus?.motorcycle || 'none';
  }

  if (lotType === 'heavy') {
    return item?.lotAvailabilityStatus?.heavy || 'none';
  }

  return item?.availabilityStatus || item?.lotAvailabilityStatus?.car || 'none';
}

function formatAvailableLotsForList(item, lotType) {
  const availableLots = getAvailableLotsByType(item, lotType);
  if (availableLots == null) {
    return '-';
  }

  return String(availableLots);
}

function availabilityBadgeClass(item, lotType) {
  const status = getAvailabilityStatusByType(item, lotType);
  const selectedAvailableLots = getAvailableLotsByType(item, lotType);

  if (typeof selectedAvailableLots === 'number' && selectedAvailableLots > 20) {
    return 'text-bg-success';
  }

  if (status === 'none' || status === 'static_only') {
    return 'text-bg-secondary';
  }

  if (status === 'live_only') {
    return 'text-bg-warning';
  }

  if (selectedAvailableLots === 0) {
    return 'text-bg-danger';
  }

  if ((selectedAvailableLots || 0) <= 20) {
    return 'text-bg-warning';
  }

  return 'text-bg-success';
}

function CarparksListingPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const previousFiltersRef = useRef(null);
  const initialStateFromQuery = useMemo(() => {
    const params = new URLSearchParams(location.search);
    const parsedPage = Number.parseInt(params.get('page') || '', 10);
    const parsedSource = params.get('source');
    const parsedLotType = params.get('lotType');
    return {
      query: params.get('q') || '',
      sourceFilter: parsedSource === 'HDB' || parsedSource === 'URA' ? parsedSource : 'ALL',
      liveOnly: params.get('live') === '1',
      areaFilter: params.get('area') || 'ALL',
      shortTermFilter: params.get('shortTerm') || 'ALL',
      nightParkingFilter: params.get('nightParking') || 'ALL',
      lotType: LOT_TYPE_OPTIONS.includes(parsedLotType) ? parsedLotType : 'car',
      page: Number.isInteger(parsedPage) && parsedPage > 0 ? parsedPage : 1,
    };
  }, [location.search]);
  const [data, setData] = useState({ lastUpdated: null, summary: null, items: [] });
  const [query, setQuery] = useState(() => initialStateFromQuery.query);
  const [sourceFilter, setSourceFilter] = useState(() => initialStateFromQuery.sourceFilter);
  const [liveOnly, setLiveOnly] = useState(() => initialStateFromQuery.liveOnly);
  const [areaFilter, setAreaFilter] = useState(() => initialStateFromQuery.areaFilter);
  const [shortTermFilter, setShortTermFilter] = useState(() => initialStateFromQuery.shortTermFilter);
  const [nightParkingFilter, setNightParkingFilter] = useState(() => initialStateFromQuery.nightParkingFilter);
  const [lotType, setLotType] = useState(() => initialStateFromQuery.lotType);
  const [page, setPage] = useState(() => initialStateFromQuery.page);
  const [pageSearchInput, setPageSearchInput] = useState(() => String(initialStateFromQuery.page));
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
    const nextFilters = {
      query,
      sourceFilter,
      liveOnly,
      areaFilter,
      shortTermFilter,
      nightParkingFilter,
    };
    const previousFilters = previousFiltersRef.current;
    previousFiltersRef.current = nextFilters;

    if (!previousFilters) {
      return;
    }

    const hasFilterChanged = previousFilters.query !== nextFilters.query
      || previousFilters.sourceFilter !== nextFilters.sourceFilter
      || previousFilters.liveOnly !== nextFilters.liveOnly
      || previousFilters.areaFilter !== nextFilters.areaFilter
      || previousFilters.shortTermFilter !== nextFilters.shortTermFilter
      || previousFilters.nightParkingFilter !== nextFilters.nightParkingFilter;

    if (hasFilterChanged) {
      setPage(1);
    }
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

        const rightAvailable = getAvailableLotsByType(right, lotType) ?? -1;
        const leftAvailable = getAvailableLotsByType(left, lotType) ?? -1;
        if (rightAvailable !== leftAvailable) {
          return rightAvailable - leftAvailable;
        }

        return String(left.title || '').localeCompare(String(right.title || ''));
      }),
    [areaFilter, baseFilteredItems, lotType, nightParkingFilter, shortTermFilter],
  );

  const totalPages = Math.max(1, Math.ceil(filteredItems.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const paginatedItems = filteredItems.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

  useEffect(() => {
    const nextSearchParams = new URLSearchParams(location.search);
    const queryValue = query.trim();
    if (queryValue) nextSearchParams.set('q', queryValue);
    else nextSearchParams.delete('q');

    if (sourceFilter !== 'ALL') nextSearchParams.set('source', sourceFilter);
    else nextSearchParams.delete('source');

    if (liveOnly) nextSearchParams.set('live', '1');
    else nextSearchParams.delete('live');

    if (areaFilter !== 'ALL') nextSearchParams.set('area', areaFilter);
    else nextSearchParams.delete('area');

    if (shortTermFilter !== 'ALL') nextSearchParams.set('shortTerm', shortTermFilter);
    else nextSearchParams.delete('shortTerm');

    if (nightParkingFilter !== 'ALL') nextSearchParams.set('nightParking', nightParkingFilter);
    else nextSearchParams.delete('nightParking');

    if (lotType !== 'car') nextSearchParams.set('lotType', lotType);
    else nextSearchParams.delete('lotType');

    if (page > 1) nextSearchParams.set('page', String(page));
    else nextSearchParams.delete('page');

    const nextSearch = nextSearchParams.toString();
    const currentSearch = location.search.startsWith('?') ? location.search.slice(1) : location.search;
    if (nextSearch === currentSearch) {
      return;
    }

    navigate(
      {
        pathname: location.pathname,
        search: nextSearch ? `?${nextSearch}` : '',
      },
      { replace: true },
    );
  }, [
    areaFilter,
    liveOnly,
    location.pathname,
    location.search,
    navigate,
    nightParkingFilter,
    page,
    query,
    shortTermFilter,
    sourceFilter,
    lotType,
  ]);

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
      <PageHeader
        title="Carparks Listing"
        subtitle="Browse HDB and URA carparks with their latest lots reported from the live LTA feed."
        actions={(
          <>
            <span className="badge text-bg-light border">Updated: {formatLastUpdated(data.lastUpdated)}</span>
            <button type="button" className="btn btn-primary" onClick={loadListings} disabled={loading}>
              {loading ? 'Refreshing...' : 'Refresh Listings'}
            </button>
          </>
        )}
        className="mb-4"
      />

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
            <div className="col-12 col-md-6 col-lg-3">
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
            <div className="col-12 col-md-6 col-lg-3">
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
            <div className="col-12 col-md-6 col-lg-3">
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
            <div className="col-12 col-md-6 col-lg-3">
              <label className="form-label">Lot Type</label>
              <select
                className="form-select"
                value={lotType}
                onChange={(event) => setLotType(event.target.value)}
              >
                <option value="car">Car</option>
                <option value="motorcycle">Motorcycle</option>
                <option value="heavy">Heavy Vehicle</option>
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
                      </td>
                      <td>
                        <span className={`badge ${item.source === 'HDB' ? 'text-bg-primary' : 'text-bg-dark'}`}>
                          {item.source}
                        </span>
                      </td>
                      <td>{item.area || item.subtitle || 'Not reported'}</td>
                      <td>
                        <span className={`badge ${availabilityBadgeClass(item, lotType)}`}>
                          {formatAvailableLotsForList(item, lotType)}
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
                              state={{ fromCarparksSearch: location.search }}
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
