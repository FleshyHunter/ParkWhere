const mongoose = require('mongoose');

const ltaCarparkRateSchema = new mongoose.Schema({
    carpark: { type: String, required: true, index: true },
    category: { type: String, default: null },
    weekdays_rate_1: { type: String, default: null },
    weekdays_rate_2: { type: String, default: null },
    saturday_rate: { type: String, default: null },
    sunday_publicholiday_rate: { type: String, default: null }
}, {
    collection: 'lta_carpark_rates'
});

ltaCarparkRateSchema.index({ carpark: 1, category: 1 });

const LTACarparkRate = mongoose.model('LTACarparkRate', ltaCarparkRateSchema);

module.exports = LTACarparkRate;