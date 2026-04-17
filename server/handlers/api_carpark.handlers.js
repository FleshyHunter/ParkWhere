const cron = require("node-cron");
const fetchLTALiveCarparkAvailability = require("../middleware/fetchLTALiveCarparkAvailability");
const HDBCarparkInformation = require("../models/hdbCarparkInformation.models");
const CarparkRates = require("../models/carparkRates.models");
const URAParkingPlace = require("../models/uraParkingPlace.models");
const CarparkRate = require("../models/carparkRate.models");
const { syncLTACarparkData, syncGenericCarparkData } = require("../models/createInitialData");
const syncCarparkRates = require("../services/rates/syncCarparkRates");

const VALID_CARPARK_SOURCES = new Set(['HDB', 'URA', 'LTA']);
const VALID_VEHICLE_TYPES = new Set(['CAR', 'MOTORCYCLE', 'HEAVY', 'GENERAL']);
const PROVIDER_PRIORITY_BY_SOURCE = {
    HDB: ['HDB_RULES', 'LTA_DATASET', 'URA_API'],
    URA: ['URA_API', 'LTA_DATASET', 'HDB_RULES'],
    LTA: ['LTA_DATASET', 'URA_API', 'HDB_RULES']
};
const RATE_PROJECTION = {
    carparkSource: 1,
    carparkCode: 1,
    vehicleType: 1,
    provider: 1,
    matchMethod: 1,
    matchConfidence: 1,
    rawName: 1,
    normalizedName: 1,
    category: 1,
    weekdaysRate1: 1,
    weekdaysRate2: 1,
    saturdayRate: 1,
    sundayPublicHolidayRate: 1,
    structuredRules: 1,
    sourceUrl: 1,
    effectiveAt: 1,
    lastSyncedAt: 1,
    createdAt: 1,
    updatedAt: 1
};

// This variable stays in memory as long as the server is running
let cachedLTALiveCarparkAvailability = {
    lastUpdated: null,
    items: []
};
let hasAttemptedRatesBootstrap = false;

function normalizeCarparkCode(value) {
    return String(value || '').trim().toUpperCase();
}

function normalizeAgency(value) {
    return String(value || '').trim().toUpperCase();
}

function normalizeLotType(value) {
    const normalized = normalizeAgency(value);
    return ['C', 'Y', 'H'].includes(normalized) ? normalized : null;
}

function normalizeVehicleType(value) {
    const normalized = String(value || '').trim().toUpperCase();
    return VALID_VEHICLE_TYPES.has(normalized) ? normalized : null;
}

function normalizeRateVehicleKey(value) {
    const normalized = normalizeVehicleType(value);

    if (normalized === 'CAR') return 'car';
    if (normalized === 'MOTORCYCLE') return 'motorcycle';
    if (normalized === 'HEAVY') return 'heavy';
    if (normalized === 'GENERAL') return 'general';
    return null;
}

function parseBooleanQuery(value) {
    const normalized = String(value || '').trim().toLowerCase();
    return normalized === 'true' || normalized === '1' || normalized === 'yes';
}

function toNumberOrNull(value) {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
}

function toEpoch(value) {
    const epoch = new Date(value).getTime();
    return Number.isFinite(epoch) ? epoch : 0;
}

function getProviderPriorityRank(source, provider) {
    const providerOrder = PROVIDER_PRIORITY_BY_SOURCE[source] || [];
    const index = providerOrder.indexOf(String(provider || '').trim());
    return index >= 0 ? index : providerOrder.length + 1;
}

function sortRates(source, rates = [], preferredVehicleType = null) {
    const preferredType = normalizeVehicleType(preferredVehicleType);

    return [...rates].sort((left, right) => {
        if (preferredType) {
            const leftType = normalizeVehicleType(left?.vehicleType);
            const rightType = normalizeVehicleType(right?.vehicleType);
            const leftPreferred = leftType === preferredType ? 0 : leftType === 'GENERAL' ? 1 : 2;
            const rightPreferred = rightType === preferredType ? 0 : rightType === 'GENERAL' ? 1 : 2;

            if (leftPreferred !== rightPreferred) {
                return leftPreferred - rightPreferred;
            }
        }

        const providerRankDiff = getProviderPriorityRank(source, left?.provider) - getProviderPriorityRank(source, right?.provider);
        if (providerRankDiff !== 0) {
            return providerRankDiff;
        }

        const confidenceDiff = (Number(right?.matchConfidence) || 0) - (Number(left?.matchConfidence) || 0);
        if (confidenceDiff !== 0) {
            return confidenceDiff;
        }

        const lastSyncedDiff = toEpoch(right?.lastSyncedAt) - toEpoch(left?.lastSyncedAt);
        if (lastSyncedDiff !== 0) {
            return lastSyncedDiff;
        }

        return toEpoch(right?.createdAt) - toEpoch(left?.createdAt);
    });
}

