const axios = require('axios');

// LTA DataMall TrafficIncidents returns up to 500 records per page. In practice
// Singapore rarely has that many active incidents, but we page anyway to be safe.
async function fetchTrafficIncidents() {
    let skipper = 0;
    const results = [];
    let hasMore = true;

    console.log(`[${new Date().toLocaleTimeString()}] [LTA Traffic Incidents] Fetching Data...`);

    try {
        while (hasMore) {
            const url = `https://datamall2.mytransport.sg/ltaodataservice/TrafficIncidents?$skip=${skipper}`;

            const response = await axios.get(url, {
                headers: {
                    'AccountKey': process.env.LTA_DATAMALL_KEY,
                    'accept': 'application/json'
                }
            });

            const items = response.data?.value;

            if (!items || items.length === 0) {
                hasMore = false;
            } else {
                results.push(...items);
                // The endpoint paginates in blocks of 500.
                if (items.length < 500) {
                    hasMore = false;
                } else {
                    skipper += 500;
                    await new Promise((resolve) => setTimeout(resolve, 300));
                }
            }
        }

        console.log(`[${new Date().toLocaleTimeString()}] [LTA Traffic Incidents] Fetched ${results.length} records.`);
    } catch (error) {
        console.error('[LTA Traffic Incidents] Error:', error.message);
    }

    return results;
}

module.exports = fetchTrafficIncidents;
