const bcrypt = require('bcrypt');
const fs = require('fs/promises');
const path = require('path');
const { parse } = require('csv-parse/sync');
const User = require('./user.models');
const HDBCarparkInformation = require('./hdbCarparkInformation.models');
const HDBSpecialCarparkRate = require('./hdbSpecialCarparkRate.models');
const URAParkingPlace = require('./uraParkingPlace.models');
const LTACarpark = require('./ltaCarpark.models');
const EVChargingPoint = require('./evChargingPoint.models');
const GenericCarpark = require('./genericcarpark.models');
const LTACarparkRate = require('./ltaCarparkRate.models');
const URACarparkRate = require('./uraCarparkRate.models');
const fetchURAParkingPlaces = require('../middleware/fetchURAParkingPlaces');
const fetchLtaRatesDataset = require('../middleware/fetchLtaRatesDataset');
const fetchUraRates = require('../middleware/fetchUraRates');
const fetchEVChargingPointsBatch = require('../middleware/fetchEVChargingPointsBatch');

async function ensureMockAdminAccount() {
    const mockAdminName = ('Admin').trim();
    const mockAdminEmail = ('admin@gmail.com').trim().toLowerCase();
    const mockAdminPassword = 'admin123';

    const existingUser = await User.findOne({ email: mockAdminEmail }).select('+password');

    if (existingUser) {
        let hasChanges = false;

        if (!existingUser.name) {
            existingUser.name = mockAdminName;
            hasChanges = true;
        }

        if (existingUser.role !== 'admin') {
            existingUser.role = 'admin';
            hasChanges = true;
        }

        if (existingUser.status !== 'Activated') {
            existingUser.status = 'Activated';
            hasChanges = true;
        }

        if (existingUser.deleted !== null) {
            existingUser.deleted = null;
            existingUser.deletedBy = null;
            hasChanges = true;
        }

        if (hasChanges) {
            await existingUser.save();
            console.log(`Mock admin account ensured and updated: ${mockAdminEmail}`);
        } else {
            console.log(`Mock admin account already exists: ${mockAdminEmail}`);
        }

        return;
    }

    const hashedPassword = await bcrypt.hash(mockAdminPassword, 10);
    await User.create({
        name: mockAdminName,
        email: mockAdminEmail,
        password: hashedPassword,
        role: 'admin',
        status: 'Activated',
        pendingEmail: null,
        deleted: null,
    });

    console.log(`Mock admin account created: ${mockAdminEmail}`);
}

function parseNullableNumber(value) {
    if (value === null || value === undefined || value === '') {
        return null;
    }

    const parsed = Number(value);
    return Number.isNaN(parsed) ? null : parsed;
}

function normalizeLTAString(value) {
    const normalized = String(value || '').trim();
    return normalized || null;
}

function normalizeLTACarparkCode(value) {
    const normalized = normalizeLTAString(value);
    return normalized ? normalized.toUpperCase() : null;
}

function normalizeLTAAgency(value) {
    const normalized = normalizeLTAString(value);
    return normalized ? normalized.toUpperCase() : null;
}

function toFiniteNumber(value) {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
}

function normalizeEVString(value) {
    return String(value || '').trim();
}

function resolveEVLatitude(item = {}) {
    return toFiniteNumber(
        item.latitude
        ?? item.Latitude
        ?? item.lat
    );
}

function resolveEVLongitude(item = {}) {
    return toFiniteNumber(
        item.longitude
        ?? item.Longitude
        ?? item.lng
        ?? item.lon
        ?? item.longtitude
        ?? item.Longtitude
    );
}

function resolveEVAddress(item = {}) {
    return normalizeEVString(
        item.address
        || item.Address
        || item.location
        || item.Location
    );
}

function resolveEVName(item = {}) {
    return normalizeEVString(item.name || item.Name);
}

function resolveEVPostalCode(item = {}) {
    return normalizeEVString(item.postalCode || item.PostalCode || item.postal_code || item.postcode);
}

