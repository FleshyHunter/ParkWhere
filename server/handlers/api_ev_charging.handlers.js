const cron = require("node-cron");
const EVChargingPoint = require("../models/evChargingPoint.models");
const fetchEVChargingPointsBatch = require("../middleware/fetchEVChargingPointsBatch");
const { syncEVChargingPointsFull: syncEVChargingPointsFullSeed } = require("../models/createInitialData");

let lastFullSyncAt = null;
let lastStatusSyncAt = null;
let isFullSyncRunning = false;
let isStatusSyncRunning = false;
let hasInitializedEVChargingSync = false;

function toFiniteNumber(value) {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
}

function normalizeString(value) {
    return String(value || "").trim();
}

function resolveLatitude(item = {}) {
    return toFiniteNumber(
        item.latitude
        ?? item.Latitude
        ?? item.lat
    );
}

function resolveLongitude(item = {}) {
    return toFiniteNumber(
        item.longitude
        ?? item.Longitude
        ?? item.lng
        ?? item.lon
        ?? item.longtitude
        ?? item.Longtitude
    );
}

function resolveAddress(item = {}) {
    return normalizeString(
        item.address
        || item.Address
        || item.location
        || item.Location
    );
}

function resolveName(item = {}) {
    return normalizeString(item.name || item.Name);
}

function resolvePostalCode(item = {}) {
    return normalizeString(item.postalCode || item.PostalCode || item.postal_code || item.postcode);
}

function resolveChargingPoints(item = {}) {
    const chargingPoints = Array.isArray(item.chargingPoints) ? item.chargingPoints : [];

    return chargingPoints.map((point) => normalizeChargingPoint(point));
}

function resolveLocationStatus(item = {}) {
    return resolveStatus(item.status || item.Status);
}

function resolveLocationId(item = {}, fallbackIndex = 0) {
    const locationId = normalizeString(item.locationId || item.LocationId || item.locationID);
    if (locationId) {
        return locationId;
    }

    const latitude = resolveLatitude(item);
    const longitude = resolveLongitude(item);
    const address = resolveAddress(item);

    if (latitude !== null && longitude !== null && address) {
        return `${address.toUpperCase()}::${latitude}::${longitude}`;
    }

    if (latitude !== null && longitude !== null) {
        return `EV::${latitude}::${longitude}`;
    }

    return `EV::UNKNOWN::${fallbackIndex}`;
}

function resolveStatus(value) {
    return normalizeString(value);
}

function normalizeEVId(item = {}) {
    const evCpId = normalizeString(item.evCpId || item.EVCpId || item.evCPId);

    return {
        // Per LTA docs, evIds.id refers to evCpId.
        id: normalizeString(item.id || item.ID || evCpId),
        evCpId,
        status: resolveStatus(item.status || item.Status),
    };
}

function normalizePlugType(item = {}) {
    const evIds = Array.isArray(item.evIds)
        ? item.evIds.map((evId) => normalizeEVId(evId))
        : [];

    return {
        plugType: normalizeString(item.plugType || item.PlugType),
        // LTA EVCBatch currently exposes current (AC/DC) + powerRating (kW).
        // Persist using EVChargingPoints naming: powerRating (AC/DC), chargingSpeed (kW).
        powerRating: normalizeString(item.current || item.Current || item.powerRating || item.PowerRating),
        chargingSpeed: normalizeString(item.chargingSpeed || item.ChargingSpeed || item.powerRating || item.PowerRating),
        price: normalizeString(item.price || item.Price),
        priceType: normalizeString(item.priceType || item.PriceType),
        evIds,
    };
}

function normalizeChargingPoint(item = {}) {
    const plugTypes = Array.isArray(item.plugTypes)
        ? item.plugTypes.map((plugType) => normalizePlugType(plugType))
        : [];

    return {
        status: resolveStatus(item.status || item.Status),
        operationHours: normalizeString(item.operationHours || item.OperationHours || item.operatingHours || item.OperatingHours),
        operator: normalizeString(item.operator || item.Operator),
        position: normalizeString(item.position || item.Position),
        name: normalizeString(item.name || item.Name),
        id: normalizeString(item.id || item.ID),
        plugTypes,
    };
}

