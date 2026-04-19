const mongoose = require('mongoose');

// Admin-created carparks. Source is fixed to 'CUSTOM' everywhere so the
// scheduled LTA/URA/HDB sync jobs never touch these records, and the details
// page renders them as a fourth source branch.
const customCarparkSchema = new mongoose.Schema({
    code: { type: String, required: true, unique: true, index: true },
    // Which real source's display fields this custom carpark mimics. Storage
    // source is still 'CUSTOM' — this only controls which facility fields
    // appear on the admin form and the details page.
    carparkStructure: {
        type: String,
        enum: ['HDB', 'URA', 'LTA'],
        required: true
    },
    name: { type: String, default: null },
    address: { type: String, required: true },
    postalCode: { type: String, default: null },
    area: { type: String, default: null },
    latitude: { type: Number, default: null },
    longitude: { type: Number, default: null },

    availableCarLots: { type: Number, default: null },
    totalCarLots: { type: Number, default: null },
    availableMotorcycleLots: { type: Number, default: null },
    totalMotorcycleLots: { type: Number, default: null },
    availableHeavyCarLots: { type: Number, default: null },
    totalHeavyCarLots: { type: Number, default: null },

    carParkType: { type: String, default: null },
    parkingSystem: { type: String, default: null },
    shortTermParking: { type: String, default: null },
    nightParking: { type: String, default: null },
    freeParking: { type: String, default: null },
    gantryHeight: { type: Number, default: null },

    // `published=true` means Active (visible normally). `published=false` means
    // Inactive — still visible publicly but with a reason badge so drivers see
    // *why* it's currently unavailable.
    published: { type: Boolean, default: true, index: true },
    inactiveReason: { type: String, enum: ['Closed', 'Renovation', 'Under Construction', null], default: null },

    // Soft-delete. Non-null means the carpark is hidden everywhere public
    // but can be restored from the admin Management page.
    deleted: { type: Date, default: null, index: true },

    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    lastModifiedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null }
}, {
    timestamps: true,
    collection: 'custom_carparks'
});

const CustomCarpark = mongoose.model('CustomCarpark', customCarparkSchema);

module.exports = CustomCarpark;
