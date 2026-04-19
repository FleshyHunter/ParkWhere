const mongoose = require('mongoose');

const uraParkingPlaceSchema = new mongoose.Schema({
    ppCode: { type: String, default: null, index: true },
    development: { type: String, default: null },
    noCar: { type: mongoose.Schema.Types.Mixed, default: null },
    noHeavyVehicle: { type: mongoose.Schema.Types.Mixed, default: null },
    noMotorcycle: { type: mongoose.Schema.Types.Mixed, default: null },
    incCrc: { type: String, default: null },
    sourceUpdatedAt: { type: String, default: null },
    longitude: { type: Number, default: null },
    latitude: { type: Number, default: null },
    displayNameOverride: { type: String, default: null },
    adminNotes: { type: String, default: null },
    published: { type: Boolean, default: true, index: true },
    inactiveReason: { type: String, enum: ['Closed', 'Renovation', 'Under Construction', null], default: null },
    // Admin-authored rate rows that override the URACarparkRate collection
    // when present. Same shape as CUSTOM rate rows so the edit UI can mirror
    // the create form.
    adminRateRowOverrides: {
        type: [{
            period: { type: String, default: null },
            time: { type: String, default: null },
            rate: { type: String, default: null },
            orderIndex: { type: Number, default: 0 }
        }],
        default: []
    },
    deleted: { type: Date, default: null, index: true }
}, { timestamps: true });

const URAParkingPlace = mongoose.model('URAParkingPlace', uraParkingPlaceSchema);

module.exports = URAParkingPlace;