function normalizeEVChargingLocation(item = {}, index = 0) {
    const latitude = resolveLatitude(item);
    const longtitude = resolveLongitude(item);
    const chargingPoints = resolveChargingPoints(item);
    const address = resolveAddress(item);
    const name = resolveName(item);
    const postalCode = resolvePostalCode(item);
    const status = resolveLocationStatus(item);

    return {
        locationId: resolveLocationId(item, index),
        address,
        name,
        longtitude,
        latitude,
        postalCode,
        status,
        chargingPoints,
    };
}

function hasValidCoordinates(item = {}) {
    return Number.isFinite(item.latitude) && Number.isFinite(item.longtitude);
}

function toPublicEVItem(record = {}) {
    const latitude = resolveLatitude(record);
    const longtitude = resolveLongitude(record);

    return {
        _id: record._id,
        locationId: record.locationId,
        address: resolveAddress(record),
        name: resolveName(record),
        latitude,
        longtitude,
        // Keep longitude alias for frontend map compatibility.
        longitude: longtitude,
        postalCode: resolvePostalCode(record),
        status: resolveLocationStatus(record),
        chargingPoints: resolveChargingPoints(record),
        createdAt: record.createdAt,
        updatedAt: record.updatedAt,
    };
}

function resolveChargingPointKey(item = {}, index = 0) {
    const id = normalizeString(item.id);
    const position = normalizeString(item.position);
    const name = normalizeString(item.name);
    return id || position || name || `cp-${index}`;
}

function resolvePlugTypeKey(item = {}, index = 0) {
    const plugType = normalizeString(item.plugType);
    const powerRating = normalizeString(item.powerRating);
    const chargingSpeed = normalizeString(item.chargingSpeed);
    const key = [plugType, powerRating, chargingSpeed].filter(Boolean).join("|");
    return key || `plug-${index}`;
}

function resolveEvIdKey(item = {}, index = 0) {
    const evCpId = normalizeString(item.evCpId);
    const id = normalizeString(item.id);
    return evCpId || id || `ev-${index}`;
}

function mergeChargingPointStatuses(existingPoints = [], incomingPoints = []) {
    const incomingByKey = new Map(
        incomingPoints.map((point, index) => [resolveChargingPointKey(point, index), point])
    );

    return existingPoints.map((existingPoint, pointIndex) => {
        const key = resolveChargingPointKey(existingPoint, pointIndex);
        const incomingPoint = incomingByKey.get(key);

        if (!incomingPoint) {
            return existingPoint;
        }

        const mergedPoint = {
            ...existingPoint,
            status: incomingPoint.status,
        };

        const incomingPlugByKey = new Map(
            (Array.isArray(incomingPoint.plugTypes) ? incomingPoint.plugTypes : [])
                .map((plugType, plugIndex) => [resolvePlugTypeKey(plugType, plugIndex), plugType])
        );

        mergedPoint.plugTypes = (Array.isArray(existingPoint.plugTypes) ? existingPoint.plugTypes : []).map((existingPlug, plugIndex) => {
            const plugKey = resolvePlugTypeKey(existingPlug, plugIndex);
            const incomingPlug = incomingPlugByKey.get(plugKey);

            if (!incomingPlug) {
                return existingPlug;
            }

            const mergedPlug = { ...existingPlug };

            const incomingEvByKey = new Map(
                (Array.isArray(incomingPlug.evIds) ? incomingPlug.evIds : [])
                    .map((evId, evIndex) => [resolveEvIdKey(evId, evIndex), evId])
            );

            mergedPlug.evIds = (Array.isArray(existingPlug.evIds) ? existingPlug.evIds : []).map((existingEv, evIndex) => {
                const evKey = resolveEvIdKey(existingEv, evIndex);
                const incomingEv = incomingEvByKey.get(evKey);

                if (!incomingEv) {
                    return existingEv;
                }

                return {
                    ...existingEv,
                    status: incomingEv.status,
                };
            });

            return mergedPlug;
        });

        return mergedPoint;
    });
}

