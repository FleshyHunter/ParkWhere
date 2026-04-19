const mongoose = require('mongoose');
const validator = require('validator');
const Advertisement = require('../models/ad.models');
const { getStripeClient, getMonthlyPriceCents, getMonthlyCurrency } = require('../middleware/stripe');

const LOCATION_TARGET_RADIUS_KM = 3;

const BILLING_PLAN_META = {
    monthly: {
        label: 'Monthly',
        multiplier: 1,
        discount: 0,
        durationLabel: '1 month',
    },
    six_month: {
        label: '6-Month',
        multiplier: 6,
        discount: 0.1,
        durationLabel: '6 months',
    },
    yearly: {
        label: '1-Year',
        multiplier: 12,
        discount: 0.2,
        durationLabel: '1 year',
    },
};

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

function sanitizeAd(adDoc, req) {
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
        stripeCheckoutSessionId: ad.stripeCheckoutSessionId,
        stripeSubscriptionId: ad.stripeSubscriptionId,
        createdAt: ad.createdAt,
        updatedAt: ad.updatedAt,
        reviewedAt: ad.reviewedAt,
    };
}

function normalizeAdPayload(payload) {
    return {
        title: String(payload?.title || '').trim(),
        description: String(payload?.description || '').trim(),
        imageUrl: String(payload?.imageUrl || '').trim(),
        targetUrl: String(payload?.targetUrl || '').trim(),
        ctaLabel: String(payload?.ctaLabel || 'Learn More').trim() || 'Learn More',
        targetLocationName: String(payload?.targetLocationName || '').trim(),
        billingPlan: String(payload?.billingPlan || 'monthly').trim().toLowerCase(),
    };
}

function validateAdPayload(adData) {
    const errors = [];

    if (!adData.title) {
        errors.push('Ad title is required.');
    }

    if (!adData.imageUrl) {
        errors.push('Ad image URL is required.');
    } else if (!isStoredAdImagePath(adData.imageUrl) && !validator.isURL(adData.imageUrl, { require_protocol: true })) {
        errors.push('Ad image URL must be a valid absolute URL (including protocol).');
    }

    if (!adData.targetUrl) {
        errors.push('Ad target URL is required.');
    } else if (!validator.isURL(adData.targetUrl, { require_protocol: true })) {
        errors.push('Ad target URL must be a valid absolute URL (including protocol).');
    }

    if (adData.targetLocationName.length > 160) {
        errors.push('Location name must be 160 characters or fewer.');
    }

    if (!Object.prototype.hasOwnProperty.call(BILLING_PLAN_META, adData.billingPlan)) {
        errors.push('Billing plan must be one of: monthly, six_month, yearly.');
    }

    return errors;
}

function getBillingPlanConfig(billingPlan, monthlyPriceCents, monthlyCurrency) {
    const planKey = Object.prototype.hasOwnProperty.call(BILLING_PLAN_META, billingPlan)
        ? billingPlan
        : 'monthly';
    const meta = BILLING_PLAN_META[planKey];
    const planAmount = Math.max(1, Math.round(monthlyPriceCents * meta.multiplier * (1 - meta.discount)));
    const savePercent = Math.round(meta.discount * 100);

    return {
        key: planKey,
        unitAmount: planAmount,
        currency: monthlyCurrency,
        productName: `ParkWhere Business Ad Plan (${meta.label})`,
        productDescription: savePercent > 0
            ? `One-time payment for ${meta.durationLabel} of location-targeted ad placement. Save ${savePercent}% vs monthly.`
            : `One-time payment for ${meta.durationLabel} of location-targeted ad placement.`,
    };
}

async function createStripeCheckoutSession({ ad, businessUser }) {
    const stripe = getStripeClient();
    const monthlyPriceCents = getMonthlyPriceCents();
    const monthlyCurrency = getMonthlyCurrency();
    const billingPlanConfig = getBillingPlanConfig(ad.billingPlan, monthlyPriceCents, monthlyCurrency);

    const session = await stripe.checkout.sessions.create({
        mode: 'payment',
        payment_method_types: ['card'],
        line_items: [
            {
                price_data: {
                    currency: billingPlanConfig.currency,
                    unit_amount: billingPlanConfig.unitAmount,
                    product_data: {
                        name: billingPlanConfig.productName,
                        description: billingPlanConfig.productDescription,
                    },
                },
                quantity: 1,
            },
        ],
        customer_email: businessUser.email,
        success_url: `${process.env.FRONT_END_URL}/business/dashboard?checkout=success&session_id={CHECKOUT_SESSION_ID}`,
        cancel_url: `${process.env.FRONT_END_URL}/business/dashboard?checkout=cancelled&ad_id=${ad._id}`,
        metadata: {
            adId: String(ad._id),
            businessUserId: String(businessUser._id),
            billingPlan: billingPlanConfig.key,
        },
    });

    return { session, billingPlanConfig };
}

