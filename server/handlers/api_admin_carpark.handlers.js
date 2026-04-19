const mongoose = require('mongoose');
const CustomCarpark = require('../models/customCarpark.models');
const CustomCarparkRate = require('../models/customCarparkRate.models');
const CustomCarparkCounter = require('../models/customCarparkCounter.models');
const HDBCarparkInformation = require('../models/hdbCarparkInformation.models');
const URAParkingPlace = require('../models/uraParkingPlace.models');
const URACarparkRate = require('../models/uraCarparkRate.models');
const LTACarpark = require('../models/ltaCarpark.models');
const LTACarparkRate = require('../models/ltaCarparkRate.models');
const Review = require('../models/review.models');

const VALID_STRUCTURES = new Set(['HDB', 'URA', 'LTA']);
const VALID_INACTIVE_REASONS = new Set(['Closed', 'Renovation', 'Under Construction']);

// Normalize an inactive reason string and validate it against the allowed
// vocabulary. Returns null when invalid or empty.
function normalizeInactiveReason(value) {
    if (value == null) return null;
    const str = String(value).trim();
    if (!str) return null;
    return VALID_INACTIVE_REASONS.has(str) ? str : null;
}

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
        published: payload.published === undefined ? true : Boolean(payload.published),
        inactiveReason: normalizeInactiveReason(payload.inactiveReason)
    };
}

