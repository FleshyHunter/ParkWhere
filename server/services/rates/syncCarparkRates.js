const CarparkRate = require('../../models/carparkRate.models');
const HDBCarparkInformation = require('../../models/hdbCarparkInformation.models');
const URAParkingPlace = require('../../models/uraParkingPlace.models');
const LTACarpark = require('../../models/ltaCarpark.models');
const fetchLtaRatesDataset = require('./fetchLtaRatesDataset');
const fetchUraRates = require('./fetchUraRates');
const fetchHdbShortTermRules = require('./fetchHdbShortTermRules');
const { buildSourceNameIndexes, mapLtaDatasetRateToCarparks } = require('./normalizeAndMatchRates');

function mergeRateText(existingValue, incomingValue) {
    const values = [existingValue, incomingValue]
        .filter(Boolean)
        .flatMap((value) => String(value).split(' | '))
        .map((value) => value.trim())
        .filter(Boolean);

    if (values.length === 0) {
        return null;
    }

    return [...new Set(values)].join(' | ');
}

function ensureVehicleRules(ruleProfile = {}, vehicleType = 'GENERAL') {
    const byVehicle = ruleProfile.byVehicle || {};
    return byVehicle[vehicleType] || byVehicle.GENERAL || {
        weekdaysRate1: null,
        weekdaysRate2: null,
        saturdayRate: null,
        sundayPublicHolidayRate: null,
        hasExplicitData: false,
        extractedRates: []
    };
}

function aggregateUraRateRecords(records = []) {
    const aggregatedMap = new Map();

    records.forEach((record) => {
        const key = `${record.carparkSource}:${record.carparkCode}:${record.provider}:${record.vehicleType}`;
        const existing = aggregatedMap.get(key);

        if (!existing) {
            aggregatedMap.set(key, {
                ...record,
                structuredRules: {
                    source: 'URA_API',
                    segments: [record.structuredRules].filter(Boolean)
                }
            });
            return;
        }

        existing.weekdaysRate1 = mergeRateText(existing.weekdaysRate1, record.weekdaysRate1);
        existing.weekdaysRate2 = mergeRateText(existing.weekdaysRate2, record.weekdaysRate2);
        existing.saturdayRate = mergeRateText(existing.saturdayRate, record.saturdayRate);
        existing.sundayPublicHolidayRate = mergeRateText(existing.sundayPublicHolidayRate, record.sundayPublicHolidayRate);
        existing.matchConfidence = Math.max(existing.matchConfidence || 0, record.matchConfidence || 0);
        existing.structuredRules = existing.structuredRules || { source: 'URA_API', segments: [] };
        existing.structuredRules.segments = existing.structuredRules.segments || [];
        existing.structuredRules.segments.push(record.structuredRules || null);
    });

    return [...aggregatedMap.values()].map((record) => ({
        ...record,
        structuredRules: {
            ...record.structuredRules,
            mergedFromSegments: (record.structuredRules?.segments || []).length
        }
    }));
}

async function upsertCarparkRateRecords(records = []) {
    if (!Array.isArray(records) || records.length === 0) {
        return {
            operations: 0,
            upserted: 0,
            modified: 0,
            matched: 0
        };
    }

    const lastSyncedAt = new Date();

    const result = await CarparkRate.bulkWrite(
        records.map((record) => ({
            updateOne: {
                filter: {
                    carparkSource: record.carparkSource,
                    carparkCode: record.carparkCode,
                    provider: record.provider,
                    vehicleType: record.vehicleType
                },
                update: {
                    $set: {
                        ...record,
                        lastSyncedAt
                    }
                },
                upsert: true
            }
        })),
        { ordered: false }
    );

    return {
        operations: records.length,
        upserted: result?.upsertedCount || 0,
        modified: result?.modifiedCount || 0,
        matched: result?.matchedCount || 0
    };
}

async function syncLtaDatasetRates(context = {}) {
    const ltaRates = await fetchLtaRatesDataset();
    const nameIndexes = buildSourceNameIndexes({
        hdbItems: context.hdbItems || [],
        uraItems: context.uraItems || [],
        ltaItems: context.ltaItems || []
    });

    const mapped = mapLtaDatasetRateToCarparks(ltaRates, nameIndexes);
    const writeSummary = await upsertCarparkRateRecords(mapped.records);
    const vehicleBreakdown = mapped.records.reduce((accumulator, record) => {
        const key = record.vehicleType || 'GENERAL';
        accumulator[key] = (accumulator[key] || 0) + 1;
        return accumulator;
    }, {});

    return {
        provider: 'LTA_DATASET',
        fetched: ltaRates.length,
        matchedRows: mapped.summary.matchedRows,
        unmatchedRows: mapped.summary.unmatchedRows,
        ambiguousRows: mapped.summary.ambiguousRows,
        insertedCandidates: mapped.summary.insertedCandidates,
        matchedBySource: mapped.summary.matchedBySource,
        vehicleBreakdown,
        writeSummary
    };
}