function formatRateRecord(record, options = {}) {
    const includeStructuredRules = Boolean(options.includeStructuredRules);

    const formatted = {
        carparkSource: record?.carparkSource || null,
        carparkCode: normalizeCarparkCode(record?.carparkCode),
        vehicleType: normalizeVehicleType(record?.vehicleType) || 'GENERAL',
        provider: record?.provider || null,
        matchMethod: record?.matchMethod || null,
        matchConfidence: Number.isFinite(Number(record?.matchConfidence)) ? Number(record.matchConfidence) : null,
        category: record?.category || null,
        weekdaysRate1: record?.weekdaysRate1 || null,
        weekdaysRate2: record?.weekdaysRate2 || null,
        saturdayRate: record?.saturdayRate || null,
        sundayPublicHolidayRate: record?.sundayPublicHolidayRate || null,
        sourceUrl: record?.sourceUrl || null,
        effectiveAt: record?.effectiveAt || null,
        lastSyncedAt: record?.lastSyncedAt || null
    };

    if (includeStructuredRules) {
        formatted.structuredRules = record?.structuredRules ?? null;
    }

    return formatted;
}

function buildRateRecordLookup(rateRecords = []) {
    return rateRecords.reduce((lookup, record) => {
        const source = normalizeAgency(record?.carparkSource);
        const code = normalizeCarparkCode(record?.carparkCode);

        if (!VALID_CARPARK_SOURCES.has(source) || !code) {
            return lookup;
        }

        const key = `${source}:${code}`;
        if (!lookup.has(key)) {
            lookup.set(key, []);
        }

        lookup.get(key).push(record);
        return lookup;
    }, new Map());
}

function initializeRateBuckets() {
    return {
        car: null,
        motorcycle: null,
        heavy: null,
        general: null
    };
}

function findBestRateRecord(source, records = [], vehicleType) {
    const normalizedVehicleType = normalizeVehicleType(vehicleType);
    if (!normalizedVehicleType) {
        return null;
    }

    const targetRates = records.filter((record) => normalizeVehicleType(record?.vehicleType) === normalizedVehicleType);
    const sortedTargetRates = sortRates(source, targetRates, normalizedVehicleType);

    if (sortedTargetRates.length > 0) {
        return {
            record: sortedTargetRates[0],
            usedFallbackGeneral: false
        };
    }

    if (normalizedVehicleType === 'GENERAL') {
        return null;
    }

    const generalRates = records.filter((record) => normalizeVehicleType(record?.vehicleType) === 'GENERAL');
    const sortedGeneralRates = sortRates(source, generalRates, 'GENERAL');

    if (sortedGeneralRates.length > 0) {
        return {
            record: sortedGeneralRates[0],
            usedFallbackGeneral: true
        };
    }

    return null;
}

function buildRateInfoForCarpark(source, code, recordLookup) {
    const key = `${source}:${code}`;
    const records = Array.isArray(recordLookup?.get(key)) ? recordLookup.get(key) : [];
    const hasRates = records.length > 0;

    const rateInfo = {
        hasRates,
        providers: [],
        confidence: null,
        ratesByVehicle: initializeRateBuckets(),
        bestRateSummaryByVehicle: initializeRateBuckets()
    };

    if (!hasRates) {
        return rateInfo;
    }

    const providers = [...new Set(records.map((record) => record?.provider).filter(Boolean))]
        .sort((left, right) => getProviderPriorityRank(source, left) - getProviderPriorityRank(source, right));
    rateInfo.providers = providers;

    const confidenceValues = records
        .map((record) => Number(record?.matchConfidence))
        .filter((value) => Number.isFinite(value));
    rateInfo.confidence = confidenceValues.length > 0 ? Math.max(...confidenceValues) : null;

    const byVehicle = {
        CAR: 'car',
        MOTORCYCLE: 'motorcycle',
        HEAVY: 'heavy',
        GENERAL: 'general'
    };

    Object.entries(byVehicle).forEach(([vehicleType, responseKey]) => {
        const matchingRates = records.filter((record) => normalizeVehicleType(record?.vehicleType) === vehicleType);
        const sortedMatchingRates = sortRates(source, matchingRates, vehicleType);

        rateInfo.ratesByVehicle[responseKey] = sortedMatchingRates.length > 0
            ? sortedMatchingRates.map((record) => formatRateRecord(record))
            : null;

        const best = findBestRateRecord(source, records, vehicleType);
        if (!best) {
            rateInfo.bestRateSummaryByVehicle[responseKey] = null;
            return;
        }

        rateInfo.bestRateSummaryByVehicle[responseKey] = {
            ...formatRateRecord(best.record),
            usedFallbackGeneral: best.usedFallbackGeneral
        };
    });

    return rateInfo;
}