function validateCarparkDoc(doc) {
    const errors = [];
    if (!doc.carparkStructure || !VALID_STRUCTURES.has(doc.carparkStructure)) {
        errors.push('carparkStructure must be one of HDB, URA, LTA');
    }
    if (!doc.address) errors.push('address is required');
    if (doc.published === false && !doc.inactiveReason) {
        errors.push('inactiveReason is required when the carpark is Inactive (Closed, Renovation, Under Construction)');
    }
    if (doc.published === true && doc.inactiveReason) {
        // Active carparks shouldn't carry a stale reason — clear it on save.
        doc.inactiveReason = null;
    }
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

        // Soft-delete: mark as deleted so the carpark (and its rate rows and
        // linked reviews) can be restored later from the admin Management page.
        const updated = await CustomCarpark.findByIdAndUpdate(
            id,
            { $set: { deleted: new Date() } },
            { new: true }
        );
        if (!updated) return res.status(404).json({ message: 'Carpark not found' });

        return res.json({ message: 'Custom carpark soft-deleted.', id });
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

// Unified row shape used by the "All Carparks" admin view so the client doesn't
// need to branch on source when rendering rows.
function shapeUnifiedRow(source, doc) {
    if (source === 'HDB') {
        return {
            source,
            id: String(doc._id),
            code: doc.car_park_no,
            name: doc.displayNameOverride || doc.address || doc.car_park_no,
            address: doc.address || null,
            structure: 'HDB',
            published: doc.published !== false,
            inactiveReason: doc.inactiveReason || null,
            deleted: doc.deleted || null,
            updatedAt: doc.updatedAt || null,
        };
    }
    if (source === 'URA') {
        return {
            source,
            id: String(doc._id),
            code: doc.ppCode,
            name: doc.displayNameOverride || doc.development || doc.ppCode,
            address: doc.development || null,
            structure: 'URA',
            published: doc.published !== false,
            inactiveReason: doc.inactiveReason || null,
            deleted: doc.deleted || null,
            updatedAt: doc.updatedAt || null,
        };
    }
    if (source === 'LTA') {
        return {
            source,
            id: String(doc._id),
            code: doc.CarParkID,
            name: doc.displayNameOverride || doc.Development || doc.Area || doc.CarParkID,
            address: doc.Area || null,
            structure: 'LTA',
            published: doc.published !== false,
            inactiveReason: doc.inactiveReason || null,
            deleted: doc.deleted || null,
            updatedAt: doc.updatedAt || null,
        };
    }
    return {
        source: 'CUSTOM',
        id: String(doc._id),
        code: doc.code,
        name: doc.name || doc.address || doc.code,
        address: doc.address || null,
        structure: doc.carparkStructure || 'CUSTOM',
        published: doc.published !== false,
        inactiveReason: doc.inactiveReason || null,
        deleted: doc.deleted || null,
        updatedAt: doc.updatedAt || null,
    };
}

function buildSearchRegex(q) {
    if (!q) return null;
    const escaped = String(q).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return escaped ? new RegExp(escaped, 'i') : null;
}

async function getAllCarparksHandler(req, res) {
    try {
        const page = Math.max(parseInt(req.query.page, 10) || 1, 1);
        const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 50, 1), 200);
        const q = (req.query.q || '').trim();
        const sourceFilter = (req.query.source || '').toUpperCase();
        const rawStatus = (req.query.status || 'active').toLowerCase();
        const statusFilter = ['active', 'inactive', 'deleted', 'all'].includes(rawStatus) ? rawStatus : 'active';
        const regex = buildSearchRegex(q);

        const sources = ['HDB', 'URA', 'LTA', 'CUSTOM'].filter((s) => !sourceFilter || s === sourceFilter);

        // Three mutually exclusive admin states:
        //   active   = published !== false AND deleted is null (visible to public).
        //              We intentionally accept docs with *no* `published` field
        //              as active, so legacy HDB/URA/LTA records seeded before
        //              this schema field existed still count as active. The
        //              schema default is `true`, but that only applies on write.
        //   inactive = published === false AND deleted is null (admin-paused)
        //   deleted  = soft-deleted, regardless of published flag
        const baseFilter = (sourceName) => {
            const f = {};
            const isCustom = sourceName === 'CUSTOM';
            // CUSTOM carparks are always created with an explicit `published`
            // flag (defaults to false), so only legacy source records need the
            // missing-field tolerance.
            const ACTIVE_PUBLISHED = isCustom ? true : { $ne: false };
            if (statusFilter === 'active') {
                f.published = ACTIVE_PUBLISHED;
                f.deleted = null;
            } else if (statusFilter === 'inactive') {
                f.published = false;
                f.deleted = null;
            } else if (statusFilter === 'deleted') {
                f.deleted = { $ne: null };
            }
            // 'all' applies no status constraint
            return f;
        };

        const queryForSource = (sourceName) => {
            const f = baseFilter(sourceName);
            if (!regex) return f;
            if (sourceName === 'HDB') f.$or = [{ car_park_no: regex }, { address: regex }, { displayNameOverride: regex }];
            if (sourceName === 'URA') f.$or = [{ ppCode: regex }, { development: regex }, { displayNameOverride: regex }];
            if (sourceName === 'LTA') f.$or = [{ CarParkID: regex }, { Development: regex }, { Area: regex }, { displayNameOverride: regex }];
            if (sourceName === 'CUSTOM') f.$or = [{ code: regex }, { name: regex }, { address: regex }];
            return f;
        };

        // Fetch matching rows from each requested source, then merge + sort by
        // updatedAt desc, then slice to the requested page. We fetch up to
        // `page * limit` from each source to guarantee the merged page is
        // complete; cheap enough at current scale.
        const perSourceLimit = page * limit;
        const fetches = await Promise.all(sources.map((s) => {
            if (s === 'HDB') return HDBCarparkInformation.find(queryForSource(s)).sort({ updatedAt: -1 }).limit(perSourceLimit).lean().then((rows) => rows.map((r) => shapeUnifiedRow('HDB', r)));
            if (s === 'URA') return URAParkingPlace.find(queryForSource(s)).sort({ updatedAt: -1 }).limit(perSourceLimit).lean().then((rows) => rows.map((r) => shapeUnifiedRow('URA', r)));
            if (s === 'LTA') return LTACarpark.find(queryForSource(s)).sort({ updatedAt: -1 }).limit(perSourceLimit).lean().then((rows) => rows.map((r) => shapeUnifiedRow('LTA', r)));
            return CustomCarpark.find(queryForSource(s)).sort({ updatedAt: -1 }).limit(perSourceLimit).lean().then((rows) => rows.map((r) => shapeUnifiedRow('CUSTOM', r)));
        }));

        const merged = fetches.flat().sort((a, b) => {
            const aT = a.updatedAt ? new Date(a.updatedAt).getTime() : 0;
            const bT = b.updatedAt ? new Date(b.updatedAt).getTime() : 0;
            return bT - aT;
        });

        const totalCounts = await Promise.all(sources.map((s) => {
            if (s === 'HDB') return HDBCarparkInformation.countDocuments(queryForSource(s));
            if (s === 'URA') return URAParkingPlace.countDocuments(queryForSource(s));
            if (s === 'LTA') return LTACarpark.countDocuments(queryForSource(s));
            return CustomCarpark.countDocuments(queryForSource(s));
        }));
        const total = totalCounts.reduce((sum, n) => sum + n, 0);

        const start = (page - 1) * limit;
        const items = merged.slice(start, start + limit);

        return res.json({
            items,
            page,
            limit,
            total,
            totalPages: Math.max(1, Math.ceil(total / limit)),
        });
    } catch (error) {
        return res.status(500).json({ message: error.message });
    }
}

