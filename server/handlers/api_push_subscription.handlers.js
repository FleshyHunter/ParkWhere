const PushSubscription = require('../models/pushSubscription.models');
const { webpush } = require('../config/webPush');

const MAX_TEST_PUSH_DELAY_SECONDS = 120;

function normalizeSubscriptionPayload(subscription = {}, userAgent = '') {
    return {
        endpoint: typeof subscription.endpoint === 'string' ? subscription.endpoint.trim() : '',
        expirationTime: subscription.expirationTime ? new Date(subscription.expirationTime) : null,
        keys: {
            p256dh: typeof subscription?.keys?.p256dh === 'string' ? subscription.keys.p256dh.trim() : '',
            auth: typeof subscription?.keys?.auth === 'string' ? subscription.keys.auth.trim() : '',
        },
        userAgent: typeof userAgent === 'string' && userAgent.trim() ? userAgent.trim() : null,
    };
}

function validateSubscriptionPayload(normalizedSubscription) {
    const errors = [];

    if (!normalizedSubscription.endpoint) {
        errors.push('Push subscription endpoint is required.');
    }

    if (!normalizedSubscription.keys.p256dh) {
        errors.push('Push subscription key p256dh is required.');
    }

    if (!normalizedSubscription.keys.auth) {
        errors.push('Push subscription key auth is required.');
    }

    return errors;
}

async function removeSubscriptionByEndpoint(endpoint) {
    if (!endpoint) {
        return;
    }

    await PushSubscription.deleteOne({ endpoint });
}

async function findSubscriptionForUser(userId, endpoint) {
    if (!userId) {
        return null;
    }

    if (endpoint) {
        return PushSubscription.findOne({ userId, endpoint });
    }

    return PushSubscription.findOne({ userId }).sort({ lastUsedAt: -1, updatedAt: -1, createdAt: -1 });
}

function parseDelaySeconds(value) {
    const parsedValue = Number.parseInt(value, 10);
    if (!Number.isFinite(parsedValue) || parsedValue <= 0) {
        return 0;
    }

    return Math.min(parsedValue, MAX_TEST_PUSH_DELAY_SECONDS);
}

async function deliverTestPushNotification(subscription) {
    const payload = JSON.stringify({
        title: 'ParkWhere notifications',
        body: 'Remote push notifications are configured for this browser.',
        tag: 'parkwhere-notification-test',
        url: process.env.FRONT_END_URL || '/',
        icon: '/favicon.ico',
        badge: '/favicon.ico',
    });

    try {
        await webpush.sendNotification({
            endpoint: subscription.endpoint,
            expirationTime: subscription.expirationTime,
            keys: subscription.keys,
        }, payload);
    } catch (error) {
        if (error?.statusCode === 404 || error?.statusCode === 410) {
            await removeSubscriptionByEndpoint(subscription.endpoint);
            const expiredError = new Error('Push subscription expired and was removed. Please enable notifications again.');
            expiredError.statusCode = 410;
            throw expiredError;
        }

        throw error;
    }

    subscription.lastUsedAt = new Date();
    await subscription.save();
}

const savePushSubscriptionHandlerJSON = async (req, res) => {
    try {
        if (!req.user?._id) {
            return res.status(401).json({ message: 'Unauthorized' });
        }

        const normalizedSubscription = normalizeSubscriptionPayload(req.body?.subscription, req.get('user-agent'));
        const errors = validateSubscriptionPayload(normalizedSubscription);

        if (errors.length > 0) {
            return res.status(400).json({ errors });
        }

        const subscription = await PushSubscription.findOneAndUpdate(
            { endpoint: normalizedSubscription.endpoint },
            {
                userId: req.user._id,
                endpoint: normalizedSubscription.endpoint,
                expirationTime: Number.isNaN(normalizedSubscription.expirationTime?.getTime()) ? null : normalizedSubscription.expirationTime,
                keys: normalizedSubscription.keys,
                userAgent: normalizedSubscription.userAgent,
                lastUsedAt: new Date(),
            },
            { new: true, upsert: true, setDefaultsOnInsert: true },
        );

        return res.status(200).json({
            message: 'Push subscription saved successfully.',
            subscription: {
                endpoint: subscription.endpoint,
                expirationTime: subscription.expirationTime,
                lastUsedAt: subscription.lastUsedAt,
            },
        });
    } catch (error) {
        return res.status(500).json({ message: error.message });
    }
};

const deletePushSubscriptionHandlerJSON = async (req, res) => {
    try {
        if (!req.user?._id) {
            return res.status(401).json({ message: 'Unauthorized' });
        }

        const endpoint = typeof req.body?.endpoint === 'string' ? req.body.endpoint.trim() : '';
        if (!endpoint) {
            return res.status(400).json({ errors: ['Push subscription endpoint is required.'] });
        }

        await PushSubscription.deleteOne({ userId: req.user._id, endpoint });
        return res.status(200).json({ message: 'Push subscription removed successfully.' });
    } catch (error) {
        return res.status(500).json({ message: error.message });
    }
};

const sendPushSubscriptionTestHandlerJSON = async (req, res) => {
    try {
        if (!req.user?._id) {
            return res.status(401).json({ message: 'Unauthorized' });
        }

        const endpoint = typeof req.body?.endpoint === 'string' ? req.body.endpoint.trim() : '';
        const subscription = await findSubscriptionForUser(req.user._id, endpoint);
        if (!subscription) {
            return res.status(404).json({ errors: ['No saved push subscription was found for this user. Enable notifications on this device first.'] });
        }

        const delaySeconds = parseDelaySeconds(req.body?.delaySeconds);

        try {
            if (delaySeconds > 0) {
                setTimeout(() => {
                    deliverTestPushNotification(subscription).catch((error) => {
                        console.error(`[PushTest] delayed test push failed for ${subscription.endpoint}: ${error.message}`);
                    });
                }, delaySeconds * 1000);

                return res.status(202).json({
                    message: `Test push notification scheduled in ${delaySeconds} seconds.`,
                    delaySeconds,
                });
            }

            await deliverTestPushNotification(subscription);
        } catch (error) {
            if (error?.statusCode === 410) {
                return res.status(410).json({ errors: ['Push subscription expired and was removed. Please enable notifications again.'] });
            }

            throw error;
        }

        return res.status(200).json({ message: 'Test push notification sent successfully.' });
    } catch (error) {
        return res.status(500).json({ message: error.message });
    }
};

module.exports = {
    savePushSubscriptionHandlerJSON,
    deletePushSubscriptionHandlerJSON,
    sendPushSubscriptionTestHandlerJSON,
};