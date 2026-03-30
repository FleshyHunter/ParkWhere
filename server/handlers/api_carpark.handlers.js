const cron = require("node-cron");
const fetchLTALiveCarparkAvailability = require("../middleware/fetchLTALiveCarparkAvailability");
const fetchURAParkingPlaces = require("../middleware/fetchURAParkingPlaces");

// This variable stays in memory as long as the server is running
let cachedLTALiveCarparkAvailability = {
    lastUpdated: null,
    items: []
};

let cachedURAParkingData = {
    lastUpdated: null,
    items: []
};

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

async function getURAParkingPlaces() {
    const data = await fetchURAParkingPlaces();
    
    if (data) {
        let normalizedItems = [];

        if (Array.isArray(data)) {
            normalizedItems = data;
        } else if (Array.isArray(data.features)) {
            normalizedItems = data.features.map((feature) => {
                const props = feature?.properties || {};
                const coords = Array.isArray(feature?.geometry?.coordinates)
                    ? feature.geometry.coordinates
                    : [];

                return {
                    ppCode: props.PP_CODE || null,
                    development: props.PARKING_PL || null,
                    noCar: props.NO_CAR ?? null,
                    noHeavyVehicle: props.NO_H_VEHIC ?? null,
                    noMotorcycle: props.NO_MCYCLE ?? null,
                    incCrc: props.INC_CRC || null,
                    updatedAt: props.FMEL_UPD_D || null,
                    longitude: coords[0] ?? null,
                    latitude: coords[1] ?? null
                };
            });
        }

        cachedURAParkingData.items = normalizedItems;
        cachedURAParkingData.lastUpdated = new Date().toISOString();
    }
}

cron.schedule('* * * * *', getLTALiveCarparkAvailability); // Calls getLTALiveCarparkAvailability every 1 minute
cron.schedule('0 0 * * *', getURAParkingPlaces); // Calls getURAParkingPlaces every midnight

// Run getLTALiveCarparkAvailability once immediately on startup so that cachedCarparkData isn't empty
getLTALiveCarparkAvailability();
getURAParkingPlaces();

const getLTALiveCarparkAvailabilityHandler = async (req, res) => {
    res.json(cachedLTALiveCarparkAvailability);
};

const getURAParkingPlacesHandler = async (req, res) => {
    res.json(cachedURAParkingData);
};

module.exports = { getLTALiveCarparkAvailabilityHandler, getURAParkingPlacesHandler };