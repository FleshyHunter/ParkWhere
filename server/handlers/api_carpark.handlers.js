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

module.exports = { getLTALiveCarparkAvailabilityHandler, getHDBCarparkInformationHandler, getCarparkRatesHandler, getURAParkingPlacesDBHandler };