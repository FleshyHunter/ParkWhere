const PushSubscription = require('../models/pushSubscription.models');
const NotificationHistory = require('../models/notificationHistory.models');
const { webpush } = require('../config/webPush');

const MAX_TEST_PUSH_DELAY_SECONDS = 120;
const DEFAULT_HISTORY_LIMIT = 10;
const MAX_HISTORY_LIMIT = 50;

const TEST_NOTIFICATION_PAYLOAD = {
    title: 'ParkWhere notifications',
    body: 'Remote push notifications are configured for this browser.',
    tag: 'parkwhere-notification-test',
};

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

function parsePositiveInt(value, fallback) {
    const parsedValue = Number.parseInt(value, 10);
    return Number.isFinite(parsedValue) && parsedValue > 0 ? parsedValue : fallback;
}

function clampHistoryLimit(value) {
    return Math.min(parsePositiveInt(value, DEFAULT_HISTORY_LIMIT), MAX_HISTORY_LIMIT);
}

function buildTestNotificationPayload() {
    return {
        ...TEST_NOTIFICATION_PAYLOAD,
        url: process.env.FRONT_END_URL || '/',
        icon: '/favicon.ico',
        badge: '/favicon.ico',
    };
}

async function createNotificationHistoryEntry({ userId, subscription, status, sentAt = null, errorMessage = null }) {
    const payload = buildTestNotificationPayload();

    return NotificationHistory.create({
        userId,
        channel: 'web-push',
        category: 'test',
        status,
        title: payload.title,
        body: payload.body,
        tag: payload.tag,
        url: payload.url,
        endpoint: subscription?.endpoint || null,
        sentAt,
        errorMessage,
    });
}

async function updateNotificationHistoryEntry(entry, { status, sentAt = null, errorMessage = null }) {
    if (!entry) {
        return null;
    }

    entry.status = status;
    entry.sentAt = sentAt;
    entry.errorMessage = errorMessage;
    await entry.save();
    return entry;
}

function serializeNotificationHistory(entry) {
    return {
        id: entry._id,
        channel: entry.channel,
        category: entry.category,
        status: entry.status,
        title: entry.title,
        body: entry.body,
        tag: entry.tag,
        url: entry.url,
        endpoint: entry.endpoint,
        sentAt: entry.sentAt,
        readAt: entry.readAt,
        isRead: Boolean(entry.readAt),
        errorMessage: entry.errorMessage,
        createdAt: entry.createdAt,
        updatedAt: entry.updatedAt,
    };
}

async function deliverTestPushNotification(subscription) {
    const payload = JSON.stringify(buildTestNotificationPayload());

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
                const historyEntry = await createNotificationHistoryEntry({
                    userId: req.user._id,
                    subscription,
                    status: 'scheduled',
                });

                setTimeout(() => {
                    deliverTestPushNotification(subscription)
                        .then(() => updateNotificationHistoryEntry(historyEntry, {
                            status: 'sent',
                            sentAt: new Date(),
                            errorMessage: null,
                        }))
                        .catch((error) => {
                            updateNotificationHistoryEntry(historyEntry, {
                                status: 'failed',
                                errorMessage: error.message,
                            }).catch((historyError) => {
                                console.error(`[PushTest] delayed history update failed for ${subscription.endpoint}: ${historyError.message}`);
                            });
                            console.error(`[PushTest] delayed test push failed for ${subscription.endpoint}: ${error.message}`);
                        });
                }, delaySeconds * 1000);

                return res.status(202).json({
                    message: `Test push notification scheduled in ${delaySeconds} seconds.`,
                    delaySeconds,
                });
            }

            await deliverTestPushNotification(subscription);
            await createNotificationHistoryEntry({
                userId: req.user._id,
                subscription,
                status: 'sent',
                sentAt: new Date(),
            });
        } catch (error) {
            await createNotificationHistoryEntry({
                userId: req.user._id,
                subscription,
                status: 'failed',
                errorMessage: error.message,
            });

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

const getNotificationHistoryHandlerJSON = async (req, res) => {
    try {
        if (!req.user?._id) {
            return res.status(401).json({ message: 'Unauthorized' });
        }

        const historyFilter = { userId: req.user._id, status: 'sent' };
        const page = parsePositiveInt(req.query?.page, 1);
        const limit = clampHistoryLimit(req.query?.limit);
        const totalRecords = await NotificationHistory.countDocuments(historyFilter);
        const totalPages = Math.max(1, Math.ceil(totalRecords / limit));
        const safePage = Math.min(page, totalPages);
        const skip = (safePage - 1) * limit;

        const [records, statsRows] = await Promise.all([
            NotificationHistory.find(historyFilter)
                .sort({ createdAt: -1 })
                .skip(skip)
                .limit(limit)
                .lean(),
            NotificationHistory.aggregate([
                { $match: historyFilter },
                { $group: { _id: '$status', count: { $sum: 1 } } },
            ]),
        ]);

        const stats = statsRows.reduce((accumulator, row) => {
            accumulator[row._id] = row.count;
            return accumulator;
        }, { total: totalRecords, sent: 0 });

        return res.status(200).json({
            notifications: records.map(serializeNotificationHistory),
            stats,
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

const setNotificationHistoryReadStateHandlerJSON = async (req, res) => {
    try {
        if (!req.user?._id) {
            return res.status(401).json({ message: 'Unauthorized' });
        }

        const notificationId = typeof req.params?.notificationId === 'string' ? req.params.notificationId.trim() : '';
        if (!notificationId) {
            return res.status(400).json({ errors: ['Notification id is required.'] });
        }

        const notification = await NotificationHistory.findOne({
            _id: notificationId,
            userId: req.user._id,
            status: 'sent',
        });

        if (!notification) {
            return res.status(404).json({ message: 'Notification not found.' });
        }

        const nextReadState = typeof req.body?.isRead === 'boolean' ? req.body.isRead : true;
        notification.readAt = nextReadState ? new Date() : null;
        await notification.save();

        return res.status(200).json({
            message: nextReadState ? 'Notification marked as read.' : 'Notification marked as unread.',
            notification: serializeNotificationHistory(notification),
        });
    } catch (error) {
        if (error?.name === 'CastError') {
            return res.status(404).json({ message: 'Notification not found.' });
        }

        return res.status(500).json({ message: error.message });
    }
};

module.exports = {
    getNotificationHistoryHandlerJSON,
    setNotificationHistoryReadStateHandlerJSON,
    savePushSubscriptionHandlerJSON,
    deletePushSubscriptionHandlerJSON,
    sendPushSubscriptionTestHandlerJSON,
};