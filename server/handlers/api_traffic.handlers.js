const fetchTrafficIncidents = require('../middleware/fetchTrafficIncidents');

// In-memory cache for the LTA incidents payload. Refreshed on demand when
// the TTL expires. LTA incidents turn over every few minutes so 5 minutes is
// a reasonable balance between freshness and upstream load.
const TRAFFIC_INCIDENTS_TTL_MS = 5 * 60 * 1000;
let cache = { items: [], fetchedAt: 0 };
let inFlight = null;

function toFiniteNumber(value) {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
}

function toRadians(value) {
    return (value * Math.PI) / 180;
}

function haversineKm(from, to) {
    const earthRadiusKm = 6371;
    const dLat = toRadians(to.lat - from.lat);
    const dLng = toRadians(to.lng - from.lng);
    const fromLat = toRadians(from.lat);
    const toLat = toRadians(to.lat);
    const a = Math.sin(dLat / 2) ** 2
        + Math.cos(fromLat) * Math.cos(toLat) * Math.sin(dLng / 2) ** 2;
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    return earthRadiusKm * c;
}

// LTA Message field typically starts with a date/time stamp like
// "(1/1)06/07 16:37 ..." or "(1/1)Date: 06/07 16:37 ...". Extract the
// incident message body (everything after the leading counter/time) and
// attempt to parse the time for display.
function parseIncidentMessage(rawMessage) {
    if (typeof rawMessage !== 'string') {
        return { body: '', occurredAtLabel: null };
    }

    // Strip a leading "(n/n)" counter if present.
    let body = rawMessage.replace(/^\(\d+\/\d+\)\s*/, '');

    // Try to extract and strip a leading date/time label so the body reads cleanly.
    // Common shapes observed:
    //   "06/07 16:37 Rest of message..."
    //   "Date: 06/07 16:37 Rest of message..."
    //   "16:37 Rest of message..."
    let occurredAtLabel = null;
    const patterns = [
        /^Date:\s*(\d{1,2}\/\d{1,2})\s+(\d{1,2}:\d{2})\s+/,
        /^(\d{1,2}\/\d{1,2})\s+(\d{1,2}:\d{2})\s+/,
        /^(\d{1,2}:\d{2})\s+/
    ];
    for (const pattern of patterns) {
        const match = body.match(pattern);
        if (match) {
            if (match.length === 3) {
                occurredAtLabel = `${match[1]} ${match[2]}`;
            } else {
                occurredAtLabel = match[1];
            }
            body = body.slice(match[0].length);
            break;
        }
    }

    return { body: body.trim(), occurredAtLabel };
}

async function getTrafficIncidents({ bypassCache = false } = {}) {
    const now = Date.now();
    const fresh = !bypassCache
        && cache.items.length > 0
        && (now - cache.fetchedAt) < TRAFFIC_INCIDENTS_TTL_MS;

    if (fresh) {
        return cache;
    }

    // De-duplicate concurrent fetches — if a request is already in-flight,
    // wait for it to complete rather than firing a second upstream call.
    if (inFlight) {
        return inFlight;
    }

    inFlight = (async () => {
        try {
            const items = await fetchTrafficIncidents();
            cache = { items, fetchedAt: Date.now() };
            return cache;
        } finally {
            inFlight = null;
        }
    })();

    return inFlight;
}

async function getTrafficIncidentsHandler(req, res) {
    try {
        const lat = toFiniteNumber(req.query.lat);
        const lng = toFiniteNumber(req.query.lng);
        const limit = Math.max(1, Math.min(50, Number.parseInt(req.query.limit, 10) || 5));

        const { items, fetchedAt } = await getTrafficIncidents();

        const enriched = items.map((raw) => {
            const { body, occurredAtLabel } = parseIncidentMessage(raw?.Message);
            const latitude = toFiniteNumber(raw?.Latitude);
            const longitude = toFiniteNumber(raw?.Longitude);
            return {
                type: raw?.Type || 'Unknown',
                message: body || raw?.Message || '',
                occurredAtLabel,
                latitude,
                longitude
            };
        });

        let ordered;
        if (lat != null && lng != null) {
            // Sort by distance from user; items without coords go to the end.
            ordered = enriched
                .map((item) => {
                    const distanceKm = (item.latitude != null && item.longitude != null)
                        ? haversineKm({ lat, lng }, { lat: item.latitude, lng: item.longitude })
                        : null;
                    return { ...item, distanceKm };
                })
                .sort((a, b) => {
                    if (a.distanceKm == null && b.distanceKm == null) return 0;
                    if (a.distanceKm == null) return 1;
                    if (b.distanceKm == null) return -1;
                    return a.distanceKm - b.distanceKm;
                });
        } else {
            // Without a reference point we keep LTA's ordering (roughly
            // newest-first) but expose no distance field.
            ordered = enriched;
        }

        return res.json({
            lastUpdated: fetchedAt ? new Date(fetchedAt).toISOString() : null,
            total: ordered.length,
            items: ordered.slice(0, limit)
        });
    } catch (error) {
        console.error('[getTrafficIncidentsHandler] error:', error.message);
        return res.status(500).json({ message: 'Unable to load traffic incidents right now.' });
    }
}

module.exports = {
    getTrafficIncidentsHandler
};
