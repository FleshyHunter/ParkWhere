const mongoose = require('mongoose');

// A single-document counter used to hand out monotonically increasing code
// suffixes for admin-created carparks (CUSTOM-0001, CUSTOM-0002, ...). Using
// findOneAndUpdate with $inc makes the allocation atomic so two admins
// creating simultaneously can't both receive the same number.
const customCarparkCounterSchema = new mongoose.Schema({
    key: { type: String, required: true, unique: true, default: 'customCarpark' },
    value: { type: Number, required: true, default: 0 }
}, {
    collection: 'custom_carpark_counters'
});

const CustomCarparkCounter = mongoose.model('CustomCarparkCounter', customCarparkCounterSchema);

module.exports = CustomCarparkCounter;