function resolveEVStatus(value) {
    return normalizeEVString(value);
}

function normalizeEVEvId(item = {}) {
    const evCpId = normalizeEVString(item.evCpId || item.EVCpId || item.evCPId);

    return {
        // Per LTA docs, evIds.id refers to evCpId.
        id: normalizeEVString(item.id || item.ID || evCpId),
        evCpId,
        status: resolveEVStatus(item.status || item.Status),
    };
}

function normalizeEVPlugType(item = {}) {
    const evIdsSource = item.evIds || item.EvIds || item.EVIds;
    const evIds = Array.isArray(evIdsSource)
        ? evIdsSource.map((evId) => normalizeEVEvId(evId))
        : [];

    return {
        plugType: normalizeEVString(item.plugType || item.PlugType),
        // LTA EVCBatch currently exposes current (AC/DC) + powerRating (kW).
        // Persist using EVChargingPoints naming: powerRating (AC/DC), chargingSpeed (kW).
        powerRating: normalizeEVString(item.current || item.Current || item.powerRating || item.PowerRating),
        chargingSpeed: normalizeEVString(item.chargingSpeed || item.ChargingSpeed || item.powerRating || item.PowerRating),
        price: normalizeEVString(item.price || item.Price),
        priceType: normalizeEVString(item.priceType || item.PriceType),
        evIds,
    };
}

function normalizeEVChargingPoint(item = {}) {
    const plugTypesSource = item.plugTypes || item.PlugTypes;
    const plugTypes = Array.isArray(plugTypesSource)
        ? plugTypesSource.map((plugType) => normalizeEVPlugType(plugType))
        : [];

    return {
        status: resolveEVStatus(item.status || item.Status),
        operationHours: normalizeEVString(item.operationHours || item.OperationHours || item.operatingHours || item.OperatingHours),
        operator: normalizeEVString(item.operator || item.Operator),
        position: normalizeEVString(item.position || item.Position),
        name: normalizeEVString(item.name || item.Name),
        id: normalizeEVString(item.id || item.ID),
        plugTypes,
    };
}

function resolveEVChargingPoints(item = {}) {
    const chargingPointsSource = item.chargingPoints || item.ChargingPoints;
    if (!Array.isArray(chargingPointsSource)) {
        return [];
    }

    return chargingPointsSource.map((point) => normalizeEVChargingPoint(point));
}

function resolveEVLocationId(item = {}, fallbackIndex = 0) {
    const locationId = normalizeEVString(item.locationId || item.LocationId || item.locationID);
    if (locationId) {
        return locationId;
    }

    const latitude = resolveEVLatitude(item);
    const longitude = resolveEVLongitude(item);
    const address = resolveEVAddress(item);

    if (latitude !== null && longitude !== null && address) {
        return `${address.toUpperCase()}::${latitude}::${longitude}`;
    }

    if (latitude !== null && longitude !== null) {
        return `EV::${latitude}::${longitude}`;
    }

    return `EV::UNKNOWN::${fallbackIndex}`;
}

function normalizeEVChargingLocation(item = {}, index = 0) {
    const latitude = resolveEVLatitude(item);
    const longtitude = resolveEVLongitude(item);

    return {
        locationId: resolveEVLocationId(item, index),
        address: resolveEVAddress(item),
        name: resolveEVName(item),
        longtitude,
        latitude,
        postalCode: resolveEVPostalCode(item),
        status: resolveEVStatus(item.status || item.Status),
        chargingPoints: resolveEVChargingPoints(item),
    };
}

function hasValidEVCoordinates(item = {}) {
    return Number.isFinite(item.latitude) && Number.isFinite(item.longtitude);
}

