const Advertisement = require('../models/ad.models');

const LOCATION_TARGET_RADIUS_KM = 3;
const GEOCODE_CACHE_TTL_MS = 6 * 60 * 60 * 1000;
const GEOCODE_NEGATIVE_CACHE_TTL_MS = 15 * 60 * 1000;
const geocodeLocationCache = new Map();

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

function normalizeLocationKey(value) {
    return String(value || '').trim().toLowerCase();
}

async function geocodeSingaporeLocation(locationName) {
    const normalizedName = String(locationName || '').trim();
    if (!normalizedName) {
        return null;
    }

    const cacheKey = normalizeLocationKey(normalizedName);
    const now = Date.now();
    const cached = geocodeLocationCache.get(cacheKey);
    if (cached && cached.expiresAt > now) {
        return cached.coords;
    }

    try {
        const endpoint = `https://nominatim.openstreetmap.org/search?format=jsonv2&countrycodes=sg&limit=1&q=${encodeURIComponent(normalizedName)}`;
        const response = await fetch(endpoint, {
            headers: {
                Accept: 'application/json',
                'User-Agent': 'ParkWhere/1.0 (ad-targeting)',
            },
            signal: AbortSignal.timeout(5000),
        });

        if (!response.ok) {
            geocodeLocationCache.set(cacheKey, {
                coords: null,
                expiresAt: now + GEOCODE_NEGATIVE_CACHE_TTL_MS,
            });
            return null;
        }

        const payload = await response.json();
        const firstResult = Array.isArray(payload) ? payload[0] : null;
        const lat = toFiniteNumber(firstResult?.lat);
        const lng = toFiniteNumber(firstResult?.lon);

        const coords = lat !== null && lng !== null ? { lat, lng } : null;
        geocodeLocationCache.set(cacheKey, {
            coords,
            expiresAt: now + (coords ? GEOCODE_CACHE_TTL_MS : GEOCODE_NEGATIVE_CACHE_TTL_MS),
        });

        return coords;
    } catch {
        geocodeLocationCache.set(cacheKey, {
            coords: null,
            expiresAt: now + GEOCODE_NEGATIVE_CACHE_TTL_MS,
        });
        return null;
    }
}

function isStoredAdImagePath(value) {
    return /^\/uploads\/ad-images\/[a-zA-Z0-9._-]+$/.test(String(value || '').trim());
}

function getPublicApiBaseUrl(req) {
    const forwardedProto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim();
    const forwardedHost = String(req.headers['x-forwarded-host'] || '').split(',')[0].trim();
    const protocol = forwardedProto || req.protocol;
    const host = forwardedHost || req.get('host');
    return `${protocol}://${host}`;
}

function resolveAdImageUrl(value, req) {
    const imageValue = String(value || '').trim();
    if (!imageValue) {
        return imageValue;
    }

    if (isStoredAdImagePath(imageValue)) {
        return `${getPublicApiBaseUrl(req)}${imageValue}`;
    }

    return imageValue;
}

function sanitizePublicAd(adDoc, req) {
    const ad = adDoc?.toObject ? adDoc.toObject() : adDoc;

    return {
        id: ad._id,
        title: ad.title,
        description: ad.description,
        imageUrl: resolveAdImageUrl(ad.imageUrl, req),
        targetUrl: ad.targetUrl,
        ctaLabel: ad.ctaLabel,
        targetLocationName: ad.targetLocationName,
        targetRadiusKm: toFiniteNumber(ad.targetRadiusKm) || (ad.targetLocationName ? LOCATION_TARGET_RADIUS_KM : null),
        billingPlan: ad.billingPlan || 'monthly',
    };
}

const getActiveAdsHandlerJSON = async (req, res) => {
    try {
        const lat = toFiniteNumber(req.query?.lat);
        const lng = toFiniteNumber(req.query?.lng);
        const limit = Math.max(Math.min(Number(req.query?.limit) || 12, 50), 1);

        const ads = await Advertisement.find({
            deletedAt: null,
            isActive: true,
            workflowStatus: 'approved',
            paymentStatus: 'paid',
        }).sort({ updatedAt: -1 }).limit(100);

        let filteredAds = ads;

        if (lat !== null && lng !== null) {
            const targetedMatches = [];
            const untargetedAds = [];

            const locationNameSet = new Set();
            ads.forEach((ad) => {
                const locationName = String(ad.targetLocationName || '').trim();
                if (locationName) {
                    locationNameSet.add(locationName);
                }
            });

            const geocodedEntries = await Promise.all(
                [...locationNameSet].map(async (locationName) => {
                    const coords = await geocodeSingaporeLocation(locationName);
                    return [locationName, coords];
                })
            );
            const geocodedByLocationName = new Map(geocodedEntries);

            ads.forEach((ad) => {
                const locationName = String(ad.targetLocationName || '').trim();
                if (!locationName) {
                    untargetedAds.push(ad);
                    return;
                }

                const targetCoords = geocodedByLocationName.get(locationName) || null;
                if (!targetCoords) {
                    untargetedAds.push(ad);
                    return;
                }

                const targetRadiusKm = toFiniteNumber(ad.targetRadiusKm) || LOCATION_TARGET_RADIUS_KM;
                const distanceKm = calculateDistanceKm({ lat, lng }, targetCoords);
                if (distanceKm <= targetRadiusKm) {
                    targetedMatches.push(ad);
                }
            });

            // If any location-tagged ads match the searched/current location, prioritize only those.
            // Otherwise use untargeted ads; if none exist, fall back to all active ads.
            filteredAds = targetedMatches.length > 0
                ? targetedMatches
                : (untargetedAds.length > 0 ? untargetedAds : ads);
        }

        return res.status(200).json({ items: filteredAds.slice(0, limit).map((ad) => sanitizePublicAd(ad, req)) });
    } catch (error) {
        return res.status(500).json({ message: error.message });
    }
};

module.exports = {
    getActiveAdsHandlerJSON,
};