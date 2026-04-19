const mongoose = require('mongoose');

const hdbCarparkInformationSchema = new mongoose.Schema({
    car_park_no: { type: String, required: true, unique: true },
    address: { type: String, default: null },
    x_coord: { type: Number, default: null },
    y_coord: { type: Number, default: null },
    car_park_type: { type: String, default: null },
    type_of_parking_system: { type: String, default: null },
    short_term_parking: { type: String, default: null },
    free_parking: { type: String, default: null },
    night_parking: { type: String, default: null },
    car_park_decks: { type: Number, default: null },
    gantry_height: { type: Number, default: null },
    car_park_basement: { type: String, default: null },
    displayNameOverride: { type: String, default: null },
    adminNotes: { type: String, default: null },
    parkingRateOverride: { type: String, default: null },
    published: { type: Boolean, default: true, index: true },
    inactiveReason: { type: String, enum: ['Closed', 'Renovation', 'Under Construction', null], default: null },
    // Admin-authored rate rows that override the HDB default rate text when
    // present. Same shape as CUSTOM rate rows so the edit UI can mirror create.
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

const HDBCarparkInformation = mongoose.model('HDBCarparkInformation', hdbCarparkInformationSchema);

module.exports = HDBCarparkInformation;