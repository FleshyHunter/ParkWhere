const cron = require("node-cron");
const fetchLTALiveCarparkAvailability = require("../middleware/fetchLTALiveCarparkAvailability");
const HDBCarparkInformation = require("../models/hdbCarparkInformation.models");
const CarparkRates = require("../models/carparkRates.models");
const URAParkingPlace = require("../models/uraParkingPlace.models");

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

function toNumberOrNull(value) {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
}

function buildAvailabilityMap(items, agency) {
    return items.reduce((map, item) => {
        const itemAgency = normalizeAgency(item?.Agency);
        const itemCode = normalizeCarparkCode(item?.CarParkID);
        const itemLotType = normalizeAgency(item?.LotType);

        if (!itemCode || itemAgency !== agency || (itemLotType && itemLotType !== 'C')) {
            return map;
        }

        map.set(itemCode, {
            code: itemCode,
            area: item?.Area || null,
            development: item?.Development || null,
            availableLots: toNumberOrNull(item?.AvailableLots),
            totalLots: toNumberOrNull(item?.TotalLots),
            agency: itemAgency,
            latitude: toNumberOrNull(item?.Latitude),
            longitude: toNumberOrNull(item?.Longitude)
        });

        return map;
    }, new Map());
}

function buildCombinedCarparkListing({ hdbItems, uraItems, ltaItems, lastUpdated }) {
    const hdbAvailabilityMap = buildAvailabilityMap(ltaItems, 'HDB');
    const uraAvailabilityMap = buildAvailabilityMap(ltaItems, 'URA');

    const hdbListings = hdbItems.map((item) => {
        const code = normalizeCarparkCode(item?.car_park_no);
        const live = hdbAvailabilityMap.get(code) || null;

        return {
            source: 'HDB',
            code,
            title: item?.address || code,
            subtitle: item?.car_park_type || null,
            address: item?.address || null,
            area: live?.area || null,
            availableLots: live?.availableLots ?? null,
            totalLots: live?.totalLots ?? null,
            liveDataAvailable: Boolean(live),
            latitude: live?.latitude ?? null,
            longitude: live?.longitude ?? null,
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

        return {
            source: 'URA',
            code,
            title: item?.development || code,
            subtitle: live?.area || null,
            address: null,
            area: live?.area || null,
            availableLots: live?.availableLots ?? null,
            totalLots: live?.totalLots ?? toNumberOrNull(item?.noCar),
            liveDataAvailable: Boolean(live),
            latitude: live?.latitude ?? toNumberOrNull(item?.latitude),
            longitude: live?.longitude ?? toNumberOrNull(item?.longitude),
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
            const [Latitude, Longitude] = Location.split(" ").map(Number);

            return {
                ...rest,
                Latitude,
                Longitude
            };
        }); // Split Location into Latitude and Longitude and convert them to number type, and remove Location from each item record.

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