async function syncUraApiRates() {
    const uraRateRows = await fetchUraRates();
    const aggregatedRecords = aggregateUraRateRecords(uraRateRows);
    const writeSummary = await upsertCarparkRateRecords(aggregatedRecords);

    const vehicleBreakdown = aggregatedRecords.reduce((accumulator, record) => {
        const key = record.vehicleType || 'GENERAL';
        accumulator[key] = (accumulator[key] || 0) + 1;
        return accumulator;
    }, {});

    return {
        provider: 'URA_API',
        fetched: uraRateRows.length,
        matchedRows: aggregatedRecords.length,
        unmatchedRows: 0,
        ambiguousRows: 0,
        insertedCandidates: aggregatedRecords.length,
        vehicleBreakdown,
        writeSummary
    };
}

function buildHdbRuleRecords(hdbItems = [], ruleProfile = {}) {
    const explicitVehicles = ['CAR', 'MOTORCYCLE', 'HEAVY']
        .filter((vehicleType) => ensureVehicleRules(ruleProfile, vehicleType).hasExplicitData);
    const vehicleTypes = explicitVehicles.length > 0
        ? ['GENERAL', ...explicitVehicles]
        : ['GENERAL'];

    const records = [];

    hdbItems.forEach((item) => {
        const carparkCode = String(item?.car_park_no || '').trim().toUpperCase();
        if (!carparkCode) {
            return;
        }

        vehicleTypes.forEach((vehicleType) => {
            const rules = ensureVehicleRules(ruleProfile, vehicleType);
            records.push({
                carparkSource: 'HDB',
                carparkCode,
                vehicleType,
                provider: 'HDB_RULES',
                matchMethod: 'rule_profile',
                matchConfidence: 0.95,
                rawName: item?.address || null,
                normalizedName: null,
                category: 'HDB Short-Term Rules',
                weekdaysRate1: rules.weekdaysRate1 || null,
                weekdaysRate2: rules.weekdaysRate2 || null,
                saturdayRate: rules.saturdayRate || null,
                sundayPublicHolidayRate: rules.sundayPublicHolidayRate || null,
                structuredRules: {
                    selectedVehicleType: vehicleType,
                    hasExplicitData: Boolean(rules.hasExplicitData),
                    extractedRates: Array.isArray(rules.extractedRates) ? rules.extractedRates : [],
                    ruleProfile
                },
                sourceUrl: ruleProfile.sourceUrl || null
            });
        });
    });

    return records;
}

async function syncHdbRulesRates(context = {}) {
    const hdbRuleProfile = await fetchHdbShortTermRules();
    const hdbRuleRecords = buildHdbRuleRecords(context.hdbItems || [], hdbRuleProfile);
    const writeSummary = await upsertCarparkRateRecords(hdbRuleRecords);

    const vehicleBreakdown = hdbRuleRecords.reduce((accumulator, record) => {
        const key = record.vehicleType || 'GENERAL';
        accumulator[key] = (accumulator[key] || 0) + 1;
        return accumulator;
    }, {});

    return {
        provider: 'HDB_RULES',
        fetched: 1,
        matchedRows: hdbRuleRecords.length,
        unmatchedRows: 0,
        ambiguousRows: 0,
        insertedCandidates: hdbRuleRecords.length,
        vehicleBreakdown,
        writeSummary
    };
}

function logProviderSummary(providerSummary = {}) {
    const vehicleBreakdown = providerSummary.vehicleBreakdown || {};
    const breakdownMessage = Object.keys(vehicleBreakdown).length > 0
        ? `, vehicleBreakdown=${JSON.stringify(vehicleBreakdown)}`
        : '';

    console.log(
        `[CarparkRatesSync] ${providerSummary.provider}: fetched=${providerSummary.fetched}, matched=${providerSummary.matchedRows}, unmatched=${providerSummary.unmatchedRows}, ambiguous=${providerSummary.ambiguousRows}, candidates=${providerSummary.insertedCandidates}, upserted=${providerSummary.writeSummary?.upserted || 0}, modified=${providerSummary.writeSummary?.modified || 0}${breakdownMessage}`
    );
}

async function syncCarparkRates() {
    const startedAt = new Date().toISOString();
    const [hdbItems, uraItems, ltaItems] = await Promise.all([
        HDBCarparkInformation.find({}, { car_park_no: 1, address: 1 }).lean(),
        URAParkingPlace.find({}, { ppCode: 1, development: 1 }).lean(),
        LTACarpark.find({}, { CarParkID: 1, Development: 1, Area: 1 }).lean()
    ]);

    const context = { hdbItems, uraItems, ltaItems };
    const providerJobs = [
        { provider: 'LTA_DATASET', job: () => syncLtaDatasetRates(context) },
        { provider: 'URA_API', job: () => syncUraApiRates(context) },
        { provider: 'HDB_RULES', job: () => syncHdbRulesRates(context) }
    ];

    const providerSummaries = [];

    for (const providerJob of providerJobs) {
        try {
            const providerSummary = await providerJob.job();
            providerSummaries.push({
                provider: providerJob.provider,
                status: 'success',
                ...providerSummary
            });
            logProviderSummary(providerSummary);
        } catch (error) {
            providerSummaries.push({
                provider: providerJob.provider,
                status: 'failed',
                error: error?.message || 'Unknown error'
            });
            console.error(`[CarparkRatesSync] ${providerJob.provider} failed: ${error?.message || 'Unknown error'}`);
        }
    }

    return {
        startedAt,
        completedAt: new Date().toISOString(),
        providerSummaries
    };
}

module.exports = syncCarparkRates;
