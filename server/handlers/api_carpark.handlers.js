const cron = require("node-cron");
const fetchLTALiveCarparkAvailability = require("../middleware/fetchLTALiveCarparkAvailability");
const HDBCarparkInformation = require("../models/hdbCarparkInformation.models");
const HDBSpecialCarparkRate = require("../models/hdbSpecialCarparkRate.models");
const URAParkingPlace = require("../models/uraParkingPlace.models");
const GenericCarpark = require("../models/genericcarpark.models");
const LTACarparkRate = require("../models/ltaCarparkRate.models");
const URACarparkRate = require("../models/uraCarparkRate.models");
const { syncLTACarparkData, syncGenericCarparkData } = require("../models/createInitialData");

const VALID_CARPARK_SOURCES = new Set(['HDB', 'URA', 'LTA']);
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

function getHdbParkingRate(code, hdbSpecialRateCodes = new Set()) {
    return hdbSpecialRateCodes.has(normalizeCarparkCode(code))
        ? HDB_SPECIAL_PARKING_RATE
        : HDB_STANDARD_PARKING_RATE;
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
            title: hdbItem?.address || code,
            subtitle: hdbItem?.car_park_type || null,
            address: hdbItem?.address || null,
            area: live?.area || null,
            availableLots: lotMetrics.availableCarLots,
            totalLots: lotMetrics.totalCarLots,
            liveDataAvailable: Boolean(live),
            latitude: live?.latitude ?? null,
            longitude: live?.longitude ?? null,
            genericCarparkId: String(genericCarpark?._id || ''),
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
            title: uraItem?.development || code,
            subtitle: live?.area || null,
            address: null,
            area: live?.area || null,
            availableLots: lotMetrics.availableCarLots,
            totalLots: lotMetrics.totalCarLots,
            liveDataAvailable: Boolean(live),
            latitude: live?.latitude ?? toNumberOrNull(uraItem?.latitude),
            longitude: live?.longitude ?? toNumberOrNull(uraItem?.longitude),
            genericCarparkId: String(genericCarpark?._id || ''),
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

        return {
            source: 'LTA',
            code,
            title: ltaItem?.Development || ltaItem?.Area || code,
            subtitle: ltaItem?.Area || null,
            address: null,
            area: ltaItem?.Area || live?.area || null,
            availableLots: lotMetrics.availableCarLots,
            totalLots: lotMetrics.totalCarLots,
            liveDataAvailable: Boolean(live),
            latitude: live?.latitude ?? toNumberOrNull(ltaItem?.Latitude),
            longitude: live?.longitude ?? toNumberOrNull(ltaItem?.Longitude),
            genericCarparkId: String(genericCarpark?._id || ''),
            ...lotMetrics,
            attributes: {
                agency: ltaItem?.Agency || null,
                development: ltaItem?.Development || null
            }
        };
    }

    return null;
}

function buildCombinedCarparkListing({ genericItems, ltaItems, lastUpdated, hdbSpecialRateCodes }) {
    const availabilityMaps = {
        hdb: buildAvailabilityMap(ltaItems, 'HDB'),
        ura: buildAvailabilityMap(ltaItems, 'URA'),
        lta: buildAvailabilityMap(ltaItems, 'LTA')
    };

    const listings = genericItems
        .map((item) => buildListingFromGenericCarpark(item, availabilityMaps, { hdbSpecialRateCodes }))
        .filter(Boolean);

    const summary = listings.reduce((accumulator, item) => {
        accumulator.totalItems += 1;
        if (item.source === 'HDB') accumulator.hdbItems += 1;
        if (item.source === 'URA') accumulator.uraItems += 1;
        if (item.source === 'LTA') accumulator.ltaItems += 1;
        if (item.liveDataAvailable) accumulator.liveItems += 1;
        return accumulator;
    }, {
        totalItems: 0,
        hdbItems: 0,
        uraItems: 0,
        ltaItems: 0,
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

        res.json(buildCombinedCarparkListing({
            genericItems,
            ltaItems: cachedLTALiveCarparkAvailability.items,
            lastUpdated: cachedLTALiveCarparkAvailability.lastUpdated,
            hdbSpecialRateCodes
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
            return res.status(400).json({ error: 'Invalid source. Use HDB, URA, or LTA.' });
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
            genericItems,
            ltaItems: cachedLTALiveCarparkAvailability.items,
            lastUpdated: cachedLTALiveCarparkAvailability.lastUpdated,
            hdbSpecialRateCodes
        });
        const item = listings.items.find((candidate) => candidate.source === source && candidate.code === code) || null;

        if (!item) {
            return res.status(404).json({ error: 'Carpark not found.' });
        }

        const rates = await buildRelevantRateData(item);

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
    getCarparkDetailsHandler
};
