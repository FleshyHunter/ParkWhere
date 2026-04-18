const mongoose = require('mongoose');
const Review = require('../models/review.models');
const User = require('../models/user.models');
const { validateReviewFields } = require('../middleware/validate');
const fetchGoogleReviewsForPlace = require('../middleware/fetchGoogleReviewsForPlace');

// Lazy in-memory cache for Google reviews keyed by `${carparkSource}:${carparkId}`.
// We do NOT prefetch on a cron because there are thousands of carparks and the
// Places API is paid/quota-limited.
const GOOGLE_REVIEWS_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours on success / no-match
const GOOGLE_REVIEWS_ERROR_TTL_MS = 5 * 60 * 1000; // 5 minutes on error (negative cache)
const cachedGoogleReviewsByCarpark = {};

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
        userName: userDoc ? userDoc.name : (r.userName || 'Unknown'),
        rating: r.rating,
        title: r.title || '',
        body: r.body,
        tags: Array.isArray(r.tags) ? r.tags : [],
        createdAt: r.createdAt,
        updatedAt: r.updatedAt
    };
}

function sanitizeTagsInput(tags) {
    if (tags === undefined) return undefined;
    if (tags === null) return [];
    if (!Array.isArray(tags)) return tags;
    const seen = new Set();
    const result = [];
    for (const tag of tags) {
        if (typeof tag !== 'string') {
            result.push(tag);
            continue;
        }
        const trimmed = tag.trim();
        if (!trimmed || seen.has(trimmed)) continue;
        seen.add(trimmed);
        result.push(trimmed);
    }
    return result;
}