async function syncEVChargingPointsFull() {
    let items = [];

    try {
        const batchResult = await fetchEVChargingPointsBatch();
        items = Array.isArray(batchResult?.items) ? batchResult.items : [];
    } catch (error) {
        console.error(`[EVChargingPointsSeed] EVCBatch full-load failed: ${error.message}`);
        return { updated: 0, skipped: false };
    }

    if (items.length === 0) {
        console.log('[EVChargingPointsSeed] No EV charging point records fetched from LTA.');
        return { updated: 0, skipped: false };
    }

    const normalizedItems = items
        .map((item, index) => normalizeEVChargingLocation(item, index))
        .filter((item) => item.locationId && hasValidEVCoordinates(item));

    if (normalizedItems.length === 0) {
        console.log('[EVChargingPointsSeed] No valid EV charging point records after normalization.');
        return { updated: 0, skipped: false };
    }

    // Deduplicate by locationId so only the latest record per location is upserted.
    const deduplicatedItems = Array.from(
        normalizedItems.reduce((map, item) => {
            map.set(item.locationId, item);
            return map;
        }, new Map()).values()
    );

    await EVChargingPoint.bulkWrite(
        deduplicatedItems.map((item) => ({
            updateOne: {
                filter: { locationId: item.locationId },
                update: {
                    $set: {
                        locationId: item.locationId,
                        address: item.address,
                        name: item.name,
                        longtitude: item.longtitude,
                        latitude: item.latitude,
                        postalCode: item.postalCode,
                        status: item.status,
                        chargingPoints: item.chargingPoints,
                    }
                },
                upsert: true,
            }
        })),
        { ordered: false }
    );

    return { updated: deduplicatedItems.length, skipped: false };
}

async function readCsvRecords(fileName) {
    const csvPath = path.join(__dirname, '..', 'data', fileName);
    const csvContent = await fs.readFile(csvPath, 'utf-8');

    return parse(csvContent, {
        bom: true,
        columns: true,
        skip_empty_lines: true,
        trim: true
    });
}

async function ensureHDBCarparkInformationData() {
    const existingCount = await HDBCarparkInformation.estimatedDocumentCount();
    if (existingCount > 0) {
        console.log(`HDBCarparkInformation collection already has data (${existingCount} records).`);
        return;
    }

    const records = await readCsvRecords('HDBCarparkInformation.csv');
    const mappedRecords = records.map((record) => ({
        car_park_no: record.car_park_no,
        address: record.address || null,
        x_coord: parseNullableNumber(record.x_coord),
        y_coord: parseNullableNumber(record.y_coord),
        car_park_type: record.car_park_type || null,
        type_of_parking_system: record.type_of_parking_system || null,
        short_term_parking: record.short_term_parking || null,
        free_parking: record.free_parking || null,
        night_parking: record.night_parking || null,
        car_park_decks: parseNullableNumber(record.car_park_decks),
        gantry_height: parseNullableNumber(record.gantry_height),
        car_park_basement: record.car_park_basement || null
    }));

    await HDBCarparkInformation.insertMany(mappedRecords, { ordered: false });
    console.log(`Inserted ${mappedRecords.length} HDB carpark information records.`);
}

async function ensureHDBSpecialCarparkRatesData() {
    const existingCount = await HDBSpecialCarparkRate.estimatedDocumentCount();
    if (existingCount > 0) {
        console.log(`HDBSpecialCarparkRate collection already has data (${existingCount} records).`);
        return;
    }

    const records = await readCsvRecords('HDBSpecialCarparkRates.csv');
    const mappedRecords = records.map((record) => ({
        car_park_no: String(record['Car Park Number'] || '').trim() || null,
        location_of_car_park: String(record['Location of Car Park'] || '').trim() || null
    })).filter((record) => record.car_park_no);

    await HDBSpecialCarparkRate.insertMany(mappedRecords, { ordered: false });
    console.log(`Inserted ${mappedRecords.length} HDB special carpark rate records.`);
}

async function ensureCarparkCsvData() {
    await ensureHDBCarparkInformationData();
    await ensureHDBSpecialCarparkRatesData();
}

