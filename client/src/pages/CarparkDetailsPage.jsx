import { Link, useParams } from 'react-router-dom';
import { useEffect, useMemo, useState } from 'react';
import userService from '../services/userService';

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

function formatValue(value) {
  if (value === null || value === undefined || value === '') {
    return 'N/A';
  }
  return String(value);
}

function toValidCoordinate(value) {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) {
    return null;
  }
  return parsed;
}

function createOsmEmbedUrl(latitude, longitude) {
  const delta = 0.0035;
  const left = longitude - delta;
  const right = longitude + delta;
  const top = latitude + delta;
  const bottom = latitude - delta;
  const bbox = `${left},${bottom},${right},${top}`;
  return `https://www.openstreetmap.org/export/embed.html?bbox=${encodeURIComponent(bbox)}&layer=mapnik&marker=${encodeURIComponent(`${latitude},${longitude}`)}`;
}

function CarparkDetailsPage() {
  const { source = '', code = '' } = useParams();
  const normalizedSource = decodeURIComponent(source).toUpperCase();
  const normalizedCode = decodeURIComponent(code).toUpperCase();

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [lastUpdated, setLastUpdated] = useState(null);
  const [item, setItem] = useState(null);

  useEffect(() => {
    let isMounted = true;

    const loadDetails = async () => {
      setLoading(true);
      setError('');

      try {
        const response = await userService.getCarparkListings();
        const items = Array.isArray(response?.items) ? response.items : [];

        const matchedItem = items.find((candidate) => {
          const candidateSource = String(candidate?.source || '').toUpperCase();
          const candidateCode = String(candidate?.code || '').toUpperCase();
          return candidateSource === normalizedSource && candidateCode === normalizedCode;
        }) || null;

        if (!isMounted) {
          return;
        }

        setLastUpdated(response?.lastUpdated || null);
        setItem(matchedItem);

        if (!matchedItem) {
          setError('Carpark not found. It may have been removed or the code is invalid.');
        }
      } catch (err) {
        if (isMounted) {
          setError(err instanceof Error ? err.message : 'Unable to load carpark details.');
        }
      } finally {
        if (isMounted) {
          setLoading(false);
        }
      }
    };

    loadDetails();

    return () => {
      isMounted = false;
    };
  }, [normalizedCode, normalizedSource]);

  const attributeEntries = useMemo(() => {
    if (!item?.attributes || typeof item.attributes !== 'object') {
      return [];
    }

    return Object.entries(item.attributes)
      .filter(([, value]) => value !== null && value !== undefined && value !== '')
      .map(([key, value]) => ({
        key,
        label: key.replace(/([A-Z])/g, ' $1').replace(/^./, (char) => char.toUpperCase()),
        value,
      }));
  }, [item]);

  const latitude = toValidCoordinate(item?.latitude);
  const longitude = toValidCoordinate(item?.longitude);
  const hasCoordinates = latitude !== null && longitude !== null;

  const googleMapsUrl = hasCoordinates
    ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${latitude},${longitude}`)}`
    : null;
  const openStreetMapUrl = hasCoordinates
    ? `https://www.openstreetmap.org/?mlat=${encodeURIComponent(String(latitude))}&mlon=${encodeURIComponent(String(longitude))}#map=18/${encodeURIComponent(String(latitude))}/${encodeURIComponent(String(longitude))}`
    : null;
  const openStreetMapEmbedUrl = hasCoordinates ? createOsmEmbedUrl(latitude, longitude) : null;

  return (
    <section className="py-4">
      <div className="d-flex flex-column flex-md-row justify-content-between align-items-start align-items-md-center gap-3 mb-4">
        <div>
          <h1 className="mb-1">Carpark Details</h1>
          <p className="text-muted mb-0">Detailed profile for {normalizedSource} carpark {normalizedCode}.</p>
        </div>
        <Link className="btn btn-outline-secondary" to="/carparks">Back to listings</Link>
      </div>

      {error && (
        <div className="alert alert-danger" role="alert">
          <strong>Error:</strong> {error}
        </div>
      )}

      <div className="card shadow-sm mb-3">
        <div className="card-body d-flex flex-wrap justify-content-between align-items-center gap-2">
          <span className={`badge ${normalizedSource === 'HDB' ? 'text-bg-primary' : 'text-bg-dark'}`}>
            {normalizedSource || 'Unknown source'}
          </span>
          <span className="text-muted small">Live feed updated: {formatLastUpdated(lastUpdated)}</span>
        </div>
      </div>

      {loading ? (
        <div className="card shadow-sm">
          <div className="card-body text-center py-5">
            <div className="spinner-border text-primary" role="status">
              <span className="visually-hidden">Loading...</span>
            </div>
          </div>
        </div>
      ) : item && (
        <div className="row g-3">
          <div className="col-12 col-lg-7">
            <div className="card shadow-sm h-100">
              <div className="card-body">
                <h2 className="h4 mb-1">{item.title || normalizedCode}</h2>
                <p className="text-muted mb-3">{item.code}</p>
                <div className="row g-3">
                  <div className="col-12 col-md-6">
                    <div className="text-muted small">Address</div>
                    <div>{formatValue(item.address)}</div>
                  </div>
                  <div className="col-12 col-md-6">
                    <div className="text-muted small">Area</div>
                    <div>{formatValue(item.area || item.subtitle)}</div>
                  </div>
                  <div className="col-12 col-md-6">
                    <div className="text-muted small">Available Lots</div>
                    <div>{formatValue(item.availableLots)}</div>
                  </div>
                  <div className="col-12 col-md-6">
                    <div className="text-muted small">Total Lots</div>
                    <div>{formatValue(item.totalLots)}</div>
                  </div>
                  <div className="col-12 col-md-6">
                    <div className="text-muted small">Latitude</div>
                    <div>{formatValue(item.latitude)}</div>
                  </div>
                  <div className="col-12 col-md-6">
                    <div className="text-muted small">Longitude</div>
                    <div>{formatValue(item.longitude)}</div>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="col-12 col-lg-5">
            <div className="card shadow-sm h-100">
              <div className="card-body">
                <h2 className="h5 mb-3">Additional Attributes</h2>
                {attributeEntries.length === 0 ? (
                  <p className="text-muted mb-0">No additional attributes available.</p>
                ) : (
                  <ul className="list-group list-group-flush">
                    {attributeEntries.map((entry) => (
                      <li key={entry.key} className="list-group-item px-0 d-flex justify-content-between gap-3">
                        <span className="text-muted">{entry.label}</span>
                        <span className="text-end">{formatValue(entry.value)}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          </div>

          <div className="col-12">
            <div className="card shadow-sm">
              <div className="card-body">
                <div className="d-flex flex-column flex-md-row justify-content-between align-items-start align-items-md-center gap-3 mb-3">
                  <h2 className="h5 mb-0">Location Map</h2>
                  {hasCoordinates && (
                    <div className="d-flex flex-wrap gap-2">
                      <a className="btn btn-sm btn-outline-primary" href={googleMapsUrl} target="_blank" rel="noreferrer">
                        Open in Google Maps
                      </a>
                      <a className="btn btn-sm btn-outline-secondary" href={openStreetMapUrl} target="_blank" rel="noreferrer">
                        Open in OpenStreetMap
                      </a>
                    </div>
                  )}
                </div>

                {hasCoordinates ? (
                  <div className="ratio ratio-16x9 border rounded overflow-hidden">
                    <iframe
                      title={`Map for ${item.title || item.code}`}
                      src={openStreetMapEmbedUrl}
                      loading="lazy"
                      referrerPolicy="no-referrer-when-downgrade"
                    />
                  </div>
                ) : (
                  <p className="text-muted mb-0">Coordinates are unavailable for this carpark, so a map preview cannot be shown.</p>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

export default CarparkDetailsPage;