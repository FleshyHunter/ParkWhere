const mongoose = require('mongoose');
const CustomCarpark = require('../models/customCarpark.models');
const CustomCarparkRate = require('../models/customCarparkRate.models');
const CustomCarparkCounter = require('../models/customCarparkCounter.models');
const HDBCarparkInformation = require('../models/hdbCarparkInformation.models');
const URAParkingPlace = require('../models/uraParkingPlace.models');
const URACarparkRate = require('../models/uraCarparkRate.models');
const LTACarpark = require('../models/ltaCarpark.models');
const Review = require('../models/review.models');

const VALID_STRUCTURES = new Set(['HDB', 'URA', 'LTA']);

function toNumberOrNull(value) {
    if (value === null || value === undefined || value === '') return null;
    const n = Number(value);
    return Number.isFinite(n) ? n : null;
}

function toTrimmedStringOrNull(value) {
    if (value === null || value === undefined) return null;
    const s = String(value).trim();
    return s || null;
}

// Atomically hand out the next code number via a counter document. Using
// findOneAndUpdate with $inc ensures two concurrent creates get different
// numbers even if their requests arrive at the same time.
async function reserveNextCarparkCode() {
    const doc = await CustomCarparkCounter.findOneAndUpdate(
        { key: 'customCarpark' },
        { $inc: { value: 1 } },
        { returnDocument: 'after', upsert: true, setDefaultsOnInsert: true }
    );
    return `CUSTOM-${String(doc.value).padStart(4, '0')}`;
}

function buildCarparkDoc(payload = {}) {
    const explicitName = toTrimmedStringOrNull(payload.name);
    const address = toTrimmedStringOrNull(payload.address);
    return {
        carparkStructure: toTrimmedStringOrNull(payload.carparkStructure),
        name: explicitName || address,
        address,
        postalCode: toTrimmedStringOrNull(payload.postalCode),
        area: toTrimmedStringOrNull(payload.area),
        latitude: toNumberOrNull(payload.latitude),
        longitude: toNumberOrNull(payload.longitude),
        totalCarLots: toNumberOrNull(payload.totalCarLots),
        totalMotorcycleLots: toNumberOrNull(payload.totalMotorcycleLots),
        totalHeavyCarLots: toNumberOrNull(payload.totalHeavyCarLots),
        carParkType: toTrimmedStringOrNull(payload.carParkType),
        parkingSystem: toTrimmedStringOrNull(payload.parkingSystem),
        shortTermParking: toTrimmedStringOrNull(payload.shortTermParking),
        nightParking: toTrimmedStringOrNull(payload.nightParking),
        freeParking: toTrimmedStringOrNull(payload.freeParking),
        gantryHeight: toNumberOrNull(payload.gantryHeight),
        published: Boolean(payload.published)
    };
}

function validateCarparkDoc(doc) {
    const errors = [];
    if (!doc.carparkStructure || !VALID_STRUCTURES.has(doc.carparkStructure)) {
        errors.push('carparkStructure must be one of HDB, URA, LTA');
    }
    if (!doc.address) errors.push('address is required');
    if (doc.latitude != null && (doc.latitude < 1 || doc.latitude > 2)) {
        errors.push('latitude must be within Singapore bounds (~1-2)');
    }
    if (doc.longitude != null && (doc.longitude < 103 || doc.longitude > 105)) {
        errors.push('longitude must be within Singapore bounds (~103-105)');
    }

    if (doc.carparkStructure === 'HDB') {
        if (!doc.carParkType) errors.push('carParkType is required for HDB');
        if (!doc.parkingSystem) errors.push('parkingSystem is required for HDB');
        if (!doc.shortTermParking) errors.push('shortTermParking is required for HDB');
        if (!doc.nightParking) errors.push('nightParking is required for HDB');
        if (!Number.isFinite(doc.gantryHeight) || doc.gantryHeight <= 0) {
            errors.push('gantryHeight is required for HDB (positive number)');
        }
    } else if (doc.carparkStructure === 'URA') {
        if (!doc.parkingSystem) errors.push('parkingSystem is required for URA');
    } else if (doc.carparkStructure === 'LTA') {
        if (!doc.area) errors.push('area (Location Area) is required for LTA');
    }

    return errors;
}

function sanitizeRateRows(rateRows) {
    if (!Array.isArray(rateRows)) return [];
    return rateRows
        .map((row, index) => ({
            period: toTrimmedStringOrNull(row?.period),
            time: toTrimmedStringOrNull(row?.time),
            rate: toTrimmedStringOrNull(row?.rate),
            orderIndex: Number.isFinite(Number(row?.orderIndex)) ? Number(row.orderIndex) : index
        }))
        .filter((row) => row.period && row.time && row.rate);
}

