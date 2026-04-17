const mongoose = require('mongoose');

const ltaCarparkSchema = new mongoose.Schema({
    CarParkID: { type: String, required: true, unique: true, index: true },
    Area: { type: String, default: null },
    Development: { type: String, default: null },
    Agency: { type: String, default: null },
    Latitude: { type: Number, default: null },
    Longitude: { type: Number, default: null }
}, { timestamps: true, collection: 'ltacarpark' });

const LTACarpark = mongoose.model('LTACarpark', ltaCarparkSchema);

module.exports = LTACarpark;