const uploadAdImageHandlerJSON = async (req, res) => {
    try {
        if (!req.file) {
            return res.status(400).json({ errors: ['Image file is required.'] });
        }

        const filePath = `/uploads/ad-images/${req.file.filename}`;
        const imageUrl = resolveAdImageUrl(filePath, req);

        return res.status(200).json({
            message: 'Image uploaded successfully.',
            imagePath: filePath,
            imageUrl,
        });
    } catch (error) {
        return res.status(500).json({ message: error.message });
    }
};

const listMyAdsHandlerJSON = async (req, res) => {
    try {
        const ads = await Advertisement.find({
            businessUserId: req.user._id,
            deletedAt: null,
        }).sort({ createdAt: -1 });

        return res.status(200).json({ items: ads.map((ad) => sanitizeAd(ad, req)) });
    } catch (error) {
        return res.status(500).json({ message: error.message });
    }
};

const createAdAndCheckoutHandlerJSON = async (req, res) => {
    try {
        const adData = normalizeAdPayload(req.body);
        const errors = validateAdPayload(adData);
        if (errors.length > 0) {
            return res.status(400).json({ errors });
        }

        let ad = await Advertisement.create({
            ...adData,
            targetRadiusKm: adData.targetLocationName ? LOCATION_TARGET_RADIUS_KM : null,
            billingPlan: adData.billingPlan,
            businessUserId: req.user._id,
            workflowStatus: 'pending_payment',
            paymentStatus: 'unpaid',
            isActive: false,
            createdBy: req.user._id,
            updatedBy: req.user._id,
        });

        try {
            const { session, billingPlanConfig } = await createStripeCheckoutSession({ ad, businessUser: req.user });

            ad.stripePriceId = `dynamic-payment-${billingPlanConfig.key}-${billingPlanConfig.currency}-${billingPlanConfig.unitAmount}`;
            ad.stripeCheckoutSessionId = session.id;
            ad.stripeCustomerId = typeof session.customer === 'string' ? session.customer : null;
            ad.updatedBy = req.user._id;
            await ad.save();

            return res.status(201).json({
                message: 'Ad created. Proceed to checkout to complete one-time payment for your selected plan.',
                ad: sanitizeAd(ad, req),
                checkoutUrl: session.url,
                checkoutSessionId: session.id,
            });
        } catch (checkoutError) {
            ad.workflowStatus = 'draft';
            ad.updatedBy = req.user._id;
            await ad.save();

            return res.status(500).json({
                message: checkoutError.message,
                ad: sanitizeAd(ad, req),
            });
        }
    } catch (error) {
        return res.status(500).json({ message: error.message });
    }
};

