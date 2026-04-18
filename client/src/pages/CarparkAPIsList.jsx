import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import BrowserTitle from '../components/BrowserTitle';
import userService from '../services/userService';
import reviewService from '../services/reviewService';
import ReviewList from '../components/Reviews/ReviewList';
import ReviewForm from '../components/Reviews/ReviewForm';
import authTokenStore from '../services/authTokenStore';
import PageHeader from '../components/PageHeader';

function getAllColumns(items) {
	const keys = new Set();
	items.forEach((item) => {
		Object.keys(item || {}).forEach((key) => keys.add(key));
	});
	return Array.from(keys);
}

function renderCellValue(value) {
	if (value === null || value === undefined || value === '') {
		return 'N/A';
	}

	if (typeof value === 'object') {
		try {
			return JSON.stringify(value);
		} catch {
			return String(value);
		}
	}

	return String(value);
}

function toFiniteNumber(value) {
	const parsed = Number(value);
	return Number.isFinite(parsed) ? parsed : null;
}

function toRadians(value) {
	return (value * Math.PI) / 180;
}

function calculateDistanceKm(from, to) {
	const earthRadiusKm = 6371;
	const deltaLat = toRadians(to.lat - from.lat);
	const deltaLng = toRadians(to.lng - from.lng);
	const fromLat = toRadians(from.lat);
	const toLat = toRadians(to.lat);

	const a = Math.sin(deltaLat / 2) ** 2
		+ Math.cos(fromLat) * Math.cos(toLat) * Math.sin(deltaLng / 2) ** 2;

	const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
	return earthRadiusKm * c;
}

function formatDistance(distanceKm) {
	if (!Number.isFinite(distanceKm)) {
		return 'N/A';
	}

	if (distanceKm < 1) {
		return `${Math.round(distanceKm * 1000)} m`;
	}

	return `${distanceKm.toFixed(2)} km`;
}