function computeLotStatus(availableLots, totalLots) {
    if (availableLots == null && totalLots == null) {
        return 'none';
    }
    if (availableLots == null && totalLots != null) {
        return 'static_only';
    }
    if (availableLots != null && totalLots == null) {
        return 'live_only';
    }
    return 'live';
}

function buildAvailabilityMap(items, agency) {
    return items.reduce((map, item) => {
        const itemAgency = normalizeAgency(item?.Agency);
        const itemCode = normalizeCarparkCode(item?.CarParkID);
        const itemLotType = normalizeLotType(item?.LotType);

        if (!itemCode || itemAgency !== agency || !itemLotType) {
            return map;
        }

        const existing = map.get(itemCode) || {
            code: itemCode,
            area: null,
            development: null,
            agency: itemAgency,
            latitude: null,
            longitude: null,
            lotsByType: {
                C: { availableLots: null, totalLots: null },
                Y: { availableLots: null, totalLots: null },
                H: { availableLots: null, totalLots: null }
            }
        };

        if (!existing.area && item?.Area) existing.area = item.Area;
        if (!existing.development && item?.Development) existing.development = item.Development;
        if (existing.latitude == null) existing.latitude = toNumberOrNull(item?.Latitude);
        if (existing.longitude == null) existing.longitude = toNumberOrNull(item?.Longitude);

        existing.lotsByType[itemLotType] = {
            availableLots: toNumberOrNull(item?.AvailableLots),
            totalLots: toNumberOrNull(item?.TotalLots)
        };

        map.set(itemCode, existing);

        return map;
    }, new Map());
}

function extractLotMetrics(live, fallbackTotals = {}) {
    const availableCarLots = live?.lotsByType?.C?.availableLots ?? null;
    const availableMotorcycleLots = live?.lotsByType?.Y?.availableLots ?? null;
    const availableHeavyCarLots = live?.lotsByType?.H?.availableLots ?? null;

    const totalCarLots = live?.lotsByType?.C?.totalLots ?? fallbackTotals.totalCarLots ?? null;
    const totalMotorcycleLots = live?.lotsByType?.Y?.totalLots ?? fallbackTotals.totalMotorcycleLots ?? null;
    const totalHeavyCarLots = live?.lotsByType?.H?.totalLots ?? fallbackTotals.totalHeavyCarLots ?? null;

    const carStatus = computeLotStatus(availableCarLots, totalCarLots);
    const motorcycleStatus = computeLotStatus(availableMotorcycleLots, totalMotorcycleLots);
    const heavyCarStatus = computeLotStatus(availableHeavyCarLots, totalHeavyCarLots);

    return {
        availableCarLots,
        totalCarLots,
        availableMotorcycleLots,
        totalMotorcycleLots,
        availableHeavyCarLots,
        totalHeavyCarLots,
        availabilityStatus: carStatus,
        lotAvailabilityStatus: {
            car: carStatus,
            motorcycle: motorcycleStatus,
            heavy: heavyCarStatus
        }
    };
}

