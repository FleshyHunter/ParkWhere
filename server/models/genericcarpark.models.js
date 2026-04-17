const mongoose = require('mongoose');

const genericCarparkSchema = new mongoose.Schema({
    hdbCarparkInformationId: { type: mongoose.Schema.Types.ObjectId, ref: 'HDBCarparkInformation' },
    uraParkingPlaceId: { type: mongoose.Schema.Types.ObjectId, ref: 'URAParkingPlace' },
    ltaCarparkId: { type: mongoose.Schema.Types.ObjectId, ref: 'LTACarpark' }
}, { timestamps: true, collection: 'genericcarpark' });

genericCarparkSchema.index(
    { hdbCarparkInformationId: 1 },
    {
        unique: true,
        partialFilterExpression: { hdbCarparkInformationId: { $exists: true } }
    }
);
genericCarparkSchema.index(
    { uraParkingPlaceId: 1 },
    {
        unique: true,
        partialFilterExpression: { uraParkingPlaceId: { $exists: true } }
    }
);
genericCarparkSchema.index(
    { ltaCarparkId: 1 },
    {
        unique: true,
        partialFilterExpression: { ltaCarparkId: { $exists: true } }
    }
);

const GenericCarpark = mongoose.model('GenericCarpark', genericCarparkSchema);

module.exports = GenericCarpark;