const mongoose = require('mongoose');
const Advertisement = require('../models/ad.models');
const User = require('../models/user.models');
const PushSubscription = require('../models/pushSubscription.models');
const NotificationHistory = require('../models/notificationHistory.models');
const { getStripeClient } = require('../middleware/stripe');
const {
    createNotificationHistoryEntry,
    updateNotificationHistoryEntry,
    deliverNotificationToSubscription,
} = require('./notificationDelivery.helpers');

const AD_EXPIRY_REMINDER_CATEGORY = 'ad-expiry-1day';
const DEFAULT_EXPIRY_REMINDER_INTERVAL_MS = 60 * 60 * 1000;

let adExpiryReminderIntervalHandle = null;
let isAdExpiryReminderScanRunning = false;

function isStoredAdImagePath(value) {
    return /^\/uploads\/ad-images\/[a-zA-Z0-9._-]+$/.test(String(value || '').trim());
}

function getPublicApiBaseUrl(req) {
    const forwardedProto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim();
    const forwardedHost = String(req.headers['x-forwarded-host'] || '').split(',')[0].trim();
    const protocol = forwardedProto || req.protocol;
    const host = forwardedHost || req.get('host');
    return `${protocol}://${host}`;
}

function resolveAdImageUrl(value, req) {
    const imageValue = String(value || '').trim();
    if (!imageValue) {
        return imageValue;
    }

    if (isStoredAdImagePath(imageValue)) {
        return `${getPublicApiBaseUrl(req)}${imageValue}`;
    }

    return imageValue;
}

function sanitizeAdminAd(adDoc, req) {
    const ad = adDoc?.toObject ? adDoc.toObject() : adDoc;
    if (!ad) {
        return null;
    }

    return {
        id: ad._id,
        title: ad.title,
        description: ad.description,
        imageUrl: resolveAdImageUrl(ad.imageUrl, req),
        targetUrl: ad.targetUrl,
        ctaLabel: ad.ctaLabel,
        targetLocationName: ad.targetLocationName,
        targetRadiusKm: ad.targetRadiusKm,
        billingPlan: ad.billingPlan || 'monthly',
        workflowStatus: ad.workflowStatus,
        paymentStatus: ad.paymentStatus,
        isActive: ad.isActive,
        rejectionReason: ad.rejectionReason,
        stripeSubscriptionId: ad.stripeSubscriptionId,
        stripeLastPaymentIntentId: ad.stripeLastPaymentIntentId,
        stripeLastRefundId: ad.stripeLastRefundId,
        reviewedAt: ad.reviewedAt,
        createdAt: ad.createdAt,
        updatedAt: ad.updatedAt,
        business: ad.businessUserId
            ? {
                id: ad.businessUserId._id,
                name: ad.businessUserId.name,
                email: ad.businessUserId.email,
            }
            : null,
    };
}

function getFrontEndUrl(path = '/') {
    const baseUrl = String(process.env.FRONT_END_URL || '').trim().replace(/\/$/, '');
    if (!baseUrl) {
        return path;
    }

    if (!path.startsWith('/')) {
        return `${baseUrl}/${path}`;
    }

    return `${baseUrl}${path}`;
}

function getPlanMonths(plan) {
    if (plan === 'six_month') {
        return 6;
    }

    if (plan === 'yearly') {
        return 12;
    }

    return 1;
}

function getAdEndDate(ad) {
    const reviewedAt = ad?.reviewedAt ? new Date(ad.reviewedAt) : null;
    if (!reviewedAt || Number.isNaN(reviewedAt.getTime())) {
        return null;
    }

    const endDate = new Date(reviewedAt);
    endDate.setMonth(endDate.getMonth() + getPlanMonths(ad?.billingPlan));
    return endDate;
}

function formatDateTimeForNotification(value) {
    if (!value) {
        return 'TBD';
    }

    const date = new Date(value);
    if (Number.isNaN(date.getTime())) {
        return 'TBD';
    }

    return date.toLocaleString();
}