const createCheckoutSessionForAdHandlerJSON = async (req, res) => {
    try {
        const { id } = req.params;
        if (!mongoose.Types.ObjectId.isValid(id)) {
            return res.status(400).json({ errors: ['Invalid ad id.'] });
        }

        const ad = await Advertisement.findOne({
            _id: id,
            businessUserId: req.user._id,
            deletedAt: null,
        });

        if (!ad) {
            return res.status(404).json({ errors: ['Ad not found.'] });
        }

        if (['rejected', 'canceled'].includes(ad.workflowStatus)) {
            return res.status(400).json({ errors: ['This ad cannot retry payment after admin moderation. Please create a new ad.'] });
        }

        if (['refunded', 'canceled'].includes(ad.paymentStatus)) {
            return res.status(400).json({ errors: ['This ad payment cannot be retried. Please create a new ad.'] });
        }

        if (ad.workflowStatus === 'approved' && ad.isActive) {
            return res.status(400).json({ errors: ['This ad is already active.'] });
        }

        const requestedBillingPlan = String(req.body?.billingPlan || '').trim().toLowerCase();
        if (requestedBillingPlan) {
            if (!Object.prototype.hasOwnProperty.call(BILLING_PLAN_META, requestedBillingPlan)) {
                return res.status(400).json({ errors: ['Billing plan must be one of: monthly, six_month, yearly.'] });
            }

            ad.billingPlan = requestedBillingPlan;
        }

        if (!Object.prototype.hasOwnProperty.call(BILLING_PLAN_META, ad.billingPlan)) {
            ad.billingPlan = 'monthly';
        }

        const { session, billingPlanConfig } = await createStripeCheckoutSession({ ad, businessUser: req.user });
        ad.workflowStatus = 'pending_payment';
        ad.paymentStatus = 'unpaid';
        ad.stripeCheckoutSessionId = session.id;
        ad.stripePriceId = `dynamic-payment-${billingPlanConfig.key}-${billingPlanConfig.currency}-${billingPlanConfig.unitAmount}`;
        ad.updatedBy = req.user._id;
        await ad.save();

        return res.status(200).json({
            message: 'Checkout session created.',
            ad: sanitizeAd(ad, req),
            checkoutUrl: session.url,
            checkoutSessionId: session.id,
        });
    } catch (error) {
        return res.status(500).json({ message: error.message });
    }
};

const verifyCheckoutHandlerJSON = async (req, res) => {
    try {
        const { sessionId } = req.body;
        if (!sessionId || typeof sessionId !== 'string') {
            return res.status(400).json({ errors: ['sessionId is required.'] });
        }

        const stripe = getStripeClient();
        const session = await stripe.checkout.sessions.retrieve(sessionId, { expand: ['payment_intent'] });

        if (!session) {
            return res.status(404).json({ errors: ['Checkout session not found.'] });
        }

        const metadataAdId = session.metadata?.adId;
        const adId = metadataAdId || null;
        if (!adId || !mongoose.Types.ObjectId.isValid(adId)) {
            return res.status(400).json({ errors: ['Invalid checkout metadata. Unable to map ad record.'] });
        }

        const ad = await Advertisement.findOne({
            _id: adId,
            businessUserId: req.user._id,
            deletedAt: null,
        });

        if (!ad) {
            return res.status(404).json({ errors: ['Ad not found for this checkout session.'] });
        }

        if (['rejected', 'canceled'].includes(ad.workflowStatus)) {
            return res.status(400).json({ errors: ['This ad cannot proceed with payment after admin moderation. Please create a new ad.'] });
        }

        if (session.payment_status !== 'paid' && session.status !== 'complete') {
            return res.status(400).json({ errors: ['Checkout is not completed and paid yet.'] });
        }

        const subscription = session.subscription;
        const subscriptionId = typeof subscription === 'string' ? subscription : subscription?.id || null;
        const customerId = typeof session.customer === 'string' ? session.customer : session.customer?.id || null;

        let paymentIntent = typeof session.payment_intent === 'string'
            ? session.payment_intent
            : session.payment_intent?.id
                || null;

        if (!paymentIntent && subscriptionId) {
            try {
                const subscriptionDetails = await stripe.subscriptions.retrieve(subscriptionId, {
                    expand: ['latest_invoice.payment_intent'],
                });

                paymentIntent = subscriptionDetails?.latest_invoice?.payment_intent?.id || null;
            } catch {
                // Ignore subscription lookup failures and continue with available payment metadata.
            }
        }

        ad.workflowStatus = 'pending_approval';
        ad.paymentStatus = 'paid';
        ad.isActive = false;
        ad.stripeCheckoutSessionId = session.id;
        ad.stripeSubscriptionId = subscriptionId;
        ad.stripeCustomerId = customerId;
        ad.stripeLastPaymentIntentId = paymentIntent;
        ad.updatedBy = req.user._id;
        await ad.save();

        return res.status(200).json({
            message: 'Payment received. Your ad is now pending admin approval.',
            ad: sanitizeAd(ad, req),
        });
    } catch (error) {
        return res.status(500).json({ message: error.message });
    }
};

module.exports = {
    uploadAdImageHandlerJSON,
    listMyAdsHandlerJSON,
    createAdAndCheckoutHandlerJSON,
    createCheckoutSessionForAdHandlerJSON,
    verifyCheckoutHandlerJSON,
};