function buildCombinedCarparkListing({ hdbItems, uraItems, ltaItems, lastUpdated, includeRates = false, rateRecordLookup = new Map() }) {
    const hdbAvailabilityMap = buildAvailabilityMap(ltaItems, 'HDB');
    const uraAvailabilityMap = buildAvailabilityMap(ltaItems, 'URA');

    const hdbListings = hdbItems.map((item) => {
        const code = normalizeCarparkCode(item?.car_park_no);
        const live = hdbAvailabilityMap.get(code) || null;
        const lotMetrics = extractLotMetrics(live);

        const listing = {
            source: 'HDB',
            code,
            title: item?.address || code,
            subtitle: item?.car_park_type || null,
            address: item?.address || null,
            area: live?.area || null,
            availableLots: lotMetrics.availableCarLots,
            totalLots: lotMetrics.totalCarLots,
            liveDataAvailable: Boolean(live),
            latitude: live?.latitude ?? null,
            longitude: live?.longitude ?? null,
            ...lotMetrics,
            attributes: {
                shortTermParking: item?.short_term_parking || null,
                freeParking: item?.free_parking || null,
                nightParking: item?.night_parking || null,
                parkingSystem: item?.type_of_parking_system || null,
                gantryHeight: item?.gantry_height ?? null,
                basement: item?.car_park_basement || null
            }
        };

        if (includeRates) {
            listing.rateInfo = buildRateInfoForCarpark('HDB', code, rateRecordLookup);
        }

        return listing;
    });

    const uraListings = uraItems.map((item) => {
        const code = normalizeCarparkCode(item?.ppCode);
        const live = uraAvailabilityMap.get(code) || null;
        const lotMetrics = extractLotMetrics(live, {
            totalCarLots: toNumberOrNull(item?.noCar),
            totalMotorcycleLots: toNumberOrNull(item?.noMotorcycle),
            totalHeavyCarLots: toNumberOrNull(item?.noHeavyVehicle)
        });

        const listing = {
            source: 'URA',
            code,
            title: item?.development || code,
            subtitle: live?.area || null,
            address: null,
            area: live?.area || null,
            availableLots: lotMetrics.availableCarLots,
            totalLots: lotMetrics.totalCarLots,
            liveDataAvailable: Boolean(live),
            latitude: live?.latitude ?? toNumberOrNull(item?.latitude),
            longitude: live?.longitude ?? toNumberOrNull(item?.longitude),
            ...lotMetrics,
            attributes: {
                development: item?.development || null,
                heavyVehicleLots: item?.noHeavyVehicle ?? null,
                motorcycleLots: item?.noMotorcycle ?? null,
                sourceUpdatedAt: item?.sourceUpdatedAt || null
            }
        };

        if (includeRates) {
            listing.rateInfo = buildRateInfoForCarpark('URA', code, rateRecordLookup);
        }

        return listing;
    });

    return {
        lastUpdated,
        summary: {
            totalItems: hdbListings.length + uraListings.length,
            hdbItems: hdbListings.length,
            uraItems: uraListings.length,
            liveItems: hdbListings.filter((item) => item.liveDataAvailable).length + uraListings.filter((item) => item.liveDataAvailable).length
        },
        items: [...hdbListings, ...uraListings]
    };
}

async function getLTALiveCarparkAvailability() {
    const data = await fetchLTALiveCarparkAvailability();
    
    if (data) {
        const updatedData = data.map(({ Location, ...rest }) => {
            const [rawLatitude, rawLongitude] = String(Location || '').trim().split(/\s+/);
            const Latitude = toNumberOrNull(rawLatitude);
            const Longitude = toNumberOrNull(rawLongitude);

            return {
                ...rest,
                Latitude,
                Longitude
            };
        }); // Split Location into Latitude and Longitude and convert them to number type, and remove Location from each item record.

        try {
            await syncLTACarparkData(updatedData);
            await syncGenericCarparkData({ sources: ['LTA'] });
        } catch (error) {
            console.error('Failed to sync LTA carparks:', error.message);
        }

        cachedLTALiveCarparkAvailability.items = updatedData;
        cachedLTALiveCarparkAvailability.lastUpdated = new Date().toISOString();
    }
}

cron.schedule('* * * * *', getLTALiveCarparkAvailability); // Calls getLTALiveCarparkAvailability every 1 minute

// Run getLTALiveCarparkAvailability once immediately on startup so that cachedCarparkData isn't empty
getLTALiveCarparkAvailability();

const getLTALiveCarparkAvailabilityHandler = async (req, res) => {
    res.json(cachedLTALiveCarparkAvailability);
};