function normalizeUserId(value) {
    if (!value) {
        return null;
    }

    if (typeof value === 'object' && value._id) {
        return String(value._id);
    }

    return String(value);
}

async function sendPushNotificationToUser({ userId, title, body, url, tag, category, dedupeByCategoryTag = false }) {
    const normalizedUserId = normalizeUserId(userId);
    if (!normalizedUserId || !mongoose.Types.ObjectId.isValid(normalizedUserId)) {
        return { sentCount: 0, failedCount: 0, skipped: true };
    }

    if (dedupeByCategoryTag) {
        const existing = await NotificationHistory.findOne({
            userId: normalizedUserId,
            category,
            tag,
            status: 'sent',
        }).lean();

        if (existing) {
            return { sentCount: 0, failedCount: 0, skipped: true };
        }
    }

    const subscriptions = await PushSubscription.find({ userId: normalizedUserId }).sort({ updatedAt: -1, createdAt: -1 });
    if (!subscriptions.length) {
        return { sentCount: 0, failedCount: 0, skipped: true };
    }

    let sentCount = 0;
    let failedCount = 0;

    for (const subscription of subscriptions) {
        const payload = { title, body, tag, url };
        const historyEntry = await createNotificationHistoryEntry({
            userId: normalizedUserId,
            deviceId: subscription.deviceId,
            subscription,
            payload,
            category,
            status: 'scheduled',
        });

        try {
            await deliverNotificationToSubscription({
                subscription,
                historyEntry,
                payload,
                removeSubscriptionByEndpoint: async (endpoint) => {
                    await PushSubscription.deleteOne({ endpoint });
                },
                expiredMessage: 'Push subscription expired and was removed.',
            });

            await updateNotificationHistoryEntry(historyEntry, {
                status: 'sent',
                sentAt: new Date(),
                errorMessage: null,
            });
            sentCount += 1;
        } catch (error) {
            await updateNotificationHistoryEntry(historyEntry, {
                status: 'failed',
                errorMessage: error.message,
            });
            failedCount += 1;
        }
    }

    return { sentCount, failedCount, skipped: false };
}

async function notifyBusinessUserOnAdModeration({ ad, status, reason = '' }) {
    const businessUserId = normalizeUserId(ad?.businessUserId);
    if (!businessUserId) {
        return;
    }

    const adTitle = String(ad?.title || 'Your advertisement');
    const moderationMetaByStatus = {
        approved: {
            title: 'Ad approved',
            body: `${adTitle} was approved by admin and is now available in the campaign pipeline.`,
            category: 'business-ad-approved',
        },
        rejected: {
            title: 'Ad rejected',
            body: `${adTitle} was rejected by admin.${reason ? ` Reason: ${reason}` : ''}`,
            category: 'business-ad-rejected',
        },
        canceled: {
            title: 'Ad canceled',
            body: `${adTitle} was canceled by admin.${reason ? ` Reason: ${reason}` : ''}`,
            category: 'business-ad-canceled',
        },
    };

    const moderationMeta = moderationMetaByStatus[status] || moderationMetaByStatus.rejected;

    await sendPushNotificationToUser({
        userId: businessUserId,
        title: moderationMeta.title,
        body: moderationMeta.body,
        url: getFrontEndUrl('/business/dashboard'),
        tag: `business-ad-${status}-${ad._id}-${Date.now()}`,
        category: moderationMeta.category,
        dedupeByCategoryTag: false,
    });
}