// Look for carparks whose name/address text looks similar to what the admin
// is trying to create. We use a case-insensitive substring check on both
// directions so "Suntec City Carpark" matches "Suntec City" and vice versa.
// Queries the real HDB/URA/LTA + existing CUSTOM collections.
async function findDuplicateCandidates({ address, name }) {
    const candidates = [];
    const haystacks = [];
    if (address) haystacks.push(address);
    if (name && name !== address) haystacks.push(name);
    if (haystacks.length === 0) return candidates;

    const patterns = haystacks.map((text) => {
        const escaped = text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        return new RegExp(escaped, 'i');
    });

    const [hdbHits, uraHits, ltaHits, customHits] = await Promise.all([
        HDBCarparkInformation.find({ address: { $in: patterns } }, { car_park_no: 1, address: 1 }).limit(5).lean(),
        URAParkingPlace.find({ development: { $in: patterns } }, { ppCode: 1, development: 1 }).limit(5).lean(),
        LTACarpark.find({ Development: { $in: patterns } }, { CarParkID: 1, Development: 1, Area: 1 }).limit(5).lean(),
        CustomCarpark.find({
            $or: [
                { address: { $in: patterns } },
                { name: { $in: patterns } }
            ]
        }, { code: 1, name: 1, address: 1 }).limit(5).lean()
    ]);

    hdbHits.forEach((h) => candidates.push({ source: 'HDB', code: h.car_park_no, label: h.address }));
    uraHits.forEach((u) => candidates.push({ source: 'URA', code: u.ppCode, label: u.development }));
    ltaHits.forEach((l) => candidates.push({ source: 'LTA', code: l.CarParkID, label: l.Development || l.Area }));
    customHits.forEach((c) => candidates.push({ source: 'CUSTOM', code: c.code, label: c.name || c.address }));

    return candidates;
}

async function getFieldOptionsHandler(req, res) {
    try {
        const cleanStrings = (values) => Array.from(
            new Set(
                (values || [])
                    .map((v) => (typeof v === 'string' ? v.trim() : ''))
                    .filter(Boolean)
            )
        ).sort((a, b) => a.localeCompare(b));

        const [
            hdbCarParkTypes,
            hdbParkingSystems,
            hdbShortTerm,
            hdbNightParking,
            uraParkingSystems,
            ltaAreas
        ] = await Promise.all([
            HDBCarparkInformation.distinct('car_park_type'),
            HDBCarparkInformation.distinct('type_of_parking_system'),
            HDBCarparkInformation.distinct('short_term_parking'),
            HDBCarparkInformation.distinct('night_parking'),
            URACarparkRate.distinct('parkingSystem'),
            LTACarpark.distinct('Area')
        ]);

        return res.json({
            hdb: {
                carParkType: cleanStrings(hdbCarParkTypes),
                parkingSystem: cleanStrings(hdbParkingSystems),
                shortTermParking: cleanStrings(hdbShortTerm),
                nightParking: cleanStrings(hdbNightParking)
            },
            ura: {
                parkingSystem: cleanStrings(uraParkingSystems)
            },
            lta: {
                area: cleanStrings(ltaAreas)
            }
        });
    } catch (error) {
        return res.status(500).json({ message: error.message });
    }
}

async function getAllCustomCarparksHandler(req, res) {
    try {
        // Populate createdBy/lastModifiedBy names so the admin list can show
        // who created / last edited each entry without a second round trip.
        const items = await CustomCarpark.find({})
            .populate('createdBy', 'name email')
            .populate('lastModifiedBy', 'name email')
            .sort({ updatedAt: -1 })
            .lean();
        return res.json({ items });
    } catch (error) {
        return res.status(500).json({ message: error.message });
    }
}

async function getCustomCarparkByIdHandler(req, res) {
    try {
        const { id } = req.params;
        if (!mongoose.Types.ObjectId.isValid(String(id))) {
            return res.status(400).json({ message: 'Invalid id' });
        }
        const item = await CustomCarpark.findById(id)
            .populate('createdBy', 'name email')
            .populate('lastModifiedBy', 'name email')
            .lean();
        if (!item) return res.status(404).json({ message: 'Carpark not found' });
        const rateRows = await CustomCarparkRate.find({ carparkId: id }).sort({ orderIndex: 1 }).lean();
        return res.json({ item, rateRows });
    } catch (error) {
        return res.status(500).json({ message: error.message });
    }
}

async function checkDuplicateHandler(req, res) {
    try {
        const address = toTrimmedStringOrNull(req.body?.address);
        const name = toTrimmedStringOrNull(req.body?.name);
        const candidates = await findDuplicateCandidates({ address, name });
        return res.json({ candidates });
    } catch (error) {
        return res.status(500).json({ message: error.message });
    }
}

