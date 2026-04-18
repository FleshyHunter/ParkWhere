const mongoose = require('mongoose');

const hdbSpecialCarparkRateSchema = new mongoose.Schema({
    car_park_no: { type: String, required: true, unique: true },
    location_of_car_park: { type: String, default: null }
}, {
    timestamps: true,
    collection: 'hdb_special_carpark_rates'
});

const HDBSpecialCarparkRate = mongoose.model('HDBSpecialCarparkRate', hdbSpecialCarparkRateSchema);

module.exports = HDBSpecialCarparkRate;