async function processAdRefund({ ad, issueRefund }) {
    const refundResult = {
        attempted: false,
        refunded: false,
        message: 'Refund not requested.',
        refundId: null,
    };

    if (issueRefund) {
        refundResult.attempted = true;

        try {
            const stripe = getStripeClient();
            const paymentIntentId = await resolvePaymentIntentForRefund(ad, stripe);

            if (paymentIntentId) {
                const refund = await stripe.refunds.create({
                    payment_intent: paymentIntentId,
                    reason: 'requested_by_customer',
                });

                refundResult.refunded = true;
                refundResult.refundId = refund.id;
                refundResult.message = 'Refund processed successfully.';
                ad.stripeLastRefundId = refund.id;
                ad.stripeLastPaymentIntentId = paymentIntentId;
                ad.paymentStatus = 'refunded';
            } else {
                refundResult.message = 'No payment record found to refund.';
            }

            if (ad.stripeSubscriptionId) {
                await stripe.subscriptions.cancel(ad.stripeSubscriptionId);
            }
        } catch (refundError) {
            refundResult.message = `Refund attempt failed: ${refundError.message}`;
        }
    }

    if (!issueRefund) {
        ad.paymentStatus = ad.paymentStatus === 'paid' ? 'canceled' : ad.paymentStatus;
    }

    return refundResult;
}

async function notifyAdExpiringInOneDay({ ad, endDate }) {
    const adTitle = String(ad?.title || 'Advertisement');
    const businessUserId = normalizeUserId(ad?.businessUserId);
    const expiryDateKey = new Date(endDate).toISOString().slice(0, 10);

    const businessTag = `ad-expiry-1day-business-${ad._id}-${expiryDateKey}`;
    await sendPushNotificationToUser({
        userId: businessUserId,
        title: 'Ad expires in 1 day',
        body: `${adTitle} will expire on ${formatDateTimeForNotification(endDate)}.`,
        url: getFrontEndUrl('/business/dashboard'),
        tag: businessTag,
        category: AD_EXPIRY_REMINDER_CATEGORY,
        dedupeByCategoryTag: true,
    });

    const adminUsers = await User.find({
        role: 'admin',
        deleted: null,
        status: { $ne: 'Deactivated' },
    }, { _id: 1 }).lean();

    await Promise.all(adminUsers.map((adminUser) => {
        const adminTag = `ad-expiry-1day-admin-${ad._id}-${expiryDateKey}`;
        return sendPushNotificationToUser({
            userId: adminUser._id,
            title: 'Ad expiring in 1 day',
            body: `${adTitle} will expire on ${formatDateTimeForNotification(endDate)}.`,
            url: getFrontEndUrl('/admin/ads'),
            tag: adminTag,
            category: AD_EXPIRY_REMINDER_CATEGORY,
            dedupeByCategoryTag: true,
        });
    }));
}

async function runAdExpiryReminderScan() {
    if (isAdExpiryReminderScanRunning) {
        return;
    }

    isAdExpiryReminderScanRunning = true;

    try {
        const now = new Date();
        const ads = await Advertisement.find({
            deletedAt: null,
            workflowStatus: { $in: ['approved', 'paused'] },
            reviewedAt: { $ne: null },
        }).select('title billingPlan reviewedAt businessUserId').lean();

        for (const ad of ads) {
            const endDate = getAdEndDate(ad);
            if (!endDate) {
                continue;
            }

            const remainingMs = endDate.getTime() - now.getTime();
            if (remainingMs <= 0 || remainingMs > 24 * 60 * 60 * 1000) {
                continue;
            }

            try {
                await notifyAdExpiringInOneDay({ ad, endDate });
            } catch (error) {
                console.error(`[AdExpiryReminder] Failed to notify ad ${ad._id}: ${error.message}`);
            }
        }
    } catch (error) {
        console.error(`[AdExpiryReminder] Scan failed: ${error.message}`);
    } finally {
        isAdExpiryReminderScanRunning = false;
    }
}

function startAdExpiryReminderJob() {
    if (adExpiryReminderIntervalHandle) {
        return;
    }

    const configuredInterval = Number.parseInt(process.env.AD_EXPIRY_REMINDER_INTERVAL_MS || '', 10);
    const intervalMs = Number.isFinite(configuredInterval) && configuredInterval >= 5 * 60 * 1000
        ? configuredInterval
        : DEFAULT_EXPIRY_REMINDER_INTERVAL_MS;

    void runAdExpiryReminderScan();

    adExpiryReminderIntervalHandle = setInterval(() => {
        void runAdExpiryReminderScan();
    }, intervalMs);

    console.log(`[AdExpiryReminder] Started. Interval: ${intervalMs} ms.`);
}

