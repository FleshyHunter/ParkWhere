const axios = require('axios');

const DEFAULT_URA_DATA_SERVICE_BASE_URL = 'https://eservice.ura.gov.sg/uraDataService';

function normalizeString(value) {
    const normalized = String(value || '').trim();
    return normalized || null;
}

async function fetchUraToken(accessKey, baseUrl) {
    const tokenUrls = [
        `${baseUrl}/insertNewToken/v1`,
        `${baseUrl}/insertNewToken.action`
    ];

    let lastError = null;

    for (const tokenUrl of tokenUrls) {
        try {
            const response = await axios.get(tokenUrl, {
                headers: { AccessKey: accessKey },
                timeout: 20000
            });

            const token = normalizeString(response?.data?.Result || response?.data?.result);
            if (token) {
                return token;
            }
        } catch (error) {
            lastError = error;
        }
    }

    if (lastError) {
        throw lastError;
    }

    throw new Error('Unable to obtain URA data service token.');
}

function normalizeUraRateRow(row) {
    const ppCode = normalizeString(row?.ppCode);
    if (!ppCode) {
        return null;
    }

    return {
        ppCode: ppCode.toUpperCase(),
        ppName: normalizeString(row?.ppName),
        vehCat: normalizeString(row?.vehCat),
        startTime: normalizeString(row?.startTime),
        endTime: normalizeString(row?.endTime),
        weekdayRate: normalizeString(row?.weekdayRate),
        weekdayMin: normalizeString(row?.weekdayMin),
        satdayRate: normalizeString(row?.satdayRate),
        satdayMin: normalizeString(row?.satdayMin),
        sunPHRate: normalizeString(row?.sunPHRate),
        sunPHMin: normalizeString(row?.sunPHMin),
        remarks: normalizeString(row?.remarks),
        parkingSystem: normalizeString(row?.parkingSystem),
        parkCapacity: row?.parkCapacity ?? null
    };
}

async function fetchUraRates() {
    const accessKey = normalizeString(process.env.URA_DATA_SERVICE_API_KEY);
    if (!accessKey) {
        throw new Error('URA_DATA_SERVICE_API_KEY is missing.');
    }

    const baseUrl = String(process.env.URA_DATA_SERVICE_BASE_URL || DEFAULT_URA_DATA_SERVICE_BASE_URL)
        .replace(/\/+$/, '');
    const token = await fetchUraToken(accessKey, baseUrl);

    const detailsUrls = [
        `${baseUrl}/invokeUraDS/v1?service=Car_Park_Details`,
        `${baseUrl}/invokeUraDS?service=Car_Park_Details`
    ];

    let lastError = null;

    for (const detailsUrl of detailsUrls) {
        try {
            const response = await axios.get(detailsUrl, {
                headers: {
                    AccessKey: accessKey,
                    Token: token
                },
                timeout: 30000
            });

            const result = Array.isArray(response?.data?.Result)
                ? response.data.Result
                : Array.isArray(response?.data?.result)
                    ? response.data.result
                    : [];

            return result
                .map((row) => normalizeUraRateRow(row))
                .filter(Boolean);
        } catch (error) {
            lastError = error;
        }
    }

    if (lastError) {
        throw lastError;
    }

    return [];
}

module.exports = fetchUraRates;