function parsePositiveInt(value, fallback) {
    const parsed = Number.parseInt(value, 10);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

async function getCachedGoogleReviews(carparkSource, carparkId, carparkName) {
    if (!process.env.GOOGLE_PLACES_KEY) {
        return null;
    }

    const cacheKey = `${carparkSource}:${carparkId}`;
    const cached = cachedGoogleReviewsByCarpark[cacheKey];
    if (cached) {
        const ttl = cached.data ? GOOGLE_REVIEWS_TTL_MS : GOOGLE_REVIEWS_ERROR_TTL_MS;
        if ((Date.now() - cached.fetchedAt) < ttl) {
            return cached.data;
        }
    }

    const query = carparkName
        ? `${carparkName} carpark Singapore`
        : `${carparkId} carpark Singapore`;

    const data = await fetchGoogleReviewsForPlace(query);
    // Cache both success (data) and failure (null) so a transient Google API
    // outage doesn't cause us to retry on every request.
    cachedGoogleReviewsByCarpark[cacheKey] = { fetchedAt: Date.now(), data };
    return data;
}

const listReviewsForCarparkHandlerJSON = async (req, res) => {
    try {
        const { carparkId, carparkSource, carparkName } = req.query;

        if (!carparkId || !carparkSource) {
            return res.status(400).json({ errors: ['carparkId and carparkSource are required query parameters.'] });
        }

        if (!['LTA', 'URA'].includes(carparkSource)) {
            return res.status(400).json({ errors: ['carparkSource must be either "LTA" or "URA".'] });
        }

        const reviews = await Review.find({
            carparkId,
            carparkSource,
            deleted: null
        }).sort({ createdAt: -1 });

        const userIds = [...new Set(reviews.map((r) => r.userId.toString()))];
        const users = await User.find({ _id: { $in: userIds } });
        const userMap = new Map(users.map((u) => [u._id.toString(), u]));

        const appReviews = reviews.map((r) => shapeAppReview(r, userMap.get(r.userId.toString())));

        let google = null;
        try {
            google = await getCachedGoogleReviews(carparkSource, carparkId, carparkName);
        } catch (googleError) {
            console.error('[Reviews] Failed to fetch Google reviews:', googleError.message);
        }

        const googleReviews = (google && Array.isArray(google.reviews)) ? google.reviews : [];

        const appAverage = appReviews.length > 0
            ? appReviews.reduce((sum, r) => sum + r.rating, 0) / appReviews.length
            : null;

        return res.status(200).json({
            carparkId,
            carparkSource,
            appReviews,
            googleReviews,
            appAverageRating: appAverage,
            googlePlace: google ? {
                placeId: google.placeId,
                displayName: google.displayName,
                rating: google.rating,
                userRatingCount: google.userRatingCount
            } : null
        });
    } catch (error) {
        return res.status(500).json({ message: error.message });
    }
};

const createReviewHandlerJSON = async (req, res) => {
    try {
        if (!req.user) {
            return res.status(401).json({ errors: ['Unauthorized'] });
        }
        const userId = req.user._id.toString();
        if (!mongoose.Types.ObjectId.isValid(userId)) {
            return res.status(400).json({ errors: ['Invalid user id.'] });
        }

        const user = await User.findOne({ _id: req.user._id, deleted: null });
        if (!user) {
            return res.status(401).json({ errors: ['Unauthorized'] });
        }
        if (user.status !== 'Activated') {
            return res.status(403).json({ errors: ['Please verify your account before leaving a comment or rating.'] });
        }

        const { carparkId, carparkSource, carparkName, rating, title, body, tags } = req.body;
        const reviewData = {
            carparkId: typeof carparkId === 'string' ? carparkId.trim() : carparkId,
            carparkSource,
            carparkName: typeof carparkName === 'string' ? carparkName.trim() : null,
            rating,
            title: typeof title === 'string' ? title.trim() : '',
            body: typeof body === 'string' ? body.trim() : body,
            tags: sanitizeTagsInput(tags)
        };

        const errors = validateReviewFields(reviewData);
        if (errors.length > 0) {
            return res.status(400).json({ errors });
        }

        const review = await Review.create({
            carparkId: reviewData.carparkId,
            carparkSource: reviewData.carparkSource,
            carparkName: reviewData.carparkName,
            userId,
            rating: Number(reviewData.rating),
            title: reviewData.title,
            body: reviewData.body,
            tags: Array.isArray(reviewData.tags) ? reviewData.tags : []
        });

        return res.status(201).json({
            messages: ['Review created successfully.'],
            review: shapeAppReview(review, user)
        });
    } catch (error) {
        return res.status(500).json({ message: error.message });
    }
};

const updateReviewHandlerJSON = async (req, res) => {
    try {
        if (!req.user) {
            return res.status(401).json({ errors: ['Unauthorized'] });
        }
        if (req.user.status !== 'Activated') {
            return res.status(403).json({ errors: ['Please verify your account before leaving a comment or rating.'] });
        }
        const userId = req.user._id.toString();

        const { id } = req.params;
        if (!mongoose.Types.ObjectId.isValid(id)) {
            return res.status(400).json({ errors: ['Invalid review id.'] });
        }

        const review = await Review.findOne({ _id: id, deleted: null });
        if (!review) {
            return res.status(404).json({ errors: ['Review not found.'] });
        }

        if (review.userId.toString() !== userId) {
            return res.status(403).json({ errors: ['You can only edit your own reviews.'] });
        }

        const { rating, title, body, tags } = req.body;
        const sanitizedTags = sanitizeTagsInput(tags);
        const merged = {
            carparkId: review.carparkId,
            carparkSource: review.carparkSource,
            rating: rating !== undefined ? rating : review.rating,
            title: title !== undefined ? title : review.title,
            body: body !== undefined ? (typeof body === 'string' ? body.trim() : body) : review.body,
            tags: tags !== undefined ? sanitizedTags : (Array.isArray(review.tags) ? review.tags : [])
        };

        const errors = validateReviewFields(merged);
        if (errors.length > 0) {
            return res.status(400).json({ errors });
        }

        if (rating !== undefined) review.rating = Number(merged.rating);
        if (title !== undefined) review.title = typeof title === 'string' ? title.trim() : '';
        if (body !== undefined) review.body = merged.body;
        if (tags !== undefined) review.tags = Array.isArray(sanitizedTags) ? sanitizedTags : [];

        await review.save();
        const user = await User.findById(userId);

        return res.status(200).json({
            messages: ['Review updated successfully.'],
            review: shapeAppReview(review, user)
        });
    } catch (error) {
        return res.status(500).json({ message: error.message });
    }
};

const deleteReviewHandlerJSON = async (req, res) => {
    try {
        if (!req.user) {
            return res.status(401).json({ errors: ['Unauthorized'] });
        }
        const userId = req.user._id.toString();

        const { id } = req.params;
        if (!mongoose.Types.ObjectId.isValid(id)) {
            return res.status(400).json({ errors: ['Invalid review id.'] });
        }

        const review = await Review.findOne({ _id: id, deleted: null });
        if (!review) {
            return res.status(404).json({ errors: ['Review not found.'] });
        }

        if (review.userId.toString() !== userId) {
            return res.status(403).json({ errors: ['You can only delete your own reviews.'] });
        }

        review.deleted = new Date();
        await review.save();

        return res.status(200).json({ messages: ['Review deleted successfully.'] });
    } catch (error) {
        return res.status(500).json({ message: error.message });
    }
};

const listMyReviewsHandlerJSON = async (req, res) => {
    try {
        if (!req.user) {
            return res.status(401).json({ errors: ['Unauthorized'] });
        }
        const userId = req.user._id.toString();
        if (!mongoose.Types.ObjectId.isValid(userId)) {
            return res.status(400).json({ errors: ['Invalid user id.'] });
        }

        const page = parsePositiveInt(req.query?.page, 1);
        const limit = Math.min(parsePositiveInt(req.query?.limit, 10), 200);
        const searchQuery = typeof req.query?.q === 'string' ? req.query.q.trim() : '';
        const filter = { userId, deleted: null };

        if (searchQuery) {
            const escapedQuery = searchQuery.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
            const searchRegex = new RegExp(escapedQuery, 'i');
            const parsedRating = Number(searchQuery);
            const searchConditions = [
                { carparkName: searchRegex },
                { carparkId: searchRegex },
                { carparkSource: searchRegex },
                { title: searchRegex },
                { body: searchRegex },
            ];

            if (Number.isFinite(parsedRating)) {
                searchConditions.push({ rating: parsedRating });
            }

            filter.$or = searchConditions;
        }

        const totalRecords = await Review.countDocuments(filter);
        const totalPages = Math.max(1, Math.ceil(totalRecords / limit));
        const safePage = Math.min(page, totalPages);
        const skip = (safePage - 1) * limit;

        const reviews = await Review.find(filter)
            .sort({ createdAt: -1 })
            .skip(skip)
            .limit(limit);
        const user = await User.findById(userId);

        return res.status(200).json({
            reviews: reviews.map((r) => shapeAppReview(r, user)),
            pagination: {
                page: safePage,
                limit,
                totalPages,
                totalRecords,
                hasPrev: safePage > 1,
                hasNext: safePage < totalPages,
            },
        });
    } catch (error) {
        return res.status(500).json({ message: error.message });
    }
};

module.exports = {
    listReviewsForCarparkHandlerJSON,
    createReviewHandlerJSON,
    updateReviewHandlerJSON,
    deleteReviewHandlerJSON,
    listMyReviewsHandlerJSON
};
