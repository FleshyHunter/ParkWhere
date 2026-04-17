const mongoose = require('mongoose');
const Review = require('../models/review.models');
const User = require('../models/user.models');

function shapeAppReview(reviewDoc, userDoc) {
    if (!reviewDoc) return null;
    const r = reviewDoc.toObject ? reviewDoc.toObject() : reviewDoc;
    return {
        source: 'app',
        _id: r._id,
        carparkId: r.carparkId,
        carparkSource: r.carparkSource,
        carparkName: r.carparkName || null,
        userId: r.userId,
        userName: userDoc ? userDoc.name : 'Unknown',
        userEmail: userDoc ? userDoc.email : null,
        rating: r.rating,
        title: r.title || '',
        body: r.body,
        tags: Array.isArray(r.tags) ? r.tags : [],
        createdAt: r.createdAt,
        updatedAt: r.updatedAt
    };
}

const getAllReviewsHandlerJSON = async (req, res) => {
    try {
        const reviews = await Review.find({ deleted: null }).sort({ createdAt: -1 });

        const userIds = [...new Set(reviews.map((r) => r.userId.toString()))];
        const users = await User.find({ _id: { $in: userIds } });
        const userMap = new Map(users.map((u) => [u._id.toString(), u]));

        return res.status(200).json({
            reviews: reviews.map((r) => shapeAppReview(r, userMap.get(r.userId.toString())))
        });
    } catch (error) {
        return res.status(500).json({ message: error.message });
    }
};

const deleteReviewByAdminHandlerJSON = async (req, res) => {
    try {
        const { id } = req.params;
        if (!mongoose.Types.ObjectId.isValid(id)) {
            return res.status(400).json({ errors: ['Invalid review id.'] });
        }

        const review = await Review.findOne({ _id: id, deleted: null });
        if (!review) {
            return res.status(404).json({ errors: ['Review not found.'] });
        }

        review.deleted = new Date();
        await review.save();

        return res.status(200).json({ messages: ['Review deleted successfully.'] });
    } catch (error) {
        return res.status(500).json({ message: error.message });
    }
};

module.exports = {
    getAllReviewsHandlerJSON,
    deleteReviewByAdminHandlerJSON
};
