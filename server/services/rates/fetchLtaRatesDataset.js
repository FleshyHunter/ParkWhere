const fs = require('fs/promises');
const path = require('path');
const { parse } = require('csv-parse/sync');

const LTA_DATASET_SOURCE_URL = 'https://data.gov.sg/datasets/d_9f6056bdb6b1dfba57f063593e4f34ae/view';

function normalizeRateField(value) {
    const normalized = String(value || '').trim();
    return normalized || null;
}

async function fetchLtaRatesDataset() {
    const csvPath = path.join(__dirname, '..', '..', 'data', 'CarparkRates.csv');
    const csvContent = await fs.readFile(csvPath, 'utf-8');
    const records = parse(csvContent, {
        columns: true,
        skip_empty_lines: true,
        trim: true
    });

    return records
        .map((record) => ({
            rawName: normalizeRateField(record.carpark),
            category: normalizeRateField(record.category),
            weekdaysRate1: normalizeRateField(record.weekdays_rate_1),
            weekdaysRate2: normalizeRateField(record.weekdays_rate_2),
            saturdayRate: normalizeRateField(record.saturday_rate),
            sundayPublicHolidayRate: normalizeRateField(record.sunday_publicholiday_rate),
            sourceUrl: LTA_DATASET_SOURCE_URL
        }))
        .filter((record) => record.rawName);
}

module.exports = fetchLtaRatesDataset;
