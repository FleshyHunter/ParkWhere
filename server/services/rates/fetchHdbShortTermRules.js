const axios = require('axios');

const DEFAULT_HDB_SHORT_TERM_RULES_URL = 'https://www.hdb.gov.sg/parking/other-parking-matters/shortterm-parking/shortterm-parking-charges';
const LEGACY_HDB_SHORT_TERM_RULES_URL = 'https://www.hdb.gov.sg/car-parks/shortterm-parking/short-term-parking-charges';

const HDB_REQUEST_HEADERS = {
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/123.0.0.0 Safari/537.36',
    Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
    'Accept-Language': 'en-SG,en;q=0.9',
    Referer: 'https://www.hdb.gov.sg/'
};

function normalizeString(value) {
    const normalized = String(value || '').trim();
    return normalized || null;
}

function htmlToText(html) {
    return String(html || '')
        .replace(/<script[\s\S]*?<\/script>/gi, ' ')
        .replace(/<style[\s\S]*?<\/style>/gi, ' ')
        .replace(/<[^>]+>/g, ' ')
        .replace(/&nbsp;/gi, ' ')
        .replace(/&amp;/gi, '&')
        .replace(/\s+/g, ' ')
        .trim();
}

function extractNextDataPayload(html) {
    const content = String(html || '');
    const marker = '<script id="__NEXT_DATA__" type="application/json">';
    const start = content.indexOf(marker);

    if (start < 0) {
        return '';
    }

    const payloadStart = start + marker.length;
    const end = content.indexOf('</script>', payloadStart);

    if (end < 0) {
        return '';
    }

    return content.slice(payloadStart, end);
}

function findSectionSnippet(text, keywords = [], windowSize = 900) {
    const normalizedText = String(text || '');

    for (const keyword of keywords) {
        const index = normalizedText.toUpperCase().indexOf(keyword.toUpperCase());
        if (index >= 0) {
            return normalizedText.slice(index, Math.min(index + windowSize, normalizedText.length));
        }
    }

    return '';
}

function extractDollarRates(sectionText) {
    const matches = String(sectionText || '').match(/\$\s*\d+(?:\.\d{1,2})?/g) || [];
    return [...new Set(matches.map((item) => item.replace(/\s+/g, ' ').trim()))];
}

function buildVehicleRule(sectionText) {
    const rates = extractDollarRates(sectionText);
    return {
        hasExplicitData: rates.length > 0,
        extractedRates: rates,
        snippet: normalizeString(sectionText),
        weekdaysRate1: rates[0] || null,
        weekdaysRate2: rates[1] || null,
        saturdayRate: rates[2] || rates[0] || null,
        sundayPublicHolidayRate: rates[3] || rates[2] || rates[0] || null
    };
}

async function fetchHdbShortTermRules() {
    const configuredUrl = normalizeString(process.env.HDB_SHORT_TERM_RULES_URL);
    const candidateUrls = configuredUrl
        ? [configuredUrl, DEFAULT_HDB_SHORT_TERM_RULES_URL, LEGACY_HDB_SHORT_TERM_RULES_URL]
        : [DEFAULT_HDB_SHORT_TERM_RULES_URL, LEGACY_HDB_SHORT_TERM_RULES_URL];

    let sourceUrl = null;
    let response = null;
    let lastError = null;

    for (const candidateUrl of candidateUrls) {
        try {
            response = await axios.get(candidateUrl, {
                timeout: 30000,
                headers: HDB_REQUEST_HEADERS
            });
            sourceUrl = candidateUrl;
            break;
        } catch (error) {
            lastError = error;
        }
    }

    if (!response || !sourceUrl) {
        if (lastError) {
            throw lastError;
        }
        throw new Error('Unable to fetch HDB short-term parking rules.');
    }

    const rawHtml = String(response?.data || '');
    const nextDataPayload = extractNextDataPayload(rawHtml);
    const pageText = htmlToText(`${rawHtml} ${nextDataPayload}`);

    const generalSnippet = findSectionSnippet(pageText, [
        'SHORT-TERM PARKING CHARGES',
        'PARKING CHARGES DURING PEAK PERIODS'
    ], 5000);
    const carSnippet = findSectionSnippet(pageText, [
        'SHORT-TERM PARKING CHARGES FOR MOTOR CARS',
        'MOTOR CARS'
    ], 5000);
    const motorcycleSnippet = findSectionSnippet(pageText, [
        'SHORT-TERM PARKING CHARGES FOR MOTORCYCLES',
        'MOTORCYCLES'
    ], 2500);
    const heavySnippet = findSectionSnippet(pageText, [
        'SHORT-TERM PARKING CHARGES FOR HEAVY VEHICLES',
        'HEAVY VEHICLES'
    ], 2500);
    const centralAreaSnippet = findSectionSnippet(pageText, ['CENTRAL AREA', 'CITY AREA'], 3500);

    return {
        sourceUrl,
        fetchedAt: new Date().toISOString(),
        byVehicle: {
            GENERAL: buildVehicleRule(generalSnippet),
            CAR: buildVehicleRule(carSnippet || generalSnippet),
            MOTORCYCLE: buildVehicleRule(motorcycleSnippet),
            HEAVY: buildVehicleRule(heavySnippet)
        },
        areaProfiles: {
            centralArea: buildVehicleRule(centralAreaSnippet)
        },
        rawTextDigest: normalizeString(pageText.slice(0, 2000))
    };
}

module.exports = fetchHdbShortTermRules;