function normalizeURAParkingPlaces(data) {
    if (Array.isArray(data)) {
        return data.map((item) => ({
            ppCode: item?.ppCode || null,
            development: item?.development || null,
            noCar: item?.noCar ?? null,
            noHeavyVehicle: item?.noHeavyVehicle ?? null,
            noMotorcycle: item?.noMotorcycle ?? null,
            incCrc: item?.incCrc || null,
            sourceUpdatedAt: item?.updatedAt || null,
            longitude: item?.longitude ?? null,
            latitude: item?.latitude ?? null
        }));
    }

    if (!Array.isArray(data?.features)) {
        return [];
    }

    return data.features.map((feature) => {
        const props = feature?.properties || {};
        const coords = Array.isArray(feature?.geometry?.coordinates)
            ? feature.geometry.coordinates
            : [];

        return {
            ppCode: props.PP_CODE || null,
            development: props.PARKING_PL || null,
            noCar: props.NO_CAR ?? null,
            noHeavyVehicle: props.NO_H_VEHIC ?? null,
            noMotorcycle: props.NO_MCYCLE ?? null,
            incCrc: props.INC_CRC || null,
            sourceUpdatedAt: props.FMEL_UPD_D || null,
            longitude: coords[0] ?? null,
            latitude: coords[1] ?? null
        };
    });
}

async function ensureURAParkingPlacesData() {
    const existingCount = await URAParkingPlace.estimatedDocumentCount();
    if (existingCount > 0) {
        console.log(`URAParkingPlace collection already has data (${existingCount} records).`);
        return;
    }

    const data = await fetchURAParkingPlaces();
    if (!data) {
        console.log('Skipping URA parking places DB seed due to empty fetch result.');
        return;
    }

    const normalizedItems = normalizeURAParkingPlaces(data);
    if (normalizedItems.length === 0) {
        console.log('Skipping URA parking places DB seed due to empty normalized dataset.');
        return;
    }

    await URAParkingPlace.insertMany(normalizedItems, { ordered: false });
    console.log(`Inserted ${normalizedItems.length} URA parking place records.`);
}

async function ensureLTACarparkRateData() {
    const existingCount = await LTACarparkRate.estimatedDocumentCount();
    if (existingCount > 0) {
        console.log(`LTACarparkRate collection already has data (${existingCount} records).`);
        return;
    }

    const records = await fetchLtaRatesDataset();
    if (!Array.isArray(records) || records.length === 0) {
        console.log('Skipping LTA carpark rate seed due to empty fetch result.');
        return;
    }

    await LTACarparkRate.insertMany(records, { ordered: false });

    console.log(`Inserted ${records.length} LTA carpark rate records.`);
}

async function ensureURACarparkRateData() {
    const existingCount = await URACarparkRate.estimatedDocumentCount();
    if (existingCount > 0) {
        console.log(`URACarparkRate collection already has data (${existingCount} records).`);
        return;
    }

    const records = await fetchUraRates();
    if (!Array.isArray(records) || records.length === 0) {
        console.log('Skipping URA carpark rate seed due to empty fetch result.');
        return;
    }

    await URACarparkRate.insertMany(records, { ordered: false });

    console.log(`Inserted ${records.length} URA carpark rate records.`);
}

async function ensureCarparkProviderRateData() {
    await ensureLTACarparkRateData();
    await ensureURACarparkRateData();
}

function syncLTACarparkData(items) {
    if (!Array.isArray(items) || items.length === 0) {
        return [];
    }

    return items
        .filter((item) => normalizeLTAAgency(item?.Agency) === 'LTA' && normalizeLTACarparkCode(item?.CarParkID))
        .map((item) => ({
            CarParkID: normalizeLTACarparkCode(item?.CarParkID),
            Area: normalizeLTAString(item?.Area),
            Development: normalizeLTAString(item?.Development),
            Agency: normalizeLTAAgency(item?.Agency),
            Latitude: parseNullableNumber(item?.Latitude),
            Longitude: parseNullableNumber(item?.Longitude)
        }));
}

