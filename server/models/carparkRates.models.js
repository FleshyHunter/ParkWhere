const mongoose = require('mongoose');

const carparkRatesSchema = new mongoose.Schema({
    carpark: { type: String, required: true, unique: true },
    category: { type: String, default: null },
    weekdays_rate_1: { type: String, default: null },
    weekdays_rate_2: { type: String, default: null },
    saturday_rate: { type: String, default: null },
    sunday_publicholiday_rate: { type: String, default: null }
}, { timestamps: true });

const CarparkRates = mongoose.model('CarparkRates', carparkRatesSchema);

module.exports = CarparkRates;