async function createCustomCarparkHandler(req, res) {
    try {
        const doc = buildCarparkDoc(req.body || {});
        const errors = validateCarparkDoc(doc);
        if (errors.length > 0) {
            return res.status(400).json({ message: errors.join('; ') });
        }

        // Unless the admin explicitly confirms via `{ overrideDuplicates: true }`,
        // block creates whose name/address already matches an existing carpark.
        if (!req.body?.overrideDuplicates) {
            const duplicates = await findDuplicateCandidates({ address: doc.address, name: doc.name });
            if (duplicates.length > 0) {
                return res.status(409).json({
                    message: 'Possible duplicate — an existing carpark has a similar name or address.',
                    duplicates
                });
            }
        }

        doc.code = await reserveNextCarparkCode();
        doc.createdBy = req.user?._id || null;
        doc.lastModifiedBy = req.user?._id || null;
        const created = await CustomCarpark.create(doc);

        const rateRows = sanitizeRateRows(req.body?.rateRows);
        if (rateRows.length > 0) {
            await CustomCarparkRate.insertMany(rateRows.map((row) => ({ ...row, carparkId: created._id })));
        }

        return res.status(201).json({ item: created.toObject() });
    } catch (error) {
        // Duplicate-key from the unique `code` index means two concurrent
        // creates raced and won the same counter value somehow — extremely
        // rare but surface it cleanly.
        if (error?.code === 11000) {
            return res.status(409).json({ message: 'Code collision — please retry.' });
        }
        return res.status(500).json({ message: error.message });
    }
}

async function updateCustomCarparkHandler(req, res) {
    try {
        const { id } = req.params;
        if (!mongoose.Types.ObjectId.isValid(String(id))) {
            return res.status(400).json({ message: 'Invalid id' });
        }

        const doc = buildCarparkDoc(req.body || {});
        const errors = validateCarparkDoc(doc);
        if (errors.length > 0) {
            return res.status(400).json({ message: errors.join('; ') });
        }

        doc.lastModifiedBy = req.user?._id || null;
        const updated = await CustomCarpark.findByIdAndUpdate(id, doc, { returnDocument: 'after' });
        if (!updated) return res.status(404).json({ message: 'Carpark not found' });

        const rateRows = sanitizeRateRows(req.body?.rateRows);
        await CustomCarparkRate.deleteMany({ carparkId: id });
        if (rateRows.length > 0) {
            await CustomCarparkRate.insertMany(rateRows.map((row) => ({ ...row, carparkId: id })));
        }

        return res.json({ item: updated.toObject() });
    } catch (error) {
        return res.status(500).json({ message: error.message });
    }
}

async function deleteCustomCarparkHandler(req, res) {
    try {
        const { id } = req.params;
        if (!mongoose.Types.ObjectId.isValid(String(id))) {
            return res.status(400).json({ message: 'Invalid id' });
        }

        const deleted = await CustomCarpark.findByIdAndDelete(id);
        if (!deleted) return res.status(404).json({ message: 'Carpark not found' });
        await CustomCarparkRate.deleteMany({ carparkId: id });

        // Cascade: remove any reviews written against this custom carpark so
        // they don't orphan in the Review collection.
        const reviewDelete = await Review.deleteMany({
            carparkId: deleted.code,
            carparkSource: { $in: ['CUSTOM', 'LTA', 'URA'] }
        });

        return res.json({
            message: 'Custom carpark deleted.',
            deletedReviews: reviewDelete?.deletedCount || 0
        });
    } catch (error) {
        return res.status(500).json({ message: error.message });
    }
}

// JSON export of every custom carpark + its rate rows. Handy for backups
// and for moving data between environments.
async function exportCustomCarparksHandler(req, res) {
    try {
        const items = await CustomCarpark.find({}).lean();
        const ids = items.map((item) => item._id);
        const rates = await CustomCarparkRate.find({ carparkId: { $in: ids } }).lean();

        const ratesByCarparkId = new Map();
        rates.forEach((row) => {
            const key = String(row.carparkId);
            if (!ratesByCarparkId.has(key)) ratesByCarparkId.set(key, []);
            ratesByCarparkId.get(key).push({
                period: row.period,
                time: row.time,
                rate: row.rate,
                orderIndex: row.orderIndex
            });
        });

        const payload = {
            exportedAt: new Date().toISOString(),
            count: items.length,
            items: items.map((item) => ({
                code: item.code,
                carparkStructure: item.carparkStructure,
                name: item.name,
                address: item.address,
                postalCode: item.postalCode,
                area: item.area,
                latitude: item.latitude,
                longitude: item.longitude,
                totalCarLots: item.totalCarLots,
                totalMotorcycleLots: item.totalMotorcycleLots,
                totalHeavyCarLots: item.totalHeavyCarLots,
                carParkType: item.carParkType,
                parkingSystem: item.parkingSystem,
                shortTermParking: item.shortTermParking,
                nightParking: item.nightParking,
                freeParking: item.freeParking,
                gantryHeight: item.gantryHeight,
                published: item.published,
                createdAt: item.createdAt,
                updatedAt: item.updatedAt,
                rateRows: (ratesByCarparkId.get(String(item._id)) || [])
                    .sort((a, b) => (a.orderIndex || 0) - (b.orderIndex || 0))
            }))
        };

        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.setHeader('Content-Disposition', `attachment; filename="parkwhere-custom-carparks-${Date.now()}.json"`);
        return res.send(JSON.stringify(payload, null, 2));
    } catch (error) {
        return res.status(500).json({ message: error.message });
    }
}

module.exports = {
    getAllCustomCarparksHandler,
    getCustomCarparkByIdHandler,
    createCustomCarparkHandler,
    updateCustomCarparkHandler,
    deleteCustomCarparkHandler,
    getFieldOptionsHandler,
    checkDuplicateHandler,
    exportCustomCarparksHandler
};