async function saveLTACarparkData(records) {
    if (!Array.isArray(records) || records.length === 0) {
        return 0;
    }

    const existingCount = await LTACarpark.estimatedDocumentCount();
    if (existingCount > 0) {
        return 0;
    }

    await LTACarpark.bulkWrite(
        records.map((record) => ({
            updateOne: {
                filter: { CarParkID: record.CarParkID },
                update: { $set: record },
                upsert: true
            }
        })),
        { ordered: false }
    );

    return records.length;
}

async function cleanupGenericCarparkNullLinks() {
    await GenericCarpark.updateMany(
        { $and: [{ hdbCarparkInformationId: null }, { hdbCarparkInformationId: { $exists: true } }] },
        { $unset: { hdbCarparkInformationId: 1 } }
    );
    await GenericCarpark.updateMany(
        { $and: [{ uraParkingPlaceId: null }, { uraParkingPlaceId: { $exists: true } }] },
        { $unset: { uraParkingPlaceId: 1 } }
    );
    await GenericCarpark.updateMany(
        { $and: [{ ltaCarparkId: null }, { ltaCarparkId: { $exists: true } }] },
        { $unset: { ltaCarparkId: 1 } }
    );
}

async function syncGenericCarparkData(options = {}) {
    const requestedSources = Array.isArray(options.sources) && options.sources.length > 0
        ? new Set(options.sources)
        : new Set(['HDB', 'URA', 'LTA']);

    await cleanupGenericCarparkNullLinks();

    const sourceConfigs = {
        HDB: {
            model: HDBCarparkInformation,
            field: 'hdbCarparkInformationId'
        },
        URA: {
            model: URAParkingPlace,
            field: 'uraParkingPlaceId'
        },
        LTA: {
            model: LTACarpark,
            field: 'ltaCarparkId'
        }
    };

    let syncedCount = 0;

    for (const source of requestedSources) {
        const config = sourceConfigs[source];

        if (!config) {
            continue;
        }

        const items = await config.model.find({}, { _id: 1 }).lean();
        const ids = items.map((item) => item._id).filter(Boolean);

        if (ids.length > 0) {
            await GenericCarpark.bulkWrite(
                ids.map((id) => ({
                    updateOne: {
                        filter: { [config.field]: id },
                        update: { $set: { [config.field]: id } },
                        upsert: true
                    }
                })),
                { ordered: false }
            );
        }

        if (ids.length > 0) {
            await GenericCarpark.deleteMany({
                [config.field]: { $exists: true, $nin: ids }
            });
        } else {
            await GenericCarpark.deleteMany({ [config.field]: { $exists: true } });
        }

        syncedCount += ids.length;
    }

    return syncedCount;
}

async function syncCarparkRatesData() {
    await ensureCarparkProviderRateData();

    console.log('[CarparkRatesSync] completed: raw provider rate data ensured.');

    return {
        completedAt: new Date().toISOString(),
        providerSummaries: [
            { provider: 'LTA_DATASET', status: 'seeded' },
            { provider: 'URA_API', status: 'seeded' }
        ]
    };
}

async function ensureEVChargingPointsData() {
    const existingCount = await EVChargingPoint.estimatedDocumentCount();
    if (existingCount > 0) {
        console.log(`EVChargingPoint collection already has data (${existingCount} records).`);
        return { skipped: true, updated: 0, existingCount };
    }

    const result = await syncEVChargingPointsFull();
    const latestCount = await EVChargingPoint.estimatedDocumentCount();
    console.log(`[EVChargingPointsSeed] completed with ${latestCount} records in DB.`);

    return {
        ...result,
        totalRecords: latestCount
    };
}

module.exports = {
    ensureMockAdminAccount,
    ensureCarparkCsvData,
    ensureURAParkingPlacesData,
    ensureEVChargingPointsData,
    syncEVChargingPointsFull,
    ensureCarparkProviderRateData,
    syncLTACarparkData,
    saveLTACarparkData,
    syncGenericCarparkData,
    syncCarparkRatesData
};