async function resolvePaymentIntentForRefund(ad, stripe) {
    if (ad.stripeLastPaymentIntentId) {
        return ad.stripeLastPaymentIntentId;
    }

    if (!ad.stripeSubscriptionId) {
        return null;
    }

    const subscription = await stripe.subscriptions.retrieve(ad.stripeSubscriptionId, {
        expand: ['latest_invoice.payment_intent'],
    });

    return subscription?.latest_invoice?.payment_intent?.id || null;
}

const listAllAdsHandlerJSON = async (req, res) => {
    try {
        const ads = await Advertisement.find({ deletedAt: null })
            .populate('businessUserId', 'name email role')
            .sort({ createdAt: -1 });

        return res.status(200).json({ items: ads.map((ad) => sanitizeAdminAd(ad, req)) });
    } catch (error) {
        return res.status(500).json({ message: error.message });
    }
};

const approveAdHandlerJSON = async (req, res) => {
    try {
        const { id } = req.params;
        if (!mongoose.Types.ObjectId.isValid(id)) {
            return res.status(400).json({ errors: ['Invalid ad id.'] });
        }

        const ad = await Advertisement.findOne({ _id: id, deletedAt: null }).populate('businessUserId', 'name email role');
        if (!ad) {
            return res.status(404).json({ errors: ['Ad not found.'] });
        }

        if (ad.paymentStatus !== 'paid') {
            return res.status(400).json({ errors: ['Ad must be paid before approval.'] });
        }

        ad.workflowStatus = 'approved';
        ad.isActive = true;
        ad.rejectionReason = null;
        ad.reviewedBy = req.user._id;
        ad.reviewedAt = new Date();
        ad.updatedBy = req.user._id;
        await ad.save();

        try {
            await notifyBusinessUserOnAdModeration({
                ad,
                status: 'approved',
            });
        } catch (notificationError) {
            console.error(`[AdModerationPush] approve notification failed for ad ${ad._id}: ${notificationError.message}`);
        }

        return res.status(200).json({
            message: 'Ad approved successfully.',
            ad: sanitizeAdminAd(ad, req),
        });
    } catch (error) {
        return res.status(500).json({ message: error.message });
    }
};

const rejectAdHandlerJSON = async (req, res) => {
    try {
        const { id } = req.params;
        if (!mongoose.Types.ObjectId.isValid(id)) {
            return res.status(400).json({ errors: ['Invalid ad id.'] });
        }

        const reason = String(req.body?.reason || '').trim();
        const issueRefund = req.body?.issueRefund !== false;

        if (!reason) {
            return res.status(400).json({ errors: ['Rejection reason is required.'] });
        }

        const ad = await Advertisement.findOne({ _id: id, deletedAt: null }).populate('businessUserId', 'name email role');
        if (!ad) {
            return res.status(404).json({ errors: ['Ad not found.'] });
        }

        const refundResult = await processAdRefund({ ad, issueRefund });

        ad.workflowStatus = 'rejected';
        ad.isActive = false;
        ad.rejectionReason = reason;
        ad.reviewedBy = req.user._id;
        ad.reviewedAt = new Date();
        ad.updatedBy = req.user._id;
        await ad.save();

        try {
            await notifyBusinessUserOnAdModeration({
                ad,
                status: 'rejected',
                reason,
            });
        } catch (notificationError) {
            console.error(`[AdModerationPush] reject notification failed for ad ${ad._id}: ${notificationError.message}`);
        }

        return res.status(200).json({
            message: 'Ad rejected successfully.',
            ad: sanitizeAdminAd(ad, req),
            refund: refundResult,
        });
    } catch (error) {
        return res.status(500).json({ message: error.message });
    }
};

