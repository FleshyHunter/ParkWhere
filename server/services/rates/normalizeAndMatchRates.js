const LTA_DATASET_SOURCE_URL = 'https://data.gov.sg/datasets/d_9f6056bdb6b1dfba57f063593e4f34ae/view';

function normalizeSafeName(value) {
    return String(value || '')
        .trim()
        .toUpperCase()
        .replace(/&/g, ' AND ')
        .replace(/[^A-Z0-9 ]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
}

function normalizeCode(value) {
    const normalized = String(value || '').trim().toUpperCase();
    return normalized || null;
}

function addToIndex(indexMap, source, code, rawName) {
    const normalizedName = normalizeSafeName(rawName);
    const normalizedCode = normalizeCode(code);

    if (!normalizedName || !normalizedCode) {
        return;
    }

    if (!indexMap[source].has(normalizedName)) {
        indexMap[source].set(normalizedName, []);
    }

    const candidates = indexMap[source].get(normalizedName);
    const alreadyExists = candidates.some((candidate) => candidate.code === normalizedCode);
    if (!alreadyExists) {
        candidates.push({
            source,
            code: normalizedCode,
            rawName: String(rawName || '').trim() || null
        });
    }
}

function buildSourceNameIndexes({ hdbItems = [], uraItems = [], ltaItems = [] } = {}) {
    const indexes = {
        HDB: new Map(),
        URA: new Map(),
        LTA: new Map()
    };

    hdbItems.forEach((item) => {
        addToIndex(indexes, 'HDB', item?.car_park_no, item?.address);
    });

    uraItems.forEach((item) => {
        addToIndex(indexes, 'URA', item?.ppCode, item?.development);
    });

    ltaItems.forEach((item) => {
        addToIndex(indexes, 'LTA', item?.CarParkID, item?.Development);
        addToIndex(indexes, 'LTA', item?.CarParkID, item?.Area);
    });

    return indexes;
}

function mapLtaDatasetRateToCarparks(ltaRates = [], nameIndexes = {}) {
    const sourceOrder = ['HDB', 'URA', 'LTA'];
    const records = [];

    const summary = {
        fetched: ltaRates.length,
        matchedRows: 0,
        unmatchedRows: 0,
        ambiguousRows: 0,
        insertedCandidates: 0,
        matchedBySource: {
            HDB: 0,
            URA: 0,
            LTA: 0
        }
    };

    ltaRates.forEach((rateRow) => {
        const normalizedName = normalizeSafeName(rateRow?.rawName);
        if (!normalizedName) {
            summary.unmatchedRows += 1;
            return;
        }

        let hasDeterministicMatch = false;
        let hasAmbiguousMatch = false;

        sourceOrder.forEach((source) => {
            const sourceIndex = nameIndexes[source];
            if (!sourceIndex || !sourceIndex.has(normalizedName)) {
                return;
            }

            const matches = sourceIndex.get(normalizedName);
            if (matches.length === 1) {
                const match = matches[0];
                hasDeterministicMatch = true;
                summary.matchedBySource[source] += 1;

                records.push({
                    carparkSource: source,
                    carparkCode: match.code,
                    vehicleType: 'GENERAL',
                    provider: 'LTA_DATASET',
                    matchMethod: 'exact_name',
                    matchConfidence: 1,
                    rawName: rateRow?.rawName || null,
                    normalizedName,
                    category: rateRow?.category || null,
                    weekdaysRate1: rateRow?.weekdaysRate1 || null,
                    weekdaysRate2: rateRow?.weekdaysRate2 || null,
                    saturdayRate: rateRow?.saturdayRate || null,
                    sundayPublicHolidayRate: rateRow?.sundayPublicHolidayRate || null,
                    structuredRules: null,
                    sourceUrl: rateRow?.sourceUrl || LTA_DATASET_SOURCE_URL
                });
            } else if (matches.length > 1) {
                hasAmbiguousMatch = true;
            }
        });

        if (hasDeterministicMatch) {
            summary.matchedRows += 1;
        } else {
            summary.unmatchedRows += 1;
        }

        if (hasAmbiguousMatch) {
            summary.ambiguousRows += 1;
        }
    });

    summary.insertedCandidates = records.length;

    return { records, summary };
}

module.exports = {
    normalizeSafeName,
    buildSourceNameIndexes,
    mapLtaDatasetRateToCarparks
};
