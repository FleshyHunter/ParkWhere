const axios = require("axios");

function normalizeString(value) {
    return String(value || "").trim();
}

function extractBatchDownloadUrl(payload) {
    const directValue = payload?.value;

    if (typeof directValue === "string" && /^https?:\/\//i.test(directValue)) {
        return directValue;
    }

    if (Array.isArray(directValue)) {
        for (const item of directValue) {
            const candidate = normalizeString(item?.Link || item?.link || item?.URL || item?.url);
            if (/^https?:\/\//i.test(candidate)) {
                return candidate;
            }
        }
    }

    if (directValue && typeof directValue === "object") {
        const candidate = normalizeString(directValue?.Link || directValue?.link || directValue?.URL || directValue?.url);
        if (/^https?:\/\//i.test(candidate)) {
            return candidate;
        }
    }

    return "";
}

function extractBatchEVLocations(payload) {
    if (Array.isArray(payload?.value?.evLocationsData)) {
        return payload.value.evLocationsData;
    }

    if (Array.isArray(payload?.evLocationsData)) {
        return payload.evLocationsData;
    }

    if (Array.isArray(payload?.value)) {
        return payload.value;
    }

    if (Array.isArray(payload)) {
        return payload;
    }

    return [];
}

async function fetchEVChargingPointsBatch() {
    console.log(`[${new Date().toLocaleTimeString()}] [LTA EVCBatch] Fetching batch link...`);

    const batchLinkResponse = await axios.get(
        "https://datamall2.mytransport.sg/ltaodataservice/EVCBatch",
        {
            headers: {
                AccountKey: process.env.LTA_DATAMALL_KEY,
                accept: "application/json",
            },
        }
    );

    const batchDownloadUrl = extractBatchDownloadUrl(batchLinkResponse.data);

    if (!batchDownloadUrl) {
        throw new Error("EVCBatch response did not contain a valid download URL.");
    }

    console.log(`[${new Date().toLocaleTimeString()}] [LTA EVCBatch] Downloading batch data...`);

    const batchDataResponse = await axios.get(batchDownloadUrl, {
        headers: {
            accept: "application/json",
        },
    });

    const items = extractBatchEVLocations(batchDataResponse.data);

    console.log(`[${new Date().toLocaleTimeString()}] [LTA EVCBatch] Batch dataset loaded (${items.length} records).`);

    return {
        downloadUrl: batchDownloadUrl,
        items,
    };
}

module.exports = fetchEVChargingPointsBatch;