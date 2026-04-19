const cron = require("node-cron");
const fetchLTALiveCarparkAvailability = require("../middleware/fetchLTALiveCarparkAvailability");
const HDBCarparkInformation = require("../models/hdbCarparkInformation.models");
const HDBSpecialCarparkRate = require("../models/hdbSpecialCarparkRate.models");
const URAParkingPlace = require("../models/uraParkingPlace.models");
const GenericCarpark = require("../models/genericcarpark.models");
const LTACarparkRate = require("../models/ltaCarparkRate.models");
const URACarparkRate = require("../models/uraCarparkRate.models");
const CustomCarpark = require("../models/customCarpark.models");
const CustomCarparkRate = require("../models/customCarparkRate.models");
const { syncLTACarparkData, syncGenericCarparkData } = require("../models/createInitialData");

const VALID_CARPARK_SOURCES = new Set(['HDB', 'URA', 'LTA', 'CUSTOM']);
const HDB_SPECIAL_PARKING_RATE = '$1.20 per half-hour\n\n(7:00am to 5:00pm, Monday to Saturday)\n\n$0.60 per half-hour\n\n(Other hours)';
const HDB_STANDARD_PARKING_RATE = '$0.60 per half-hour';

// This variable stays in memory as long as the server is running
let cachedLTALiveCarparkAvailability = {
    lastUpdated: null,
    items: []
};

function normalizeCarparkCode(value) {
    return String(value || '').trim().toUpperCase();
}

function normalizeAgency(value) {
    return String(value || '').trim().toUpperCase();
}

function normalizeComparableText(value) {
    return String(value || '')
        .trim()
        .toUpperCase()
        .replace(/\s+/g, ' ');
}

function normalizeLotType(value) {
    const normalized = normalizeAgency(value);
    return ['C', 'Y', 'H'].includes(normalized) ? normalized : null;
}

const LTA_AREA_NAME_OVERRIDES = {
    'HARBFRONT': 'Harbourfront',
};

function normalizeAreaName(value) {
    if (value == null) return value;
    const str = String(value).trim();
    if (!str) return str;
    const override = LTA_AREA_NAME_OVERRIDES[str.toUpperCase()];
    return override || str;
}

