const axios = require("axios");

const datasetId = "d_9bf8620ecfdc8a5f8f77e3f02160af5c";
const url = `https://api-open.data.gov.sg/v1/public/api/datasets/${datasetId}/poll-download`;

async function fetchURAParkingPlaces() {
    let data = null;

    console.log(`[${new Date().toLocaleTimeString()}] [URA Parking Places] Fetching Data...`);

    try {
        const pollResponse = await axios.get(url, {
            headers: {
                "x-api-key": process.env.DATA_GOV_SG_KEY
            }
        });

        if (pollResponse.data.code !== 0) {
            throw new Error(pollResponse.data.errMsg);
        }

        const fetchUrl = pollResponse.data.data.url;

        const response = await axios.get(fetchUrl, {
            headers: {
                "x-api-key": process.env.DATA_GOV_SG_KEY
            }
        });

        data = response.data;

        console.log(`[${new Date().toLocaleTimeString()}] [URA Parking Places] Data Fetched Successfully.`);

    } catch (error) {
        if (error.response) {
            console.error(
                "Request failed:",
                error.response.status,
                error.response.data
            );
        } else {
            console.error("Error:", error.message);
        }
    }

    return data;
}

module.exports = fetchURAParkingPlaces;