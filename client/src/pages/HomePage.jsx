import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import BrowserTitle from '../components/BrowserTitle';
import PlacesSearchBar from '../components/PlacesSearchBar';
import userService from '../services/userService';
import { persistAdTargetLocation } from '../utils/adTargetLocation';
import { searchSingaporeLocations } from '../utils/placesAutocomplete';


const INCIDENT_ICON_BY_TYPE = {
	Accident: 'bi-exclamation-octagon-fill',
	Roadworks: 'bi-cone-striped',
	'Vehicle breakdown': 'bi-tools',
	Breakdown: 'bi-tools',
	'Road Block': 'bi-sign-stop-fill',
	'Heavy Traffic': 'bi-speedometer2',
	'Unattended Vehicle': 'bi-car-front-fill',
	Weather: 'bi-cloud-rain-heavy',
	Obstacle: 'bi-exclamation-triangle-fill',
	Diversion: 'bi-signpost-2-fill',
	Miscellaneous: 'bi-info-circle-fill',
};

function formatRelativeTime(value) {
	if (!value) return null;
	const t = new Date(value);
	if (Number.isNaN(t.getTime())) return null;
	const diffSec = Math.round((Date.now() - t.getTime()) / 1000);
	if (diffSec < 60) return 'just now';
	if (diffSec < 3600) return `${Math.round(diffSec / 60)} min ago`;
	if (diffSec < 86400) return `${Math.round(diffSec / 3600)} hr ago`;
	return t.toLocaleString();
}

