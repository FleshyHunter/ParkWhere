const axios = require('axios');

async function fetchLTALiveCarparkAvailability() {
    let skipper = 0;
    let results = [];
    let hasMore = true;

    console.log(`[${new Date().toLocaleTimeString()}] [LTA Real-Time Carpark Availability] Fetching Data...`);

    try {
        while (hasMore) {
            const url = `https://datamall2.mytransport.sg/ltaodataservice/CarParkAvailabilityv2?$skip=${skipper}`;
            
            const response = await axios.get(url, {
                headers: {
                    'AccountKey': process.env.LTA_DATAMALL_KEY,
                    'accept': 'application/json'
                }
            });

            const items = response.data.value;

            if (!items || items.length === 0) {
                hasMore = false;
            } else {
                results.push(...items);
                skipper += 500;
                // Avoid spamming the LTA server too fast
                await new Promise(resolve => setTimeout(resolve, 300));
            }
        }
        
        console.log(`[${new Date().toLocaleTimeString()}] [LTA Real-Time Carpark Availability] Data Fetched Successfully.`);
    } catch (error) {
        console.error('Error:', error.message);
    }
    
    return results;
}

module.exports = fetchLTALiveCarparkAvailability;