const bcrypt = require('bcrypt');
const fs = require('fs/promises');
const path = require('path');
const { parse } = require('csv-parse/sync');
const User = require('./user.models');
const HDBCarparkInformation = require('./hdbCarparkInformation.models');
const HDBSpecialCarparkRate = require('./hdbSpecialCarparkRate.models');
const URAParkingPlace = require('./uraParkingPlace.models');
const LTACarpark = require('./ltaCarpark.models');
const GenericCarpark = require('./genericcarpark.models');
const LTACarparkRate = require('./ltaCarparkRate.models');
const URACarparkRate = require('./uraCarparkRate.models');
const fetchURAParkingPlaces = require('../middleware/fetchURAParkingPlaces');
const fetchLtaRatesDataset = require('../middleware/fetchLtaRatesDataset');
const fetchUraRates = require('../middleware/fetchUraRates');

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

async function syncLTACarparkData(items) {
    if (!Array.isArray(items) || items.length === 0) {
        return 0;
    }

    const ltaCarparkRecords = items
        .filter((item) => normalizeLTAAgency(item?.Agency) === 'LTA' && normalizeLTACarparkCode(item?.CarParkID))
        .map((item) => ({
            CarParkID: normalizeLTACarparkCode(item?.CarParkID),
            Area: normalizeLTAString(item?.Area),
            Development: normalizeLTAString(item?.Development),
            Agency: normalizeLTAAgency(item?.Agency),
            Latitude: parseNullableNumber(item?.Latitude),
            Longitude: parseNullableNumber(item?.Longitude)
        }));

    if (ltaCarparkRecords.length === 0) {
        return 0;
    }

    await LTACarpark.bulkWrite(
        ltaCarparkRecords.map((record) => ({
            updateOne: {
                filter: { CarParkID: record.CarParkID },
                update: { $set: record },
                upsert: true
            }
        })),
        { ordered: false }
    );

    return ltaCarparkRecords.length;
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

module.exports = {
    ensureMockAdminAccount,
    ensureCarparkCsvData,
    ensureURAParkingPlacesData,
    ensureCarparkProviderRateData,
    syncLTACarparkData,
    syncGenericCarparkData,
    syncCarparkRatesData
};
