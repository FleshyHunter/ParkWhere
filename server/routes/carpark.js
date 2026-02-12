const express = require('express');
const cron = require('node-cron');
const router = express.Router();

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
        cachedURAParkingData.items = data;
        cachedURAParkingData.lastUpdated = new Date().toISOString();
    }
}

cron.schedule('* * * * *', getLTALiveCarparkAvailability); // Calls getLTALiveCarparkAvailability every 1 minute
cron.schedule('* * * * *', getURAParkingPlaces); // Calls getURAParkingPlaces every 1 minute

// Run getLTALiveCarparkAvailability once immediately on startup so that cachedCarparkData isn't empty
// getLTALiveCarparkAvailability();
// getURAParkingPlaces();

// Create an API endpoint to view cachedCarparkData
router.get('/LTALiveCarparkAvailability', async (req, res) => {
    res.json(cachedLTALiveCarparkAvailability);
});

router.get('/URAParkingPlaces', async (req, res) => {
    res.json(cachedURAParkingData);
});

module.exports = router;