async function getGrantedLocation() {
	if (!navigator.permissions || !navigator.geolocation) return null;
	try {
		const perm = await navigator.permissions.query({ name: 'geolocation' });
		if (perm.state !== 'granted') return null;
		return await new Promise((resolve) => {
			navigator.geolocation.getCurrentPosition(
				(pos) => resolve({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
				() => resolve(null),
				{ enableHighAccuracy: false, timeout: 5000, maximumAge: 5 * 60 * 1000 },
			);
		});
	} catch {
		return null;
	}
}

function HomePage() {
	const navigate = useNavigate();
	const [query, setQuery] = useState('');
	const [selectedSearchLocation, setSelectedSearchLocation] = useState(null);
	const [traffic, setTraffic] = useState({ items: [], lastUpdated: null });
	const [trafficLoading, setTrafficLoading] = useState(true);
	const [trafficError, setTrafficError] = useState('');
	const [isSearchResolving, setIsSearchResolving] = useState(false);

	useEffect(() => {
		let cancelled = false;

		(async () => {
			setTrafficLoading(true);
			setTrafficError('');
			try {
				const coords = await getGrantedLocation();
				const payload = await userService.getTrafficIncidents({
					lat: coords?.lat,
					lng: coords?.lng,
					limit: 5,
				});
				if (!cancelled) {
					setTraffic({
						items: Array.isArray(payload?.items) ? payload.items : [],
						lastUpdated: payload?.lastUpdated || null,
					});
				}
			} catch (err) {
				if (!cancelled) {
					setTrafficError(err instanceof Error ? err.message : 'Unable to load traffic updates right now.');
				}
			} finally {
				if (!cancelled) setTrafficLoading(false);
			}
		})();

		return () => {
			cancelled = true;
		};
	}, []);

	const handleSearchSubmit = async (event) => {
		event.preventDefault();
		const trimmed = query.trim();
		if (!trimmed) {
			navigate('/browse');
			return;
		}

		// "Use your current location" isn't a place name — coords are already
		// persisted via handleHomeLocationSelected. Navigate to /browse without
		// a text query so Nearby uses the user's real coordinates for sorting.
		const isCurrentLocation = trimmed.toLowerCase() === 'your location';
		if (isCurrentLocation) {
			navigate('/browse');
			return;
		}

		let resolvedLocation = null;
		if (
			selectedSearchLocation
			&& String(selectedSearchLocation.label || '').trim().toLowerCase() === trimmed.toLowerCase()
		) {
			resolvedLocation = selectedSearchLocation;
		}

		if (!resolvedLocation && trimmed.length >= 2) {
			setIsSearchResolving(true);
			try {
				const results = await searchSingaporeLocations(trimmed, { limit: 1 });
				resolvedLocation = results[0] || null;
			} catch {
				resolvedLocation = null;
			} finally {
				setIsSearchResolving(false);
			}
		}

		if (resolvedLocation) {
			persistAdTargetLocation({
				lat: resolvedLocation.lat,
				lng: resolvedLocation.lng,
				label: resolvedLocation.label || trimmed,
				source: 'search',
			});
		}

		navigate(`/browse?q=${encodeURIComponent(trimmed)}`);
	};

	const handleHomeLocationSelected = (location) => {
		if (!location) {
			return;
		}

		const label = String(location.label || location.name || '').trim();
		setSelectedSearchLocation(location);
		if (label) {
			setQuery(label);
		}

		persistAdTargetLocation({
			lat: location.lat,
			lng: location.lng,
			label: label || 'Your location',
			source: 'search',
		});
	};

	return (
		<>
			<BrowserTitle title="Home" />
			<main className="py-4">
				{/* Hero */}
				<section
					className="rounded-4 p-4 p-md-5 mb-4 text-center"
					style={{ background: 'linear-gradient(135deg, #eef0ff 0%, #f5f0ff 100%)' }}
				>
					<h1 className="fw-bold mb-2">Find Your Perfect Parking Spot</h1>
					<p className="text-muted mb-4">
						Discover real-time carpark availability, rates, and community reviews near you.
					</p>

					<form onSubmit={handleSearchSubmit} className="mx-auto" style={{ maxWidth: 520 }}>
						<div className="mb-3">
							<PlacesSearchBar
								value={query}
								onChange={(nextValue) => {
									setQuery(nextValue);
									setSelectedSearchLocation(null);
								}}
								onLocationSelected={handleHomeLocationSelected}
								placeholder="Search places in Singapore"
								source="search"
								inputClassName="form-control form-control-lg rounded-4 pe-5"
							/>
						</div>
						<button type="submit" className="btn btn-primary w-100 fw-semibold" disabled={isSearchResolving}>
							{isSearchResolving ? 'Searching places...' : 'Find Nearest Carparks'}
						</button>
					</form>
				</section>

				{/* Feature cards */}
				<section className="row g-3 mb-4">
					<div className="col-12 col-md-6">
						<div className="card h-100 shadow-sm border-0">
							<div className="card-body">
								<div className="d-flex align-items-center gap-2 mb-2">
									<i className="bi bi-geo-alt-fill text-primary fs-5" />
									<h2 className="h6 fw-bold mb-0">Nearest Carparks</h2>
								</div>
								<p className="text-muted small mb-3">
									Quickly find available parking lots closest to your current location.
								</p>
								<Link className="btn btn-outline-primary btn-sm" to="/browse?tab=nearby">
									Browse Now
								</Link>
							</div>
						</div>
					</div>
					<div className="col-12 col-md-6">
						<div className="card h-100 shadow-sm border-0">
							<div className="card-body">
								<div className="d-flex align-items-center gap-2 mb-2">
									<i className="bi bi-map-fill text-primary fs-5" />
									<h2 className="h6 fw-bold mb-0">Map View</h2>
								</div>
								<p className="text-muted small mb-3">
									Visualize carparks on an interactive map with real-time availability.
								</p>
								<Link className="btn btn-outline-primary btn-sm" to="/find-carpark">
									Explore Map
								</Link>
							</div>
						</div>
					</div>
				</section>

				{/* Traffic Updates */}
				<section>
					<div className="d-flex justify-content-between align-items-end mb-2">
						<h2 className="h5 fw-bold mb-0">Latest Traffic Updates</h2>
						{traffic.lastUpdated && (
							<span className="text-muted small">Updated {formatRelativeTime(traffic.lastUpdated)}</span>
						)}
					</div>

					{trafficLoading && (
						<div className="card shadow-sm border-0">
							<div className="card-body text-center py-4">
								<div className="spinner-border spinner-border-sm text-primary me-2" role="status" aria-hidden="true" />
								<span className="text-muted small">Loading traffic updates…</span>
							</div>
						</div>
					)}

					{!trafficLoading && trafficError && (
						<div className="alert alert-warning mb-0 small" role="alert">
							{trafficError}
						</div>
					)}

					{!trafficLoading && !trafficError && traffic.items.length === 0 && (
						<div className="card shadow-sm border-0">
							<div className="card-body text-center py-4 text-muted small">
								No active traffic incidents right now.
							</div>
						</div>
					)}

					{!trafficLoading && !trafficError && traffic.items.length > 0 && (
						<div className="card shadow-sm border-0">
							<ul className="list-group list-group-flush">
								{traffic.items.map((item, idx) => {
									const icon = INCIDENT_ICON_BY_TYPE[item.type] || 'bi-info-circle-fill';
									return (
										<li key={`${item.type}-${idx}`} className="list-group-item py-3">
											<div className="d-flex align-items-start gap-3">
												<i className={`bi ${icon} text-primary fs-5 flex-shrink-0`} aria-hidden="true" />
												<div className="flex-grow-1 min-width-0">
													<div className="d-flex flex-wrap justify-content-between align-items-baseline gap-2">
														<span className="fw-semibold small">{item.type}</span>
														<span className="text-muted small">
															{item.occurredAtLabel
																? item.occurredAtLabel
																: ''}
															{Number.isFinite(item.distanceKm) && (
																<span className="ms-2">
																	· {item.distanceKm < 1
																		? `${Math.round(item.distanceKm * 1000)} m away`
																		: `${item.distanceKm.toFixed(1)} km away`}
																</span>
															)}
														</span>
													</div>
													<p className="small text-muted mb-0" style={{ overflow: 'hidden', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical' }}>
														{item.message || 'No further details provided.'}
													</p>
												</div>
											</div>
										</li>
									);
								})}
							</ul>
						</div>
					)}
				</section>
			</main>
		</>
	);
}

export default HomePage;