function toNumberOrNull(value) {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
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

        if (!existing.area && item?.Area) existing.area = normalizeAreaName(item.Area);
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

function getHdbParkingRate(code, hdbSpecialRateCodes = new Set()) {
    return hdbSpecialRateCodes.has(normalizeCarparkCode(code))
        ? HDB_SPECIAL_PARKING_RATE
        : HDB_STANDARD_PARKING_RATE;
}

// Drop generic carparks whose linked source record has been soft-deleted by an
// admin. Inactive carparks (`published === false`) are intentionally NOT
// filtered out — they're surfaced publicly with an inactive reason badge so
// drivers see *why* the carpark is unavailable instead of having it disappear.
function isSourceRecordVisible(rec) {
    if (!rec) return false;
    if (rec.deleted) return false;
    return true;
}

function filterVisibleGenericItems(genericItems = []) {
    return genericItems.filter((gc) => {
        if (gc?.hdbCarparkInformationId) return isSourceRecordVisible(gc.hdbCarparkInformationId);
        if (gc?.uraParkingPlaceId) return isSourceRecordVisible(gc.uraParkingPlaceId);
        if (gc?.ltaCarparkId) return isSourceRecordVisible(gc.ltaCarparkId);
        return false;
    });
}

function buildListingFromGenericCarpark(genericCarpark = {}, availabilityMaps = {}, options = {}) {
    const hdbItem = genericCarpark?.hdbCarparkInformationId || null;
    const uraItem = genericCarpark?.uraParkingPlaceId || null;
    const ltaItem = genericCarpark?.ltaCarparkId || null;
    const hdbSpecialRateCodes = options.hdbSpecialRateCodes || new Set();

    if (hdbItem) {
        const code = normalizeCarparkCode(hdbItem?.car_park_no);
        const live = availabilityMaps.hdb?.get(code) || null;
        const lotMetrics = extractLotMetrics(live);

        return {
            source: 'HDB',
            code,
            title: hdbItem?.displayNameOverride || hdbItem?.address || code,
            subtitle: hdbItem?.car_park_type || null,
            address: hdbItem?.address || null,
            area: live?.area || null,
            availableLots: lotMetrics.availableCarLots,
            totalLots: lotMetrics.totalCarLots,
            liveDataAvailable: Boolean(live),
            latitude: live?.latitude ?? null,
            longitude: live?.longitude ?? null,
            genericCarparkId: String(genericCarpark?._id || ''),
            inactive: hdbItem?.published === false,
            inactiveReason: hdbItem?.inactiveReason || null,
            ...lotMetrics,
            attributes: {
                parkingRate: getHdbParkingRate(code, hdbSpecialRateCodes),
                shortTermParking: hdbItem?.short_term_parking || null,
                freeParking: hdbItem?.free_parking || null,
                nightParking: hdbItem?.night_parking || null,
                parkingSystem: hdbItem?.type_of_parking_system || null,
                gantryHeight: hdbItem?.gantry_height ?? null,
                basement: hdbItem?.car_park_basement || null
            }
        };
    }

    if (uraItem) {
        const code = normalizeCarparkCode(uraItem?.ppCode);
        const live = availabilityMaps.ura?.get(code) || null;
        const lotMetrics = extractLotMetrics(live, {
            totalCarLots: toNumberOrNull(uraItem?.noCar),
            totalMotorcycleLots: toNumberOrNull(uraItem?.noMotorcycle),
            totalHeavyCarLots: toNumberOrNull(uraItem?.noHeavyVehicle)
        });

        return {
            source: 'URA',
            code,
            title: uraItem?.displayNameOverride || uraItem?.development || code,
            subtitle: live?.area || null,
            address: null,
            area: live?.area || null,
            availableLots: lotMetrics.availableCarLots,
            totalLots: lotMetrics.totalCarLots,
            liveDataAvailable: Boolean(live),
            latitude: live?.latitude ?? toNumberOrNull(uraItem?.latitude),
            longitude: live?.longitude ?? toNumberOrNull(uraItem?.longitude),
            genericCarparkId: String(genericCarpark?._id || ''),
            inactive: uraItem?.published === false,
            inactiveReason: uraItem?.inactiveReason || null,
            ...lotMetrics,
            attributes: {
                development: uraItem?.development || null,
                heavyVehicleLots: uraItem?.noHeavyVehicle ?? null,
                motorcycleLots: uraItem?.noMotorcycle ?? null,
                sourceUpdatedAt: uraItem?.sourceUpdatedAt || null
            }
        };
    }

    if (ltaItem) {
        const code = normalizeCarparkCode(ltaItem?.CarParkID);
        const live = availabilityMaps.lta?.get(code) || null;
        const lotMetrics = extractLotMetrics(live);

        const normalizedLtaArea = normalizeAreaName(ltaItem?.Area);
        return {
            source: 'LTA',
            code,
            title: ltaItem?.displayNameOverride || ltaItem?.Development || normalizedLtaArea || code,
            subtitle: normalizedLtaArea || null,
            address: null,
            area: normalizedLtaArea || live?.area || null,
            availableLots: lotMetrics.availableCarLots,
            totalLots: lotMetrics.totalCarLots,
            liveDataAvailable: Boolean(live),
            latitude: live?.latitude ?? toNumberOrNull(ltaItem?.Latitude),
            longitude: live?.longitude ?? toNumberOrNull(ltaItem?.Longitude),
            genericCarparkId: String(genericCarpark?._id || ''),
            inactive: ltaItem?.published === false,
            inactiveReason: ltaItem?.inactiveReason || null,
            ...lotMetrics,
            attributes: {
                agency: ltaItem?.Agency || null,
                development: ltaItem?.Development || null
            }
        };
    }

    return null;
}

function buildListingFromCustomCarpark(customItem = {}) {
    const code = normalizeCarparkCode(customItem?.code);
    return {
        source: 'CUSTOM',
        // Which real source's display shape this custom carpark mimics —
        // drives the details page's facility-field rendering.
        carparkStructure: customItem?.carparkStructure || null,
        code,
        title: customItem?.name || customItem?.address || code,
        subtitle: customItem?.carParkType || null,
        address: customItem?.address || null,
        area: customItem?.area || null,
        availableLots: customItem?.availableCarLots ?? null,
        totalLots: customItem?.totalCarLots ?? null,
        availableCarLots: customItem?.availableCarLots ?? null,
        totalCarLots: customItem?.totalCarLots ?? null,
        availableMotorcycleLots: customItem?.availableMotorcycleLots ?? null,
        totalMotorcycleLots: customItem?.totalMotorcycleLots ?? null,
        availableHeavyCarLots: customItem?.availableHeavyCarLots ?? null,
        totalHeavyCarLots: customItem?.totalHeavyCarLots ?? null,
        liveDataAvailable: false,
        availabilityStatus: customItem?.availableCarLots != null ? 'static_only' : 'none',
        lotAvailabilityStatus: {
            car: customItem?.availableCarLots != null ? 'static_only' : 'none',
            motorcycle: customItem?.availableMotorcycleLots != null ? 'static_only' : 'none',
            heavy: customItem?.availableHeavyCarLots != null ? 'static_only' : 'none'
        },
        latitude: customItem?.latitude ?? null,
        longitude: customItem?.longitude ?? null,
        genericCarparkId: '',
        customCarparkId: String(customItem?._id || ''),
        inactive: customItem?.published === false,
        inactiveReason: customItem?.inactiveReason || null,
        attributes: {
            carParkType: customItem?.carParkType || null,
            parkingSystem: customItem?.parkingSystem || null,
            shortTermParking: customItem?.shortTermParking || null,
            nightParking: customItem?.nightParking || null,
            freeParking: customItem?.freeParking || null,
            gantryHeight: customItem?.gantryHeight ?? null
        }
    };
}

function buildCombinedCarparkListing({ genericItems, ltaItems, lastUpdated, hdbSpecialRateCodes, customItems = [] }) {
    const availabilityMaps = {
        hdb: buildAvailabilityMap(ltaItems, 'HDB'),
        ura: buildAvailabilityMap(ltaItems, 'URA'),
        lta: buildAvailabilityMap(ltaItems, 'LTA')
    };

    const listings = genericItems
        .map((item) => buildListingFromGenericCarpark(item, availabilityMaps, { hdbSpecialRateCodes }))
        .filter(Boolean);

    customItems.forEach((item) => {
        listings.push(buildListingFromCustomCarpark(item));
    });

    const summary = listings.reduce((accumulator, item) => {
        accumulator.totalItems += 1;
        if (item.source === 'HDB') accumulator.hdbItems += 1;
        if (item.source === 'URA') accumulator.uraItems += 1;
        if (item.source === 'LTA') accumulator.ltaItems += 1;
        if (item.source === 'CUSTOM') accumulator.customItems += 1;
        if (item.liveDataAvailable) accumulator.liveItems += 1;
        return accumulator;
    }, {
        totalItems: 0,
        hdbItems: 0,
        uraItems: 0,
        ltaItems: 0,
        customItems: 0,
        liveItems: 0
    });

    return {
        lastUpdated,
        summary,
        items: listings
    };
}

function buildRelevantRateNames(item = {}) {
    return [...new Set([
        item?.title,
        item?.address,
        item?.area,
        item?.subtitle,
        item?.attributes?.development
    ].map((value) => normalizeComparableText(value)).filter(Boolean))];
}

async function buildRelevantRateData(item = {}) {
    const comparableNames = new Set(buildRelevantRateNames(item));
    const ltaRawRates = await LTACarparkRate.find({}).lean();

    const relevantLtaRawRates = ltaRawRates.filter((rate) => comparableNames.has(normalizeComparableText(rate?.carpark)));

    let relevantUraRawRates = [];
    if (item?.source === 'URA' && item?.code) {
        relevantUraRawRates = await URACarparkRate.find({ ppCode: normalizeCarparkCode(item.code) }).lean();
    }

    return {
        ltaRawRates: relevantLtaRawRates,
        uraRawRates: relevantUraRawRates
    };
}

async function getLTALiveCarparkAvailability({ syncDB = true } = {}) {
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

        // Skip the heavy DB write on Vercel serverless: it causes contention with
        // concurrent browse queries and is unnecessary since the cron never runs
        // there. The in-memory cache is sufficient for a single warm invocation.
        if (syncDB) {
            try {
                syncLTACarparkData(updatedData);
                await syncGenericCarparkData({ sources: ['LTA'] });
            } catch (error) {
                console.error('Failed to sync LTA carparks:', error.message);
            }
        }

        cachedLTALiveCarparkAvailability.items = updatedData;
        cachedLTALiveCarparkAvailability.lastUpdated = new Date().toISOString();
    }
}