async function syncEVChargingPointsFull() {
    if (isFullSyncRunning) {
        return { updated: 0, skipped: true };
    }

    isFullSyncRunning = true;

    try {
        const result = await syncEVChargingPointsFullSeed();
        lastFullSyncAt = new Date().toISOString();
        return result;
    } finally {
        isFullSyncRunning = false;
    }
}

async function syncEVChargingPointStatusOnly() {
    if (isStatusSyncRunning) {
        return { updated: 0, skipped: true };
    }

    isStatusSyncRunning = true;

    try {
        const batchResult = await fetchEVChargingPointsBatch();
        const items = Array.isArray(batchResult?.items) ? batchResult.items : [];
        if (!Array.isArray(items) || items.length === 0) {
            return { updated: 0, skipped: false };
        }

        const normalizedStatuses = items
            .map((item, index) => normalizeEVChargingLocation(item, index))
            .filter((item) => item.locationId && hasValidCoordinates(item))
            .map((item) => {
                if (!item.locationId) {
                    return null;
                }

                return {
                    locationId: item.locationId,
                    status: item.status,
                    chargingPoints: item.chargingPoints,
                    latitude: item.latitude,
                    longtitude: item.longtitude,
                };
            })
            .filter(Boolean);

        if (normalizedStatuses.length === 0) {
            return { updated: 0, skipped: false };
        }

        const locationIds = normalizedStatuses.map((item) => item.locationId);
        const existingRecords = await EVChargingPoint.find(
            { locationId: { $in: locationIds } },
            { locationId: 1, chargingPoints: 1 }
        ).lean();
        const existingByLocationId = new Map(existingRecords.map((record) => [record.locationId, record]));

        await EVChargingPoint.bulkWrite(
            normalizedStatuses.map((item) => ({
                updateOne: {
                    filter: { locationId: item.locationId },
                    // IMPORTANT: scheduled job updates only status fields as requested.
                    update: {
                        $set: {
                            status: item.status,
                            chargingPoints: mergeChargingPointStatuses(
                                existingByLocationId.get(item.locationId)?.chargingPoints || [],
                                item.chargingPoints || []
                            ),
                            latitude: item.latitude,
                            longtitude: item.longtitude,
                        }
                    },
                    upsert: false,
                }
            })),
            { ordered: false }
        );

        lastStatusSyncAt = new Date().toISOString();
        return { updated: normalizedStatuses.length, skipped: false };
    } finally {
        isStatusSyncRunning = false;
    }
}

const getEVChargingPointsHandlerJSON = async (req, res) => {
    try {
        const records = await EVChargingPoint.find({
            latitude: { $ne: null, $type: "number" },
            longtitude: { $ne: null, $type: "number" }
        }).sort({ name: 1, locationId: 1 }).lean();

        const items = records
            .map((record) => toPublicEVItem(record))
            .filter((item) => hasValidCoordinates(item));

        return res.status(200).json({
            lastFullSyncAt,
            lastStatusSyncAt,
            items,
        });
    } catch (error) {
        return res.status(500).json({ message: error.message });
    }
};

function startEVChargingSyncJobs() {
    if (hasInitializedEVChargingSync) {
        return;
    }

    hasInitializedEVChargingSync = true;

    cron.schedule("*/5 * * * *", () => {
        syncEVChargingPointStatusOnly().catch((error) => {
            console.error(`[EVChargingPoints] status sync failed: ${error.message}`);
        });
    });
}

module.exports = {
    getEVChargingPointsHandlerJSON,
    startEVChargingSyncJobs,
    syncEVChargingPointsFull,
    syncEVChargingPointStatusOnly,
};