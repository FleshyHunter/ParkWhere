const express = require('express');
const cron = require('node-cron');
const router = express.Router();

const fetchLTALiveCarparkAvailability = require("../middleware/fetchLTALiveCarparkAvailability");

// This variable stays in memory as long as the server is running
let cachedCarparkData = {
    lastUpdated: null,
    items: []
};

async function getCarparkData() {
    const data = await fetchLTALiveCarparkAvailability();
    
    if (data) {
        const updatedCarparks = carparks.map(({ Location, ...rest }) => {
            const [Latitude, Longitude] = Location.split(" ").map(Number);

            return {
                ...rest,
                Latitude,
                Longitude
            };
        }); // Split Location into Latitude and Longitude and convert them to number type, and remove Location from each item record.

        cachedCarparkData.items = updatedCarparks;
        cachedCarparkData.lastUpdated = new Date().toISOString();
        console.log(`Carpark real-time data updated at ${cachedCarparkData.lastUpdated}`);
    }
}

cron.schedule('* * * * *', getCarparkData); // Calls getCarparkData every 1 minute

// Run getCarparkData once immediately on startup so that cachedCarparkData isn't empty
getCarparkData();

// Create an API endpoint to view cachedCarparkData
router.get('/live', async (req, res) => {
    res.json(cachedCarparkData);
});

module.exports = router;
