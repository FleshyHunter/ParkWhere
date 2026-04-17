const cron = require("node-cron");
const fetchLTALiveCarparkAvailability = require("../middleware/fetchLTALiveCarparkAvailability");
const HDBCarparkInformation = require("../models/hdbCarparkInformation.models");
const CarparkRates = require("../models/carparkRates.models");
const URAParkingPlace = require("../models/uraParkingPlace.models");
const { syncLTACarparkData, syncGenericCarparkData } = require("../models/createInitialData");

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

function buildCombinedCarparkListing({ hdbItems, uraItems, ltaItems, lastUpdated }) {
    const hdbAvailabilityMap = buildAvailabilityMap(ltaItems, 'HDB');
    const uraAvailabilityMap = buildAvailabilityMap(ltaItems, 'URA');

    const hdbListings = hdbItems.map((item) => {
        const code = normalizeCarparkCode(item?.car_park_no);
        const live = hdbAvailabilityMap.get(code) || null;
        const lotMetrics = extractLotMetrics(live);

        return {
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
    });

    const uraListings = uraItems.map((item) => {
        const code = normalizeCarparkCode(item?.ppCode);
        const live = uraAvailabilityMap.get(code) || null;
        const lotMetrics = extractLotMetrics(live, {
            totalCarLots: toNumberOrNull(item?.noCar),
            totalMotorcycleLots: toNumberOrNull(item?.noMotorcycle),
            totalHeavyCarLots: toNumberOrNull(item?.noHeavyVehicle)
        });

        return {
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
        const [hdbItems, uraItems] = await Promise.all([
            HDBCarparkInformation.find({}).lean(),
            URAParkingPlace.find({}).lean()
        ]);

        res.json(buildCombinedCarparkListing({
            hdbItems,
            uraItems,
            ltaItems: cachedLTALiveCarparkAvailability.items,
            lastUpdated: cachedLTALiveCarparkAvailability.lastUpdated
        }));
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
};

module.exports = {
    getLTALiveCarparkAvailabilityHandler,
    getHDBCarparkInformationHandler,
    getCarparkRatesHandler,
    getURAParkingPlacesDBHandler,
    getCombinedCarparkListingsHandler
};