const cancelAdHandlerJSON = async (req, res) => {
    try {
        const { id } = req.params;
        if (!mongoose.Types.ObjectId.isValid(id)) {
            return res.status(400).json({ errors: ['Invalid ad id.'] });
        }

        const reason = String(req.body?.reason || '').trim();
        const issueRefund = req.body?.issueRefund !== false;

        if (!reason) {
            return res.status(400).json({ errors: ['Cancellation reason is required.'] });
        }

        const ad = await Advertisement.findOne({ _id: id, deletedAt: null }).populate('businessUserId', 'name email role');
        if (!ad) {
            return res.status(404).json({ errors: ['Ad not found.'] });
        }

        if (!['approved', 'paused'].includes(ad.workflowStatus)) {
            return res.status(400).json({ errors: ['Only approved or paused ads can be canceled.'] });
        }

        const refundResult = await processAdRefund({ ad, issueRefund });

        ad.workflowStatus = 'canceled';
        ad.isActive = false;
        ad.rejectionReason = reason;
        ad.reviewedBy = req.user._id;
        ad.reviewedAt = new Date();
        ad.updatedBy = req.user._id;
        await ad.save();

        try {
            await notifyBusinessUserOnAdModeration({
                ad,
                status: 'canceled',
                reason,
            });
        } catch (notificationError) {
            console.error(`[AdModerationPush] cancel notification failed for ad ${ad._id}: ${notificationError.message}`);
        }

        return res.status(200).json({
            message: 'Ad canceled successfully.',
            ad: sanitizeAdminAd(ad, req),
            refund: refundResult,
        });
    } catch (error) {
        return res.status(500).json({ message: error.message });
    }
};

const updateAdStatusHandlerJSON = async (req, res) => {
    try {
        const { id } = req.params;
        if (!mongoose.Types.ObjectId.isValid(id)) {
            return res.status(400).json({ errors: ['Invalid ad id.'] });
        }

        const targetStatus = String(req.body?.status || '').trim().toLowerCase();
        if (!['approved', 'paused'].includes(targetStatus)) {
            return res.status(400).json({ errors: ['Status must be one of: approved, paused.'] });
        }

        const ad = await Advertisement.findOne({ _id: id, deletedAt: null }).populate('businessUserId', 'name email role');
        if (!ad) {
            return res.status(404).json({ errors: ['Ad not found.'] });
        }

        if (targetStatus === 'approved') {
            if (ad.paymentStatus !== 'paid') {
                return res.status(400).json({ errors: ['Only paid ads can be set to approved.'] });
            }

            ad.workflowStatus = 'approved';
            ad.isActive = true;
            ad.rejectionReason = null;
        }

        if (targetStatus === 'paused') {
            if (ad.workflowStatus !== 'approved' && ad.workflowStatus !== 'paused') {
                return res.status(400).json({ errors: ['Only approved ads can be paused.'] });
            }

            ad.workflowStatus = 'paused';
            ad.isActive = false;
        }

        ad.reviewedBy = req.user._id;
        ad.reviewedAt = new Date();
        ad.updatedBy = req.user._id;
        await ad.save();

        if (targetStatus === 'approved') {
            try {
                await notifyBusinessUserOnAdModeration({
                    ad,
                    status: 'approved',
                });
            } catch (notificationError) {
                console.error(`[AdModerationPush] status update notification failed for ad ${ad._id}: ${notificationError.message}`);
            }
        }

        return res.status(200).json({
            message: `Ad status updated to ${targetStatus}.`,
            ad: sanitizeAdminAd(ad, req),
        });
    } catch (error) {
        return res.status(500).json({ message: error.message });
    }
};

module.exports = {
    listAllAdsHandlerJSON,
    updateAdStatusHandlerJSON,
    approveAdHandlerJSON,
    rejectAdHandlerJSON,
    cancelAdHandlerJSON,
    startAdExpiryReminderJob,
};