const getHDBCarparkInformationHandler = async (req, res) => {
    try {
        const items = await HDBCarparkInformation.find({}).lean();
        res.json({
            lastUpdated: new Date().toISOString(),
            items: items
        });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
};

const getCarparkRatesHandler = async (req, res) => {
    try {
        const items = await CarparkRates.find({}).lean();
        res.json({
            lastUpdated: new Date().toISOString(),
            items: items
        });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
};

const getURAParkingPlacesDBHandler = async (req, res) => {
    try {
        const items = await URAParkingPlace.find({}).lean();
        res.json({
            lastUpdated: new Date().toISOString(),
            items: items
        });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
};

const getCombinedCarparkListingsHandler = async (req, res) => {
    try {
        const includeRates = parseBooleanQuery(req.query.includeRates);
        const [hdbItems, uraItems, rateRecords] = await Promise.all([
            HDBCarparkInformation.find({}).lean(),
            URAParkingPlace.find({}).lean(),
            includeRates ? CarparkRate.find({}, RATE_PROJECTION).lean() : Promise.resolve([])
        ]);
        const rateRecordLookup = includeRates ? buildRateRecordLookup(rateRecords) : new Map();

        res.json(buildCombinedCarparkListing({
            hdbItems,
            uraItems,
            ltaItems: cachedLTALiveCarparkAvailability.items,
            lastUpdated: cachedLTALiveCarparkAvailability.lastUpdated,
            includeRates,
            rateRecordLookup
        }));
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
};

const getCarparkRatesBySourceAndCodeHandler = async (req, res) => {
    try {
        const source = normalizeAgency(req.params.source);
        const code = normalizeCarparkCode(req.params.code);

        if (!VALID_CARPARK_SOURCES.has(source)) {
            return res.status(400).json({ error: 'Invalid source. Use HDB, URA, or LTA.' });
        }
        if (!code) {
            return res.status(400).json({ error: 'Invalid carpark code.' });
        }

        const requestedVehicleType = req.query.vehicleType ? normalizeVehicleType(req.query.vehicleType) : null;
        if (req.query.vehicleType && !requestedVehicleType) {
            return res.status(400).json({ error: 'Invalid vehicleType. Use CAR, MOTORCYCLE, HEAVY, or GENERAL.' });
        }

        const allItems = await CarparkRate.find({
            carparkSource: source,
            carparkCode: code
        }, RATE_PROJECTION).lean();
        const sortedItems = sortRates(source, allItems, requestedVehicleType);
        const filteredItems = requestedVehicleType
            ? sortedItems.filter((item) => normalizeVehicleType(item?.vehicleType) === requestedVehicleType)
            : sortedItems;
        const rateRecordLookup = buildRateRecordLookup(allItems);
        const allRateInfo = buildRateInfoForCarpark(source, code, rateRecordLookup);

        let bestRateSummary = allRateInfo.bestRateSummaryByVehicle;
        if (requestedVehicleType) {
            const vehicleKey = normalizeRateVehicleKey(requestedVehicleType);
            bestRateSummary = vehicleKey ? allRateInfo.bestRateSummaryByVehicle[vehicleKey] : null;
        }

        return res.json({
            source,
            code,
            vehicleType: requestedVehicleType || null,
            lastUpdated: new Date().toISOString(),
            totalItems: filteredItems.length,
            providers: allRateInfo.providers,
            confidence: allRateInfo.confidence,
            bestRateSummaryByVehicle: bestRateSummary,
            items: filteredItems.map((item) => formatRateRecord(item, { includeStructuredRules: true }))
        });
    } catch (error) {
        return res.status(500).json({ error: error.message });
    }
};

const getCarparkRatesBulkHandler = async (req, res) => {
    try {
        const pairs = Array.isArray(req.body?.pairs) ? req.body.pairs : null;
        if (!pairs) {
            return res.status(400).json({ error: 'Invalid payload. Provide pairs as an array.' });
        }
        const compact = parseBooleanQuery(req.body?.compact);
        const requestedVehicleType = req.body?.vehicleType ? normalizeVehicleType(req.body?.vehicleType) : null;
        if (req.body?.vehicleType && !requestedVehicleType) {
            return res.status(400).json({ error: 'Invalid vehicleType. Use CAR, MOTORCYCLE, HEAVY, or GENERAL.' });
        }
        const includeBestRateSummary = parseBooleanQuery(
            req.body?.includeBestRateSummary === undefined ? 'true' : req.body?.includeBestRateSummary
        );

        const uniquePairsMap = new Map();

        pairs.forEach((pair) => {
            const source = normalizeAgency(pair?.source);
            const code = normalizeCarparkCode(pair?.code);

            if (!VALID_CARPARK_SOURCES.has(source) || !code) {
                return;
            }

            const key = `${source}:${code}`;
            if (!uniquePairsMap.has(key)) {
                uniquePairsMap.set(key, { source, code });
            }
        });

        const uniquePairs = [...uniquePairsMap.values()];
        if (uniquePairs.length === 0) {
            return res.status(400).json({ error: 'No valid source/code pairs were provided.' });
        }

        const codesBySource = uniquePairs.reduce((accumulator, pair) => {
            if (!accumulator[pair.source]) {
                accumulator[pair.source] = new Set();
            }
            accumulator[pair.source].add(pair.code);
            return accumulator;
        }, {});

        const sourceQueries = Object.entries(codesBySource).map(([source, codeSet]) => ({
            carparkSource: source,
            carparkCode: { $in: [...codeSet] }
        }));

        const vehicleFilter = requestedVehicleType
            ? {
                vehicleType: requestedVehicleType === 'GENERAL'
                    ? { $in: ['GENERAL'] }
                    : { $in: [requestedVehicleType, 'GENERAL'] }
            }
            : {};

        let rateRecords = sourceQueries.length > 0
            ? await CarparkRate.find({ $or: sourceQueries, ...vehicleFilter }, RATE_PROJECTION).lean()
            : [];

        if (sourceQueries.length > 0 && rateRecords.length === 0 && !hasAttemptedRatesBootstrap) {
            hasAttemptedRatesBootstrap = true;
            try {
                console.log('[CarparkRatesSync] bootstrap: attempting on-demand sync from /rates/bulk');
                await syncCarparkRates();
            } catch (syncError) {
                console.error(`[CarparkRatesSync] bootstrap failed: ${syncError?.message || 'Unknown error'}`);
            }

            rateRecords = await CarparkRate.find({ $or: sourceQueries, ...vehicleFilter }, RATE_PROJECTION).lean();
        }

        const rateRecordLookup = buildRateRecordLookup(rateRecords);
        const items = uniquePairs.map((pair) => {
            const fullRateInfo = buildRateInfoForCarpark(pair.source, pair.code, rateRecordLookup);

            if (!compact) {
                return {
                    source: pair.source,
                    code: pair.code,
                    rateInfo: fullRateInfo
                };
            }

            const filteredRatesByVehicle = requestedVehicleType
                ? (() => {
                    const vehicleKey = normalizeRateVehicleKey(requestedVehicleType);
                    const exactRates = vehicleKey ? fullRateInfo.ratesByVehicle?.[vehicleKey] : null;
                    const bestRate = vehicleKey ? fullRateInfo.bestRateSummaryByVehicle?.[vehicleKey] : null;
                    return {
                        [vehicleKey || 'general']: exactRates || (bestRate ? [bestRate] : null)
                    };
                })()
                : fullRateInfo.ratesByVehicle;

            const item = {
                source: pair.source,
                code: pair.code,
                rateInfo: {
                    hasRates: fullRateInfo.hasRates,
                    providers: fullRateInfo.providers,
                    confidence: fullRateInfo.confidence
                },
                ratesByVehicle: filteredRatesByVehicle
            };

            if (includeBestRateSummary) {
                item.bestRateSummaryByVehicle = requestedVehicleType
                    ? (() => {
                        const vehicleKey = normalizeRateVehicleKey(requestedVehicleType);
                        return {
                            [vehicleKey || 'general']: vehicleKey
                                ? fullRateInfo.bestRateSummaryByVehicle?.[vehicleKey] || null
                                : null
                        };
                    })()
                    : fullRateInfo.bestRateSummaryByVehicle;
            }

            return item;
        });

        return res.json({
            lastUpdated: new Date().toISOString(),
            items
        });
    } catch (error) {
        return res.status(500).json({ error: error.message });
    }
};

module.exports = {
    getLTALiveCarparkAvailabilityHandler,
    getHDBCarparkInformationHandler,
    getCarparkRatesHandler,
    getURAParkingPlacesDBHandler,
    getCombinedCarparkListingsHandler,
    getCarparkRatesBySourceAndCodeHandler,
    getCarparkRatesBulkHandler
};