function modelForSource(source) {
    switch (String(source || '').toUpperCase()) {
        case 'HDB': return HDBCarparkInformation;
        case 'URA': return URAParkingPlace;
        case 'LTA': return LTACarpark;
        case 'CUSTOM': return CustomCarpark;
        default: return null;
    }
}

async function softDeleteCarparkHandler(req, res) {
    try {
        const { source, id } = req.params;
        const Model = modelForSource(source);
        if (!Model) return res.status(400).json({ message: 'Invalid source' });
        if (!mongoose.Types.ObjectId.isValid(String(id))) {
            return res.status(400).json({ message: 'Invalid id' });
        }
        const updated = await Model.findByIdAndUpdate(id, { $set: { deleted: new Date() } }, { new: true }).lean();
        if (!updated) return res.status(404).json({ message: 'Carpark not found' });
        return res.json({ message: 'Soft-deleted', id });
    } catch (error) {
        return res.status(500).json({ message: error.message });
    }
}

async function restoreCarparkHandler(req, res) {
    try {
        const { source, id } = req.params;
        const Model = modelForSource(source);
        if (!Model) return res.status(400).json({ message: 'Invalid source' });
        if (!mongoose.Types.ObjectId.isValid(String(id))) {
            return res.status(400).json({ message: 'Invalid id' });
        }
        const updated = await Model.findByIdAndUpdate(id, { $set: { deleted: null } }, { new: true }).lean();
        if (!updated) return res.status(404).json({ message: 'Carpark not found' });
        return res.json({ message: 'Restored', id });
    } catch (error) {
        return res.status(500).json({ message: error.message });
    }
}

async function togglePublishCarparkHandler(req, res) {
    try {
        const { source, id } = req.params;
        const published = Boolean(req.body?.published);
        const Model = modelForSource(source);
        if (!Model) return res.status(400).json({ message: 'Invalid source' });
        if (!mongoose.Types.ObjectId.isValid(String(id))) {
            return res.status(400).json({ message: 'Invalid id' });
        }

        const update = { published };
        if (published) {
            // Going Active — clear any stale reason left over from a previous
            // Inactive period.
            update.inactiveReason = null;
        } else {
            const reason = normalizeInactiveReason(req.body?.inactiveReason);
            if (!reason) {
                return res.status(400).json({
                    message: 'inactiveReason is required when marking a carpark Inactive. Choose Closed, Renovation, or Under Construction.'
                });
            }
            update.inactiveReason = reason;
        }

        const updated = await Model.findByIdAndUpdate(id, { $set: update }, { new: true }).lean();
        if (!updated) return res.status(404).json({ message: 'Carpark not found' });
        return res.json({ message: 'Updated', id, published, inactiveReason: update.inactiveReason });
    } catch (error) {
        return res.status(500).json({ message: error.message });
    }
}

// -- Source carpark (HDB/URA/LTA) GET + PUT ----------------------------------
// Edits go to the same records that listings/details read from, but only a
// whitelisted subset of fields is writable per source. LTA is the strictest
// because its metadata is still owned by the LTA DataMall feed (`Area`,
// `Development`, `Latitude`, `Longitude`, `Agency` are the sync-managed fields
// and are intentionally excluded here).
// For the admin edit form we always show the simple period/time/rate row
// editor. The form initialises with whatever overrides the admin has
// previously saved on the source record — empty array if none exist yet.
function fetchSourceOverrideRates(source, carparkDoc) {
    const rows = Array.isArray(carparkDoc?.adminRateRowOverrides) ? carparkDoc.adminRateRowOverrides : [];
    return [...rows].sort((a, b) => (a.orderIndex || 0) - (b.orderIndex || 0));
}

// LTACarparkRate.carpark stores the carpark *name* (e.g. "313@Somerset"),
// not the CarParkID. Match by normalised name(s) so we surface the same rate
// rows the public details page uses.
function normalizeRateNameKey(value) {
    return String(value || '').trim().toUpperCase().replace(/\s+/g, ' ');
}

// --- URA rate normalisation ------------------------------------------------
// Mirrors the logic in client `CarparkDetailsPage` so the edit form starts
// with the same row count + grouping the public details page shows.

function isNonEmptyStr(v) {
    return typeof v === 'string' && v.trim() !== '';
}