let hasInitializedLTASync = false;

function startLTACarparkSyncJob() {
    if (hasInitializedLTASync) {
        return;
    }

    hasInitializedLTASync = true;

    if (process.env.VERCEL) {
        // On Vercel serverless: only fetch from the LTA API to warm the
        // in-memory cache. Skip the DB sync to avoid write contention with
        // concurrent browse queries on cold starts. No cron is scheduled
        // because recurring jobs never fire in serverless environments.
        getLTALiveCarparkAvailability({ syncDB: false });
    } else {
        // On a persistent server: do the full sync (DB write + cache) once
        // immediately, then keep it fresh every minute via cron.
        getLTALiveCarparkAvailability();
        cron.schedule('* * * * *', getLTALiveCarparkAvailability);
    }
}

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

const getLTARawCarparkRatesHandler = async (req, res) => {
    try {
        const items = await LTACarparkRate.find({}).sort({ carpark: 1, category: 1 }).lean();
        res.json({
            lastUpdated: new Date().toISOString(),
            items
        });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
};

const getURARawCarparkRatesHandler = async (req, res) => {
    try {
        const items = await URACarparkRate.find({}).sort({ ppCode: 1, vehCat: 1, startTime: 1 }).lean();
        res.json({
            lastUpdated: new Date().toISOString(),
            items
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
        const [genericItems, hdbSpecialRateItems, customItems] = await Promise.all([
            GenericCarpark.find({})
                .populate('hdbCarparkInformationId')
                .populate('uraParkingPlaceId')
                .populate('ltaCarparkId')
                .lean(),
            HDBSpecialCarparkRate.find({}, { car_park_no: 1 }).lean(),
            // Public listings include both Active (published) and Inactive
            // (published=false with a reason) custom carparks. Only soft-deleted
            // entries are hidden — inactive ones surface with a reason badge.
            CustomCarpark.find({ deleted: null }).lean()
        ]);
        const hdbSpecialRateCodes = new Set(
            hdbSpecialRateItems
                .map((item) => normalizeCarparkCode(item?.car_park_no))
                .filter(Boolean)
        );

        res.json(buildCombinedCarparkListing({
            genericItems: filterVisibleGenericItems(genericItems),
            ltaItems: cachedLTALiveCarparkAvailability.items,
            lastUpdated: cachedLTALiveCarparkAvailability.lastUpdated,
            hdbSpecialRateCodes,
            customItems
        }));
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
};

const getCarparkDetailsHandler = async (req, res) => {
    try {
        const source = normalizeAgency(req.params.source);
        const code = normalizeCarparkCode(req.params.code);

        if (!VALID_CARPARK_SOURCES.has(source)) {
            return res.status(400).json({ error: 'Invalid source. Use HDB, URA, LTA, or CUSTOM.' });
        }

        // CUSTOM source: skip the heavy listings roundtrip — admin-created
        // carparks live in their own collection with their own rate rows.
        if (source === 'CUSTOM') {
            // Drafts (published=false) are hidden from the public details
            // endpoint too — otherwise a direct URL would leak unpublished
            // carparks. Admins preview via the admin list page which hits the
            // admin endpoint instead.
            const customDoc = await CustomCarpark.findOne({ code, deleted: null }).lean();
            if (!customDoc) {
                return res.status(404).json({ error: 'Carpark not found.' });
            }
            const customRateRows = await CustomCarparkRate
                .find({ carparkId: customDoc._id })
                .sort({ orderIndex: 1 })
                .lean();
            return res.json({
                lastUpdated: customDoc.updatedAt || customDoc.createdAt || null,
                item: buildListingFromCustomCarpark(customDoc),
                rates: {
                    ltaRawRates: [],
                    uraRawRates: [],
                    customRateRows
                }
            });
        }

        const [genericItems, hdbSpecialRateItems] = await Promise.all([
            GenericCarpark.find({})
                .populate('hdbCarparkInformationId')
                .populate('uraParkingPlaceId')
                .populate('ltaCarparkId')
                .lean(),
            HDBSpecialCarparkRate.find({}, { car_park_no: 1 }).lean()
        ]);
        const hdbSpecialRateCodes = new Set(
            hdbSpecialRateItems
                .map((item) => normalizeCarparkCode(item?.car_park_no))
                .filter(Boolean)
        );

        const listings = buildCombinedCarparkListing({
            genericItems: filterVisibleGenericItems(genericItems),
            ltaItems: cachedLTALiveCarparkAvailability.items,
            lastUpdated: cachedLTALiveCarparkAvailability.lastUpdated,
            hdbSpecialRateCodes
        });
        const item = listings.items.find((candidate) => candidate.source === source && candidate.code === code) || null;

        if (!item) {
            return res.status(404).json({ error: 'Carpark not found.' });
        }

        // If the admin authored override rate rows on this source carpark, use
        // them instead of the source rate collection. Override rows are
        // structured as period/time/rate triples — the same shape CUSTOM uses
        // and the same shape the details page already knows how to render.
        const matchingGeneric = filterVisibleGenericItems(genericItems).find((gc) => {
            if (source === 'HDB') return normalizeCarparkCode(gc?.hdbCarparkInformationId?.car_park_no) === code;
            if (source === 'URA') return normalizeCarparkCode(gc?.uraParkingPlaceId?.ppCode) === code;
            if (source === 'LTA') return normalizeCarparkCode(gc?.ltaCarparkId?.CarParkID) === code;
            return false;
        });
        const sourceDoc = matchingGeneric?.hdbCarparkInformationId
            || matchingGeneric?.uraParkingPlaceId
            || matchingGeneric?.ltaCarparkId
            || null;
        const overrideRows = Array.isArray(sourceDoc?.adminRateRowOverrides)
            ? [...sourceDoc.adminRateRowOverrides].sort((a, b) => (a.orderIndex || 0) - (b.orderIndex || 0))
            : [];

        const rates = overrideRows.length > 0
            ? { ltaRawRates: [], uraRawRates: [], customRateRows: overrideRows }
            : await buildRelevantRateData(item);

        return res.json({
            lastUpdated: listings.lastUpdated,
            item,
            rates
        });
    } catch (error) {
        return res.status(500).json({ error: error.message });
    }
};

module.exports = {
    getLTALiveCarparkAvailabilityHandler,
    getHDBCarparkInformationHandler,
    getLTARawCarparkRatesHandler,
    getURARawCarparkRatesHandler,
    getURAParkingPlacesDBHandler,
    getCombinedCarparkListingsHandler,
    getCarparkDetailsHandler,
    startLTACarparkSyncJob
};
