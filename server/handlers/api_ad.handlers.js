const Advertisement = require('../models/ad.models');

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
        targetLatitude: ad.targetLatitude,
        targetLongitude: ad.targetLongitude,
        targetRadiusKm: ad.targetRadiusKm,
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

            ads.forEach((ad) => {
                const targetLat = toFiniteNumber(ad.targetLatitude);
                const targetLng = toFiniteNumber(ad.targetLongitude);
                const targetRadiusKm = toFiniteNumber(ad.targetRadiusKm);

                if (targetLat === null || targetLng === null || targetRadiusKm === null) {
                    untargetedAds.push(ad);
                    return;
                }

                const distanceKm = calculateDistanceKm({ lat, lng }, { lat: targetLat, lng: targetLng });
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