function formatUraRateText(rate, mins) {
    if (!isNonEmptyStr(rate)) return null;
    const cleaned = String(rate).replace(/[^0-9.]/g, '');
    if (!cleaned) return rate.trim();
    const dollars = Number(cleaned);
    if (!Number.isFinite(dollars)) return null;
    if (dollars === 0) return 'Free';
    const formatted = `$${dollars.toFixed(2)}`;
    const minutes = Number(mins);
    if (Number.isFinite(minutes) && minutes > 0) {
        let unit;
        if (minutes === 30) unit = 'half-hour';
        else if (minutes === 60) unit = 'hour';
        else if (minutes % 60 === 0) unit = `${minutes / 60} hour${minutes / 60 > 1 ? 's' : ''}`;
        else unit = `${minutes} mins`;
        return `${formatted} / ${unit}`;
    }
    if (isNonEmptyStr(mins)) return `${formatted} / ${String(mins).trim()}`;
    return formatted;
}

function parseUraTimeToMinutes(value) {
    if (!isNonEmptyStr(value)) return Number.POSITIVE_INFINITY;
    const s = value.trim();
    const military = s.match(/^(\d{1,2})[:.]?(\d{2})$/);
    if (military) {
        const h = Number(military[1]);
        const m = Number(military[2]);
        if (Number.isFinite(h) && Number.isFinite(m)) return h * 60 + m;
    }
    const twelve = s.match(/^(\d{1,2})[:.](\d{2})\s*(AM|PM)$/i);
    if (twelve) {
        let h = Number(twelve[1]);
        const m = Number(twelve[2]);
        if (twelve[3].toUpperCase() === 'PM' && h < 12) h += 12;
        if (twelve[3].toUpperCase() === 'AM' && h === 12) h = 0;
        if (Number.isFinite(h) && Number.isFinite(m)) return h * 60 + m;
    }
    return Number.POSITIVE_INFINITY;
}

function combineUraPeriodLabel(dayTypes) {
    const has = (x) => dayTypes.includes(x);
    if (has('Weekdays') && has('Saturday') && has('Sun / PH')) return 'All days';
    if (has('Weekdays') && has('Saturday')) return 'Mon - Sat';
    if (has('Saturday') && has('Sun / PH')) return 'Weekends';
    if (has('Weekdays') && has('Sun / PH')) return 'Weekdays & Sun / PH';
    return dayTypes.join(' & ');
}

function uraPeriodSortOrder(dayTypes) {
    if (dayTypes.length === 3) return 0;
    if (dayTypes.includes('Weekdays') && dayTypes.includes('Saturday')) return 1;
    if (dayTypes.includes('Weekdays')) return 2;
    if (dayTypes.includes('Saturday')) return 3;
    return 4;
}

function normalizeUraRateRecords(records) {
    if (!Array.isArray(records) || records.length === 0) return [];

    const carRecords = records.filter((r) => {
        const cat = String(r?.vehCat || '').toLowerCase();
        return cat === '' || cat === 'car' || cat.includes('car');
    });
    const source = carRecords.length > 0 ? carRecords : records;

    const allRows = [];
    source.forEach((rec) => {
        const timeRange = (isNonEmptyStr(rec?.startTime) && isNonEmptyStr(rec?.endTime))
            ? `${rec.startTime} - ${rec.endTime}`
            : 'All day';
        const timeSortKey = parseUraTimeToMinutes(rec?.startTime);

        const byRate = new Map();
        const addDay = (dayType, formatted) => {
            if (!formatted) return;
            const list = byRate.get(formatted) || [];
            list.push(dayType);
            byRate.set(formatted, list);
        };
        addDay('Weekdays', formatUraRateText(rec?.weekdayRate, rec?.weekdayMin));
        addDay('Saturday', formatUraRateText(rec?.satdayRate, rec?.satdayMin));
        addDay('Sun / PH', formatUraRateText(rec?.sunPHRate, rec?.sunPHMin));

        byRate.forEach((dayTypes, rate) => {
            allRows.push({
                period: combineUraPeriodLabel(dayTypes),
                time: timeRange,
                rate,
                timeSortKey,
                periodSortKey: uraPeriodSortOrder(dayTypes),
            });
        });
    });

    allRows.sort((a, b) => {
        if (a.timeSortKey !== b.timeSortKey) return a.timeSortKey - b.timeSortKey;
        return a.periodSortKey - b.periodSortKey;
    });

    return allRows.map(({ timeSortKey, periodSortKey, ...row }) => row); // eslint-disable-line no-unused-vars
}

// Starter rate rows are now derived **client-side** by re-using the same
// normalizer the public details page renders with (see
// client/src/utils/carparkRates.js). The admin form fetches the public
// carpark details endpoint when no overrides exist yet and runs the
// normalizer locally — that guarantees the editor starts with exactly the
// row count, period grouping, and rate formatting drivers see on the public
// page. The server returns an empty array here when no overrides have been
// saved, signalling "client should derive a starter set itself".
async function deriveStartingRateRows(/* source, carparkDoc */) {
    return [];
}

