const mongoose = require('mongoose');

const reviewSchema = new mongoose.Schema({
    carparkId: { type: String, required: true },
    carparkSource: { type: String, enum: ['LTA', 'URA'], required: true },
    carparkName: { type: String, default: null },
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    rating: { type: Number, required: true, min: 1, max: 5 },
    title: { type: String, default: '' },
    body: { type: String, required: true },
    tags: { type: [String], default: [] },
    image: {
        url: { type: String, default: null },
        storagePath: { type: String, default: null },
        originalName: { type: String, default: null },
        mimeType: { type: String, default: null },
        size: { type: Number, default: null },
    },
    flagged: { type: Boolean, default: false },
    deleted: { type: Date, default: null }
}, { timestamps: true });

reviewSchema.index({ carparkId: 1, carparkSource: 1, deleted: 1 });

const Review = mongoose.model('Review', reviewSchema);

module.exports = Review;
