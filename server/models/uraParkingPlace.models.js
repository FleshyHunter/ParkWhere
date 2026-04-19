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
    deleted: { type: Date, default: null, index: true }
}, { timestamps: true });

const URAParkingPlace = mongoose.model('URAParkingPlace', uraParkingPlaceSchema);

module.exports = URAParkingPlace;