function CarparkAPIsList({ onAddMessage }) {
	const [ltaData, setLtaData] = useState({ lastUpdated: null, items: [] });
	const [hdbData, setHdbData] = useState({ lastUpdated: null, items: [] });
	const [ltaRawRatesData, setLtaRawRatesData] = useState({ lastUpdated: null, items: [] });
	const [uraRawRatesData, setUraRawRatesData] = useState({ lastUpdated: null, items: [] });
	const [uraDbData, setUraDbData] = useState({ lastUpdated: null, items: [] });
	const [query, setQuery] = useState('');
	const [active, setActive] = useState('lta');
	const [loading, setLoading] = useState(false);
	const [error, setError] = useState('');
	const [userLocation, setUserLocation] = useState(null);
	const [locationError, setLocationError] = useState('');
	const [isLocating, setIsLocating] = useState(false);
	const mapContainerRef = useRef(null);
	const mapRef = useRef(null);
	const markerLayerRef = useRef(null);

	// Reviews modal state
	const [reviewsTarget, setReviewsTarget] = useState(null); // { carparkId, carparkSource, carparkName }
	const [reviewsData, setReviewsData] = useState(null);
	const [reviewsLoading, setReviewsLoading] = useState(false);
	const [editingReview, setEditingReview] = useState(null);
	const currentUserId = authTokenStore.getAuthUserId();
	const hasAuthSession = authTokenStore.hasAuthSession();

	const pushMessage = (type, title, content) => {
		onAddMessage?.({ type, title, content });
	};

	const loadReviews = useCallback(async (target) => {
		if (!target) return;
		setReviewsLoading(true);
		try {
			const data = await reviewService.listForCarpark(target);
			setReviewsData(data);
		} catch (err) {
			pushMessage('danger', 'Unable to load reviews', err instanceof Error ? err.message : 'Unable to load reviews right now.');
		} finally {
			setReviewsLoading(false);
		}
	}, [onAddMessage]);

	useEffect(() => {
		// Always clear stale state when the target changes (open, close, or switch carpark)
		// so reviews from carpark A never flash while loading carpark B.
		setReviewsData(null);
		setEditingReview(null);

		if (reviewsTarget) {
			loadReviews(reviewsTarget);
		}
	}, [reviewsTarget, loadReviews]);

	const openReviews = (target) => {
		if (!hasAuthSession) {
			pushMessage('info', 'Login required', 'Log in to leave a review.');
		}
		setReviewsTarget(target);
	};
	const closeReviews = () => setReviewsTarget(null);

	const handleReviewSaved = async () => {
		setEditingReview(null);
		await loadReviews(reviewsTarget);
	};

	const handleReviewDelete = async (review) => {
		if (!window.confirm('Delete your review?')) return;
		try {
			await reviewService.remove(review._id);
			await loadReviews(reviewsTarget);
		} catch (err) {
			pushMessage('danger', 'Delete review failed', err instanceof Error ? err.message : 'Unable to delete review right now.');
		}
	};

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

	const filteredHdb = useMemo(() => {
		const q = query.trim().toLowerCase();
		if (!q) {
			return hdbData.items;
		}

		return hdbData.items.filter((item) => {
			const parkNo = String(item.car_park_no || '').toLowerCase();
			const address = String(item.address || '').toLowerCase();
			return parkNo.includes(q) || address.includes(q);
		});
	}, [hdbData.items, query]);

	const filteredLtaRawRates = useMemo(() => {
		const q = query.trim().toLowerCase();
		if (!q) {
			return ltaRawRatesData.items;
		}

		return ltaRawRatesData.items.filter((item) => {
			const rawName = String(item.rawName || '').toLowerCase();
			const category = String(item.category || '').toLowerCase();
			return rawName.includes(q) || category.includes(q);
		});
	}, [ltaRawRatesData.items, query]);

	const filteredUraRawRates = useMemo(() => {
		const q = query.trim().toLowerCase();
		if (!q) {
			return uraRawRatesData.items;
		}

		return uraRawRatesData.items.filter((item) => {
			const code = String(item.carparkCode || '').toLowerCase();
			const rawName = String(item.rawName || '').toLowerCase();
			const vehicleType = String(item.vehicleType || '').toLowerCase();
			return code.includes(q) || rawName.includes(q) || vehicleType.includes(q);
		});
	}, [uraRawRatesData.items, query]);

	const filteredUraDb = useMemo(() => {
		const q = query.trim().toLowerCase();
		if (!q) {
			return uraDbData.items;
		}

		return uraDbData.items.filter((item) => {
			const ppCode = String(item.ppCode || '').toLowerCase();
			const name = String(item.development || '').toLowerCase();
			return ppCode.includes(q) || name.includes(q);
		});
	}, [uraDbData.items, query]);

	const ltaColumns = useMemo(() => getAllColumns(ltaData.items), [ltaData.items]);
	const hdbColumns = useMemo(() => getAllColumns(hdbData.items), [hdbData.items]);
	const ltaRawRatesColumns = useMemo(() => getAllColumns(ltaRawRatesData.items), [ltaRawRatesData.items]);
	const uraRawRatesColumns = useMemo(() => getAllColumns(uraRawRatesData.items), [uraRawRatesData.items]);
	const uraDbColumns = useMemo(() => getAllColumns(uraDbData.items), [uraDbData.items]);

	const allMapPoints = useMemo(() => {
		const ltaPointsById = new Map();

		ltaData.items.forEach((item) => {
			const id = String(item?.CarParkID || item?.carparkNo || '').trim();
			const lat = toFiniteNumber(item?.Latitude);
			const lng = toFiniteNumber(item?.Longitude);

			if (!id || lat === null || lng === null) {
				return;
			}

			const nextAvailability = toFiniteNumber(item?.AvailableLots);
			const lotType = String(item?.LotType || '').trim().toUpperCase();
			const existing = ltaPointsById.get(id);

			if (!existing) {
				ltaPointsById.set(id, {
					id,
					name: String(item?.Development || item?.Area || id),
					source: 'LTA',
					lat,
					lng,
					availability: nextAvailability,
					lotType,
				});
				return;
			}

			if (existing.lotType !== 'C' && lotType === 'C') {
				existing.availability = nextAvailability;
				existing.lotType = lotType;
			} else if (existing.availability === null && nextAvailability !== null) {
				existing.availability = nextAvailability;
			}
		});

		const uraPoints = uraDbData.items
			.map((item) => {
				const id = String(item?.ppCode || '').trim();
				const lat = toFiniteNumber(item?.latitude);
				const lng = toFiniteNumber(item?.longitude);

				if (!id || lat === null || lng === null) {
					return null;
				}

				return {
					id,
					name: String(item?.development || id),
					source: 'URA',
					lat,
					lng,
					availability: toFiniteNumber(item?.noCar),
				};
			})
			.filter(Boolean);

		return [
			...Array.from(ltaPointsById.values()).map(({ lotType, ...item }) => item),
			...uraPoints,
		];
	}, [ltaData.items, uraDbData.items]);

	const nearestCarparks = useMemo(() => {
		if (!userLocation) {
			return [];
		}

		return allMapPoints
			.map((carpark) => ({
				...carpark,
				distanceKm: calculateDistanceKm(userLocation, carpark),
			}))
			.sort((left, right) => left.distanceKm - right.distanceKm)
			.slice(0, 8);
	}, [allMapPoints, userLocation]);

	const loadLta = async () => {
		setLoading(true);
		try {
			const data = await userService.getLTALiveCarparkAvailability();
			const baseItems = Array.isArray(data?.items) ? data.items : [];
			setLtaData({
				lastUpdated: data?.lastUpdated || null,
					items: baseItems,
			});
			setActive('lta');
		} catch (err) {
			pushMessage('danger', 'Load LTA data failed', err instanceof Error ? err.message : 'Unable to load LTA data right now.');
		} finally {
			setLoading(false);
		}
	};

	const loadHdb = async () => {
		setLoading(true);
		try {
			const data = await userService.getHDBCarparkInformation();
			const baseItems = Array.isArray(data?.items) ? data.items : [];
			setHdbData({
				lastUpdated: data?.lastUpdated || null,
					items: baseItems,
			});
			setActive('hdb');
		} catch (err) {
			pushMessage('danger', 'Load HDB data failed', err instanceof Error ? err.message : 'Unable to load HDB data right now.');
		} finally {
			setLoading(false);
		}
	};

	const loadUraDb = async () => {
		setLoading(true);
		try {
			const data = await userService.getURAParkingPlacesDB();
			const baseItems = Array.isArray(data?.items) ? data.items : [];
			setUraDbData({
				lastUpdated: data?.lastUpdated || null,
					items: baseItems,
			});
			setActive('uradb');
		} catch (err) {
			pushMessage('danger', 'Load URA data failed', err instanceof Error ? err.message : 'Unable to load URA data right now.');
		} finally {
			setLoading(false);
		}
	};

	const loadLtaRawRates = async () => {
		setLoading(true);
		try {
			const data = await userService.getLTARawCarparkRates();
			setLtaRawRatesData({
				lastUpdated: data?.lastUpdated || null,
				items: Array.isArray(data?.items) ? data.items : [],
			});
			setActive('ltaraw');
		} catch (err) {
			pushMessage('danger', 'Load LTA raw rates failed', err instanceof Error ? err.message : 'Unable to load LTA raw rates right now.');
		} finally {
			setLoading(false);
		}
	};

	const loadUraRawRates = async () => {
		setLoading(true);
		try {
			const data = await userService.getURARawCarparkRates();
			setUraRawRatesData({
				lastUpdated: data?.lastUpdated || null,
				items: Array.isArray(data?.items) ? data.items : [],
			});
			setActive('uraraw');
		} catch (err) {
			pushMessage('danger', 'Load URA raw rates failed', err instanceof Error ? err.message : 'Unable to load URA raw rates right now.');
		} finally {
			setLoading(false);
		}
	};

	const handleLocateUser = () => {
		if (!navigator.geolocation) {
			setLocationError('Geolocation is not supported by this browser.');
			return;
		}

		setIsLocating(true);
		setLocationError('');

		navigator.geolocation.getCurrentPosition(
			(position) => {
				setUserLocation({
					lat: position.coords.latitude,
					lng: position.coords.longitude,
				});
				setIsLocating(false);
			},
			(geoError) => {
				setLocationError(geoError.message || 'Unable to fetch your location.');
				setIsLocating(false);
			},
			{
				enableHighAccuracy: true,
				timeout: 10000,
				maximumAge: 60000,
			},
		);
	};

	useEffect(() => {
		if (!mapContainerRef.current || mapRef.current) {
			return undefined;
		}

		const map = L.map(mapContainerRef.current, {
			zoomControl: true,
		}).setView([1.3521, 103.8198], 11);

		L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
			attribution: '&copy; OpenStreetMap contributors',
		}).addTo(map);

		markerLayerRef.current = L.layerGroup().addTo(map);
		mapRef.current = map;

		return () => {
			map.remove();
			mapRef.current = null;
			markerLayerRef.current = null;
		};
	}, []);

	useEffect(() => {
		if (!mapRef.current || !markerLayerRef.current) {
			return;
		}

		const markers = markerLayerRef.current;
		markers.clearLayers();

		const bounds = [];

		if (userLocation) {
			L.circleMarker([userLocation.lat, userLocation.lng], {
				radius: 8,
				color: '#fd7e14',
				fillColor: '#fd7e14',
				fillOpacity: 0.9,
			})
				.bindPopup('You are here')
				.addTo(markers);

			bounds.push([userLocation.lat, userLocation.lng]);
		}

		nearestCarparks.forEach((carpark) => {
			const markerColor = carpark.source === 'LTA' ? '#0d6efd' : '#198754';

			L.circleMarker([carpark.lat, carpark.lng], {
				radius: 7,
				color: markerColor,
				fillColor: markerColor,
				fillOpacity: 0.8,
			})
				.bindPopup(
					`<strong>${carpark.name}</strong><br/>${carpark.source} ${carpark.id}<br/>${formatDistance(carpark.distanceKm)} away`,
				)
				.addTo(markers);

			bounds.push([carpark.lat, carpark.lng]);
		});

		if (bounds.length > 0) {
			mapRef.current.fitBounds(bounds, {
				padding: [28, 28],
				maxZoom: 15,
			});
		}
	}, [nearestCarparks, userLocation]);

	return (
		<>
			<BrowserTitle title={`Carparks API`} />
			<div className="container py-4">
				<PageHeader
					title="Carpark APIs"
					subtitle="Query live and static carpark datasets from server cache and database."
					actions={(
						<>
							<button className="btn btn-primary" onClick={loadLta} disabled={loading}>
								<i className="bi bi-lightning-charge-fill me-2"></i>
								Load LTA Live
							</button>
							<button className="btn btn-outline-secondary" onClick={loadHdb} disabled={loading}>
								<i className="bi bi-database me-2"></i>
								Load HDB Data
							</button>
							<button className="btn btn-outline-secondary" onClick={loadLtaRawRates} disabled={loading}>
								<i className="bi bi-table me-2"></i>
								Load LTA Raw Rates
							</button>
							<button className="btn btn-outline-secondary" onClick={loadUraRawRates} disabled={loading}>
								<i className="bi bi-table me-2"></i>
								Load URA Raw Rates
							</button>
							<button className="btn btn-outline-secondary" onClick={loadUraDb} disabled={loading}>
								<i className="bi bi-database me-2"></i>
								Load URA Data
							</button>
						</>
					)}
					className="mb-4"
				/>

				<div className="card shadow-sm mb-4">
					<div className="card-header bg-white d-flex flex-column flex-md-row justify-content-between align-items-start align-items-md-center gap-2">
						<div>
							<strong>Nearest Carparks Map</strong>
							<div className="text-muted small">Plots your current location and up to 8 closest carparks with coordinates.</div>
						</div>
						<button type="button" className="btn btn-outline-success" onClick={handleLocateUser} disabled={isLocating}>
							<i className="bi bi-geo-alt-fill me-2"></i>
							{isLocating ? 'Locating...' : 'Use My Current Location'}
						</button>
					</div>
					<div className="card-body">
						{locationError && (
							<div className="alert alert-danger py-2" role="alert">
								{locationError}
							</div>
						)}

						{!userLocation && (
							<div className="alert alert-info py-2" role="alert">
								Allow location access to see nearest carparks on the map.
							</div>
						)}

						{allMapPoints.length === 0 && (
							<div className="alert alert-warning py-2" role="alert">
								Load LTA and/or URA datasets first to populate map coordinates.
							</div>
						)}

						<div
							ref={mapContainerRef}
							className="border"
							style={{
								height: '360px',
								borderRadius: '12px',
								overflow: 'hidden',
							}}
						/>

						{userLocation && nearestCarparks.length > 0 && (
							<div className="table-responsive mt-3">
								<table className="table table-sm table-hover align-middle mb-0">
									<thead className="table-light">
										<tr>
											<th>#</th>
											<th>Carpark</th>
											<th>Source</th>
											<th>Distance</th>
											<th>Lots</th>
											<th>Reviews</th>
										</tr>
									</thead>
									<tbody>
										{nearestCarparks.map((carpark, index) => (
											<tr key={`${carpark.source}-${carpark.id}-${index}`}>
												<td>{index + 1}</td>
												<td>{carpark.name}</td>
												<td>
													<span className={`badge ${carpark.source === 'LTA' ? 'text-bg-primary' : 'text-bg-success'}`}>
														{carpark.source}
													</span>
												</td>
												<td>{formatDistance(carpark.distanceKm)}</td>
												<td>{carpark.availability ?? 'N/A'}</td>
												<td>
													<button
														className="btn btn-sm btn-outline-primary"
														onClick={() => openReviews({
															carparkId: carpark.id,
															carparkSource: carpark.source,
															carparkName: carpark.name,
														})}
													>
														<i className="bi bi-chat-dots me-1"></i>Reviews
													</button>
												</td>
											</tr>
										))}
									</tbody>
								</table>
							</div>
						)}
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
										{ltaColumns.map((column) => (
											<th key={column}>{column}</th>
										))}
										<th>Reviews</th>
									</tr>
								</thead>
								<tbody>
									{filteredLta.map((item, idx) => {
										const carparkId = item.CarParkID || item.carparkNo;
										const carparkName = item.Development || item.Area || carparkId;
										return (
											<tr key={`${carparkId || idx}-${idx}`}>
												{ltaColumns.map((column) => (
													<td key={`${column}-${carparkId || idx}`}>{renderCellValue(item[column])}</td>
												))}
												<td>
													<button
														className="btn btn-sm btn-outline-primary"
														disabled={!carparkId}
														onClick={() => openReviews({ carparkId: String(carparkId), carparkSource: 'LTA', carparkName: String(carparkName || '') })}
													>
														<i className="bi bi-chat-dots me-1"></i>Reviews
													</button>
												</td>
											</tr>
										);
									})}
									{filteredLta.length === 0 && (
										<tr>
											<td colSpan={Math.max(1, ltaColumns.length + 1)} className="text-center text-muted py-4">No LTA records found.</td>
										</tr>
									)}
								</tbody>
							</table>
						</div>
					</div>
				)}

				{!loading && active === 'hdb' && (
					<div className="card shadow-sm">
						<div className="card-header bg-white d-flex justify-content-between align-items-center">
							<strong>HDB Carpark Information</strong>
							<small className="text-muted">
								Last updated: {hdbData.lastUpdated ? new Date(hdbData.lastUpdated).toLocaleString() : 'N/A'}
							</small>
						</div>
						<div className="table-responsive">
							<table className="table table-striped table-hover mb-0 align-middle">
								<thead className="table-light">
									<tr>
										{hdbColumns.map((column) => (
											<th key={column}>{column}</th>
										))}
									</tr>
								</thead>
								<tbody>
									{filteredHdb.map((item, idx) => (
										<tr key={`${item.car_park_no || idx}-${idx}`}>
											{hdbColumns.map((column) => (
												<td key={`${column}-${item.car_park_no || idx}`}>{renderCellValue(item[column])}</td>
											))}
										</tr>
									))}
									{filteredHdb.length === 0 && (
										<tr>
											<td colSpan={Math.max(1, hdbColumns.length)} className="text-center text-muted py-4">No HDB records found.</td>
										</tr>
									)}
								</tbody>
							</table>
						</div>
					</div>
				)}

				{!loading && active === 'ltaraw' && (
					<div className="card shadow-sm">
						<div className="card-header bg-white d-flex justify-content-between align-items-center">
							<strong>LTA Raw Carpark Rates</strong>
							<small className="text-muted">
								Last updated: {ltaRawRatesData.lastUpdated ? new Date(ltaRawRatesData.lastUpdated).toLocaleString() : 'N/A'}
							</small>
						</div>
						<div className="table-responsive">
							<table className="table table-striped table-hover mb-0 align-middle">
								<thead className="table-light">
									<tr>
										{ltaRawRatesColumns.map((column) => (
											<th key={column}>{column}</th>
										))}
									</tr>
								</thead>
								<tbody>
									{filteredLtaRawRates.map((item, idx) => (
										<tr key={`${item.syncKey || item.rawName || idx}-${idx}`}>
											{ltaRawRatesColumns.map((column) => (
												<td key={`${column}-${item.syncKey || item.rawName || idx}`}>{renderCellValue(item[column])}</td>
											))}
										</tr>
									))}
									{filteredLtaRawRates.length === 0 && (
										<tr>
											<td colSpan={Math.max(1, ltaRawRatesColumns.length)} className="text-center text-muted py-4">No LTA raw rate records found.</td>
										</tr>
									)}
								</tbody>
							</table>
						</div>
					</div>
				)}

				{!loading && active === 'uraraw' && (
					<div className="card shadow-sm">
						<div className="card-header bg-white d-flex justify-content-between align-items-center">
							<strong>URA Raw Carpark Rates</strong>
							<small className="text-muted">
								Last updated: {uraRawRatesData.lastUpdated ? new Date(uraRawRatesData.lastUpdated).toLocaleString() : 'N/A'}
							</small>
						</div>
						<div className="table-responsive">
							<table className="table table-striped table-hover mb-0 align-middle">
								<thead className="table-light">
									<tr>
										{uraRawRatesColumns.map((column) => (
											<th key={column}>{column}</th>
										))}
									</tr>
								</thead>
								<tbody>
									{filteredUraRawRates.map((item, idx) => (
										<tr key={`${item.syncKey || item.carparkCode || idx}-${idx}`}>
											{uraRawRatesColumns.map((column) => (
												<td key={`${column}-${item.syncKey || item.carparkCode || idx}`}>{renderCellValue(item[column])}</td>
											))}
										</tr>
									))}
									{filteredUraRawRates.length === 0 && (
										<tr>
											<td colSpan={Math.max(1, uraRawRatesColumns.length)} className="text-center text-muted py-4">No URA raw rate records found.</td>
										</tr>
									)}
								</tbody>
							</table>
						</div>
					</div>
				)}

				{!loading && active === 'uradb' && (
					<div className="card shadow-sm">
						<div className="card-header bg-white d-flex justify-content-between align-items-center">
							<strong>URA Parking Places (Database)</strong>
							<small className="text-muted">
								Last updated: {uraDbData.lastUpdated ? new Date(uraDbData.lastUpdated).toLocaleString() : 'N/A'}
							</small>
						</div>
						<div className="table-responsive">
							<table className="table table-striped table-hover mb-0 align-middle">
								<thead className="table-light">
									<tr>
										{uraDbColumns.map((column) => (
											<th key={column}>{column}</th>
										))}
										<th>Reviews</th>
									</tr>
								</thead>
								<tbody>
									{filteredUraDb.map((item, idx) => (
										<tr key={`${item.ppCode || idx}-${idx}`}>
											{uraDbColumns.map((column) => (
												<td key={`${column}-${item.ppCode || idx}`}>{renderCellValue(item[column])}</td>
											))}
											<td>
												<button
													className="btn btn-sm btn-outline-primary"
													disabled={!item.ppCode}
													onClick={() => openReviews({ carparkId: String(item.ppCode), carparkSource: 'URA', carparkName: String(item.development || '') })}
												>
													<i className="bi bi-chat-dots me-1"></i>Reviews
												</button>
											</td>
										</tr>
									))}
									{filteredUraDb.length === 0 && (
										<tr>
											<td colSpan={Math.max(1, uraDbColumns.length + 1)} className="text-center text-muted py-4">No URA DB records found.</td>
										</tr>
									)}
								</tbody>
							</table>
						</div>
					</div>
				)}

				{reviewsTarget && (
					<div className="modal d-block bg-dark bg-opacity-50" onClick={closeReviews}>
						<div
							className="modal-dialog modal-dialog-centered modal-dialog-scrollable modal-lg"
							onClick={(e) => e.stopPropagation()}
						>
							<div className="modal-content">
								<div className="modal-header">
									<h5 className="modal-title">
										<i className="bi bi-chat-square-text me-2"></i>
										Reviews — {reviewsTarget.carparkName || reviewsTarget.carparkId}
										<span className="badge bg-secondary ms-2">{reviewsTarget.carparkSource}</span>
									</h5>
									<button type="button" className="btn-close" onClick={closeReviews}></button>
								</div>
								<div className="modal-body">
									{hasAuthSession ? (
										<ReviewForm
											carparkId={reviewsTarget.carparkId}
											carparkSource={reviewsTarget.carparkSource}
											carparkName={reviewsTarget.carparkName}
											editingReview={editingReview}
											onSaved={handleReviewSaved}
											onCancel={() => setEditingReview(null)}
										/>
									) : null}

									{reviewsLoading ? (
										<div className="text-center py-4">
											<div className="spinner-border text-primary" role="status">
												<span className="visually-hidden">Loading...</span>
											</div>
										</div>
									) : (
										<ReviewList
											appReviews={reviewsData?.appReviews || []}
											googleReviews={reviewsData?.googleReviews || []}
											appAverageRating={reviewsData?.appAverageRating || null}
											googlePlace={reviewsData?.googlePlace || null}
											currentUserId={currentUserId}
											onEdit={(r) => setEditingReview(r)}
											onDelete={handleReviewDelete}
										/>
									)}
								</div>
								<div className="modal-footer">
									<button type="button" className="btn btn-secondary" onClick={closeReviews}>
										Close
									</button>
								</div>
							</div>
						</div>
					</div>
				)}
			</div>
		</>
	);
}

export default CarparkAPIsList;
