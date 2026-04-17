const mongoose = require('mongoose');

const uraCarparkRateSchema = new mongoose.Schema({
    ppCode: { type: String, required: true, index: true },
    ppName: { type: String, default: null },
    vehCat: { type: String, default: null },
    startTime: { type: String, default: null },
    endTime: { type: String, default: null },
    weekdayRate: { type: String, default: null },
    weekdayMin: { type: String, default: null },
    satdayRate: { type: String, default: null },
    satdayMin: { type: String, default: null },
    sunPHRate: { type: String, default: null },
    sunPHMin: { type: String, default: null },
    remarks: { type: String, default: null },
    parkingSystem: { type: String, default: null },
    parkCapacity: { type: mongoose.Schema.Types.Mixed, default: null }
}, {
    collection: 'ura_carpark_rates'
});

uraCarparkRateSchema.index({ ppCode: 1, vehCat: 1, startTime: 1, endTime: 1 });

const URACarparkRate = mongoose.model('URACarparkRate', uraCarparkRateSchema);

module.exports = URACarparkRate;