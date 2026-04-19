const mongoose = require('mongoose');

// Rate rows attached to an admin-created CustomCarpark. Free-form `period`
// (e.g. "Weekdays", "Fri - Sun/PH") and `time` (e.g. "7am - 5pm", "All day")
// so admins can match the style of any of the three real sources.
const customCarparkRateSchema = new mongoose.Schema({
    carparkId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'CustomCarpark',
        required: true,
        index: true
    },
    period: { type: String, required: true },
    time: { type: String, required: true },
    rate: { type: String, required: true },
    orderIndex: { type: Number, default: 0 }
}, {
    timestamps: true,
    collection: 'custom_carpark_rates'
});

customCarparkRateSchema.index({ carparkId: 1, orderIndex: 1 });

const CustomCarparkRate = mongoose.model('CustomCarparkRate', customCarparkRateSchema);

module.exports = CustomCarparkRate;
