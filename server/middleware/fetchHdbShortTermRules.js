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

    return {
        rawHtml: normalizeString(rawHtml),
        nextDataPayload: normalizeString(nextDataPayload)
    };
}

module.exports = fetchHdbShortTermRules;