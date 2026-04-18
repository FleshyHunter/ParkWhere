const fs = require('fs');
const mongoose = require('mongoose');
const Review = require('../models/review.models');
const User = require('../models/user.models');

const PROFANITY_DICTIONARY = [
    'fuck',
    'fk',
    'fucking',
    'fking',
    'shit',
    'shity',
    'shitty',
    'ass',
    'asshole',
    'trash',
    'garbage',
];

const SORTED_PROFANITY_TERMS = [...PROFANITY_DICTIONARY].sort((a, b) => b.length - a.length);
const PROFANITY_REGEX = new RegExp(SORTED_PROFANITY_TERMS.map((term) => term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|'), 'i');

function escapeRegex(text) {
    return String(text || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function parsePaginationParams(query) {
    const page = Math.max(Number.parseInt(query?.page, 10) || 1, 1);
    const limit = Math.min(Math.max(Number.parseInt(query?.limit, 10) || 5, 1), 200);
    return { page, limit };
}

function buildReviewQueryStages({ searchQuery = '', selectedFlag = '', selectedProfanity = '' }) {
    const stages = [
        { $match: { deleted: null } },
        {
            $lookup: {
                from: User.collection.name,
                localField: 'userId',
                foreignField: '_id',
                as: 'user',
            },
        },
        {
            $unwind: {
                path: '$user',
                preserveNullAndEmptyArrays: true,
            },
        },
    ];

    const trimmedQuery = String(searchQuery || '').trim();
    const safeRegex = trimmedQuery ? new RegExp(escapeRegex(trimmedQuery), 'i') : null;
    const filter = {};

    if (selectedFlag === 'flagged') {
        filter.flagged = true;
    }

    if (selectedProfanity === 'profanity') {
        filter.body = { $regex: PROFANITY_REGEX };
    }

    if (safeRegex) {
        filter.$or = [
            { carparkName: { $regex: safeRegex } },
            { carparkId: { $regex: safeRegex } },
            { carparkSource: { $regex: safeRegex } },
            { title: { $regex: safeRegex } },
            { body: { $regex: safeRegex } },
            { 'user.name': { $regex: safeRegex } },
            { 'user.email': { $regex: safeRegex } },
        ];
    }

    if (Object.keys(filter).length > 0) {
        stages.push({ $match: filter });
    }

    return stages;
}

async function removeStoredImage(image) {
    const storagePath = image && image.storagePath;
    if (!storagePath) {
        return;
    }

    try {
        await fs.promises.unlink(storagePath);
    } catch (error) {
        if (error.code !== 'ENOENT') {
            console.error('[AdminReviews] Failed to remove image file:', error.message);
        }
    }
}

const getAllReviewsHandlerJSON = async (req, res) => {
    try {
        const searchQuery = (req.query.q || '').trim();
        const selectedFlag = (req.query.flag || '').trim().toLowerCase();
        const selectedProfanity = (req.query.profanity || '').trim().toLowerCase();
        const { page, limit } = parsePaginationParams(req.query);

        const baseStages = buildReviewQueryStages({
            searchQuery,
            selectedFlag,
            selectedProfanity,
        });

        const [countResult, statsResult] = await Promise.all([
            Review.aggregate([
                ...baseStages,
                { $count: 'count' },
            ]),
            Review.aggregate([
                { $match: { deleted: null } },
                {
                    $group: {
                        _id: null,
                        totalReviews: { $sum: 1 },
                        flaggedReviews: {
                            $sum: {
                                $cond: [{ $eq: [{ $ifNull: ['$flagged', false] }, true] }, 1, 0],
                            },
                        },
                        profaneReviews: {
                            $sum: {
                                $cond: [{ $regexMatch: { input: { $ifNull: ['$body', ''] }, regex: PROFANITY_REGEX } }, 1, 0],
                            },
                        },
                        averageRating: { $avg: '$rating' },
                    },
                },
            ]),
        ]);

        const totalRecords = countResult[0]?.count || 0;
        const totalPages = Math.max(Math.ceil(totalRecords / limit), 1);
        const safePage = Math.min(page, totalPages);
        const skip = (safePage - 1) * limit;

        const reviews = await Review.aggregate([
            ...baseStages,
            { $sort: { createdAt: -1, _id: -1 } },
            { $skip: skip },
            { $limit: limit },
            {
                $project: {
                    source: { $literal: 'app' },
                    _id: 1,
                    carparkId: 1,
                    carparkSource: 1,
                    carparkName: { $ifNull: ['$carparkName', null] },
                    userId: 1,
                    userName: { $ifNull: ['$user.name', 'Unknown'] },
                    userEmail: { $ifNull: ['$user.email', null] },
                    rating: 1,
                    title: { $ifNull: ['$title', ''] },
                    body: 1,
                    tags: { $ifNull: ['$tags', []] },
                    image: {
                        url: { $ifNull: ['$image.url', null] },
                        originalName: { $ifNull: ['$image.originalName', null] },
                        mimeType: { $ifNull: ['$image.mimeType', null] },
                        size: { $ifNull: ['$image.size', null] },
                    },
                    flagged: { $ifNull: ['$flagged', false] },
                    createdAt: 1,
                    updatedAt: 1,
                },
            },
        ]);

        const stats = statsResult[0] || {
            totalReviews: 0,
            flaggedReviews: 0,
            profaneReviews: 0,
            averageRating: 0,
        };

        return res.status(200).json({
            reviews,
            stats: {
                totalReviews: stats.totalReviews || 0,
                flaggedReviews: stats.flaggedReviews || 0,
                profaneReviews: stats.profaneReviews || 0,
                averageRating: Number((stats.averageRating || 0).toFixed(1)),
            },
            pagination: {
                page: safePage,
                limit,
                totalPages,
                totalRecords,
                hasPrev: safePage > 1,
                hasNext: safePage < totalPages,
            },
            searchQuery,
            selectedFlag,
            selectedProfanity,
        });
    } catch (error) {
        return res.status(500).json({ message: error.message });
    }
};

const flagReviewByAdminHandlerJSON = async (req, res) => {
    try {
        const { id } = req.params;
        if (!mongoose.Types.ObjectId.isValid(id)) {
            return res.status(400).json({ errors: ['Invalid review id.'] });
        }

        const review = await Review.findOne({ _id: id, deleted: null });
        if (!review) {
            return res.status(404).json({ errors: ['Review not found.'] });
        }

        if (review.flagged) {
            return res.status(200).json({ messages: ['Review already flagged.'] });
        }

        review.flagged = true;
        await review.save();

        return res.status(200).json({ messages: ['Review flagged successfully.'] });
    } catch (error) {
        return res.status(500).json({ message: error.message });
    }
};

const unflagReviewByAdminHandlerJSON = async (req, res) => {
    try {
        const { id } = req.params;
        if (!mongoose.Types.ObjectId.isValid(id)) {
            return res.status(400).json({ errors: ['Invalid review id.'] });
        }

        const review = await Review.findOne({ _id: id, deleted: null });
        if (!review) {
            return res.status(404).json({ errors: ['Review not found.'] });
        }

        if (!review.flagged) {
            return res.status(200).json({ messages: ['Review already unflagged.'] });
        }

        review.flagged = false;
        await review.save();

        return res.status(200).json({ messages: ['Review unflagged successfully.'] });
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
        await removeStoredImage(review.image);

        return res.status(200).json({ messages: ['Review deleted successfully.'] });
    } catch (error) {
        return res.status(500).json({ message: error.message });
    }
};

module.exports = {
    getAllReviewsHandlerJSON,
    flagReviewByAdminHandlerJSON,
    unflagReviewByAdminHandlerJSON,
    deleteReviewByAdminHandlerJSON
};
