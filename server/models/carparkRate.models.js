const mongoose = require('mongoose');

const carparkRateSchema = new mongoose.Schema({
    carparkSource: { type: String, required: true, enum: ['HDB', 'URA', 'LTA'] },
    carparkCode: { type: String, required: true },
    vehicleType: { type: String, required: true, enum: ['CAR', 'MOTORCYCLE', 'HEAVY', 'GENERAL'] },
    provider: { type: String, required: true, enum: ['LTA_DATASET', 'URA_API', 'HDB_RULES'] },
    matchMethod: { type: String, enum: ['code', 'exact_name', 'fuzzy_name', 'rule_profile'], default: 'code' },
    matchConfidence: { type: Number, default: 1 },
    rawName: { type: String, default: null },
    normalizedName: { type: String, default: null },
    category: { type: String, default: null },
    weekdaysRate1: { type: String, default: null },
    weekdaysRate2: { type: String, default: null },
    saturdayRate: { type: String, default: null },
    sundayPublicHolidayRate: { type: String, default: null },
    structuredRules: { type: mongoose.Schema.Types.Mixed, default: null },
    sourceUrl: { type: String, default: null },
    effectiveAt: { type: Date, default: Date.now },
    lastSyncedAt: { type: Date, default: Date.now }
}, {
    timestamps: true,
    collection: 'carpark_rates_normalized'
});

carparkRateSchema.index(
    { carparkSource: 1, carparkCode: 1, provider: 1, vehicleType: 1 },
    { unique: true }
);

carparkRateSchema.index({ provider: 1, vehicleType: 1, lastSyncedAt: -1 });

const CarparkRate = mongoose.model('CarparkRate', carparkRateSchema);

module.exports = CarparkRate;
