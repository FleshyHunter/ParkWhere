const mongoose = require('mongoose');
const Advertisement = require('../models/ad.models');
const { getStripeClient } = require('../middleware/stripe');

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
        targetLatitude: ad.targetLatitude,
        targetLongitude: ad.targetLongitude,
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

        ad.workflowStatus = 'rejected';
        ad.isActive = false;
        ad.rejectionReason = reason;
        ad.reviewedBy = req.user._id;
        ad.reviewedAt = new Date();
        ad.updatedBy = req.user._id;
        await ad.save();

        return res.status(200).json({
            message: 'Ad rejected successfully.',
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
};