async function getSourceCarparkByIdHandler(req, res) {
    try {
        const { source, id } = req.params;
        const Model = modelForSource(source);
        if (!Model || source === 'CUSTOM') {
            return res.status(400).json({ message: 'Invalid source. Use /api/admin/carpark/:id for CUSTOM.' });
        }
        if (!mongoose.Types.ObjectId.isValid(String(id))) {
            return res.status(400).json({ message: 'Invalid id' });
        }
        const item = await Model.findById(id).lean();
        if (!item) return res.status(404).json({ message: 'Carpark not found' });
        const src = source.toUpperCase();
        let rateRows = fetchSourceOverrideRates(src, item);
        if (rateRows.length === 0) {
            rateRows = await deriveStartingRateRows(src, item);
        }
        return res.json({ source: src, item, rateRows });
    } catch (error) {
        return res.status(500).json({ message: error.message });
    }
}

// Whitelist of fields editable per source. Keeping this explicit prevents
// accidental writes to sync-managed fields via the generic PUT.
const EDITABLE_FIELDS = {
    HDB: [
        'displayNameOverride',
        'adminNotes',
        'published',
        'inactiveReason',
        'car_park_type',
        'type_of_parking_system',
        'short_term_parking',
        'night_parking',
        'free_parking',
        'gantry_height',
        'car_park_basement'
    ],
    URA: [
        'displayNameOverride',
        'adminNotes',
        'published',
        'inactiveReason',
        'development',
        'noCar',
        'noHeavyVehicle',
        'noMotorcycle'
    ],
    LTA: [
        'displayNameOverride',
        'adminNotes',
        'published',
        'inactiveReason'
    ]
};

function pickEditable(source, payload = {}) {
    const allowed = EDITABLE_FIELDS[source] || [];
    const out = {};
    for (const key of allowed) {
        if (key in payload) {
            let value = payload[key];
            if (typeof value === 'string') value = value.trim() || null;
            if (key === 'published') value = Boolean(value);
            if (key === 'inactiveReason') value = normalizeInactiveReason(value);
            if (key === 'gantry_height') value = toNumberOrNull(value);
            out[key] = value;
        }
    }
    // Active carparks should never carry a stale reason; clear it.
    if (out.published === true) out.inactiveReason = null;
    return out;
}

function buildOverrideRateRowsForSave(rateRows) {
    if (!Array.isArray(rateRows)) return null;
    return rateRows
        .map((row, index) => ({
            period: toTrimmedStringOrNull(row?.period),
            time: toTrimmedStringOrNull(row?.time),
            rate: toTrimmedStringOrNull(row?.rate),
            orderIndex: Number.isFinite(Number(row?.orderIndex)) ? Number(row.orderIndex) : index
        }))
        .filter((row) => row.period && row.time && row.rate);
}

async function updateSourceCarparkHandler(req, res) {
    try {
        const { source, id } = req.params;
        const src = String(source || '').toUpperCase();
        const Model = modelForSource(src);
        if (!Model || src === 'CUSTOM') {
            return res.status(400).json({ message: 'Invalid source. Use /api/admin/carpark/:id for CUSTOM.' });
        }
        if (!mongoose.Types.ObjectId.isValid(String(id))) {
            return res.status(400).json({ message: 'Invalid id' });
        }

        const updates = pickEditable(src, req.body || {});
        if (updates.published === false && !updates.inactiveReason) {
            return res.status(400).json({
                message: 'inactiveReason is required when marking a carpark Inactive. Choose Closed, Renovation, or Under Construction.'
            });
        }

        // Always save the admin-authored override rate rows (period/time/rate
        // triples) onto the source record itself — no per-source rate-row
        // schema branching anymore. Empty array clears the override.
        const overrideRows = buildOverrideRateRowsForSave(req.body?.rateRows);
        if (overrideRows !== null) {
            updates.adminRateRowOverrides = overrideRows;
        }

        const updated = await Model.findByIdAndUpdate(id, { $set: updates }, { new: true });
        if (!updated) return res.status(404).json({ message: 'Carpark not found' });

        const rateRows = fetchSourceOverrideRates(src, updated);
        return res.json({ source: src, item: updated.toObject(), rateRows });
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
    exportCustomCarparksHandler,
    getAllCarparksHandler,
    softDeleteCarparkHandler,
    restoreCarparkHandler,
    togglePublishCarparkHandler,
    getSourceCarparkByIdHandler,
    updateSourceCarparkHandler
};
