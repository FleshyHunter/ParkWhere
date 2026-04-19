const mongoose = require('mongoose');

const ltaCarparkSchema = new mongoose.Schema({
    CarParkID: { type: String, required: true, unique: true, index: true },
    Area: { type: String, default: null },
    Development: { type: String, default: null },
    Agency: { type: String, default: null },
    Latitude: { type: Number, default: null },
    Longitude: { type: Number, default: null },
    displayNameOverride: { type: String, default: null },
    adminNotes: { type: String, default: null },
    published: { type: Boolean, default: true, index: true },
    inactiveReason: { type: String, enum: ['Closed', 'Renovation', 'Under Construction', null], default: null },
    // Admin-authored rate rows that override the LTACarparkRate collection when
    // present. Same shape as CUSTOM rate rows (period/time/rate triple) so the
    // edit UI can mirror the create form.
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
}, { timestamps: true, collection: 'ltacarpark' });

const LTACarpark = mongoose.model('LTACarpark', ltaCarparkSchema);

module.exports = LTACarpark;