const PushSubscription = require('../models/pushSubscription.models');
const NotificationHistory = require('../models/notificationHistory.models');
const {
    DEFAULT_NOTIFICATION_URL,
    buildWebPushPayload,
    createNotificationHistoryEntry,
    updateNotificationHistoryEntry,
    deliverNotificationToSubscription,
} = require('./notificationDelivery.helpers');

const MAX_TEST_PUSH_DELAY_SECONDS = 120;
const DEFAULT_HISTORY_LIMIT = 10;
const MAX_HISTORY_LIMIT = 50;

const TEST_NOTIFICATION_PAYLOAD = {
    title: 'ParkWhere notifications',
    body: 'Remote push notifications are configured for this browser.',
    tag: 'parkwhere-notification-test',
};
const ARRIVAL_REVIEW_CATEGORY = 'carpark-review-arrival';
const EV_ARRIVAL_CATEGORY = 'ev-charger-arrival';

const VALID_CARPARK_SOURCES = new Set(['HDB', 'URA', 'LTA', 'CUSTOM']);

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

function normalizeDeviceId(value) {
    if (typeof value !== 'string') {
        return '';
    }

    const trimmedValue = value.trim();
    if (!trimmedValue || trimmedValue === 'undefined' || trimmedValue === 'null') {
        return '';
    }

    return trimmedValue;
}

function readDeviceId(req) {
    const headerDeviceId = normalizeDeviceId(req.get('x-device-id'));
    if (headerDeviceId) {
        return headerDeviceId;
    }

    return normalizeDeviceId(req.body?.deviceId);
}

function resolveMappedUserId(req, subscription = null) {
    return req.user?._id || subscription?.userId || null;
}

function buildTestNotificationPayload({ notificationId = null, url = null } = {}) {
    return buildWebPushPayload({
        ...TEST_NOTIFICATION_PAYLOAD,
        notificationId,
        url: url || DEFAULT_NOTIFICATION_URL,
    });
}

async function backfillNotificationHistoryForSubscription(subscription) {
    if (!subscription?.endpoint || !subscription?.deviceId) {
        return;
    }

    const filter = {
        endpoint: subscription.endpoint,
        $or: [
            { deviceId: { $exists: false } },
            { deviceId: null },
            { deviceId: '' },
        ],
    };

    const update = {
        $set: {
            deviceId: subscription.deviceId,
        },
    };

    if (subscription.userId) {
        update.$set.userId = subscription.userId;
    }

    await NotificationHistory.updateMany(filter, update);
}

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

async function findSubscriptionForDevice(deviceId, endpoint) {
    if (!deviceId) {
        return null;
    }

    if (endpoint) {
        return PushSubscription.findOne({ deviceId, endpoint });
    }

    return PushSubscription.findOne({ deviceId }).sort({ lastUsedAt: -1, updatedAt: -1, createdAt: -1 });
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

function normalizeEVArrivalPayload(payload = {}) {
    const locationId = typeof payload.locationId === 'string' ? payload.locationId.trim() : '';
    const name = typeof payload.name === 'string' ? payload.name.trim() : '';

    return { locationId, name };
}

function validateEVArrivalPayload(payload = {}) {
    const errors = [];

    if (!payload.locationId) {
        errors.push('EV charging point location ID is required.');
    }

    return errors;
}

function normalizeArrivalReviewPayload(payload = {}) {
    const source = typeof payload.source === 'string' ? payload.source.trim().toUpperCase() : '';
    const code = typeof payload.code === 'string' ? payload.code.trim().toUpperCase() : '';
    const title = typeof payload.title === 'string' ? payload.title.trim() : '';

    return {
        source,
        code,
        title,
    };
}

function validateArrivalReviewPayload(payload = {}) {
    const errors = [];

    if (!payload.source || !VALID_CARPARK_SOURCES.has(payload.source)) {
        errors.push('Carpark source must be one of: HDB, URA, LTA, CUSTOM.');
    }

    if (!payload.code) {
        errors.push('Carpark code is required.');
    }

    return errors;
}

async function sendPushNotificationToSubscription({ subscription, userId, payload, category }) {
    const historyEntry = await createNotificationHistoryEntry({
        userId,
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
            removeSubscriptionByEndpoint,
            expiredMessage: 'Push subscription expired and was removed.',
        });

        await updateNotificationHistoryEntry(historyEntry, {
            status: 'sent',
            sentAt: new Date(),
            errorMessage: null,
        });

        return {
            delivered: true,
            notificationId: String(historyEntry._id),
            deviceId: subscription.deviceId,
        };
    } catch (error) {
        await updateNotificationHistoryEntry(historyEntry, {
            status: 'failed',
            errorMessage: error.message,
        });

        return {
            delivered: false,
            notificationId: String(historyEntry._id),
            deviceId: subscription.deviceId,
            errorMessage: error.message,
        };
    }
}

function serializeNotificationHistory(entry) {
    return {
        id: entry._id,
        channel: entry.channel,
        category: entry.category,
        status: entry.status,
        deviceId: entry.deviceId,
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

function serializeMappedDevice(subscription) {
    return {
        id: String(subscription._id),
        deviceId: subscription.deviceId,
        endpoint: subscription.endpoint,
        userAgent: subscription.userAgent || null,
        expirationTime: subscription.expirationTime || null,
        lastUsedAt: subscription.lastUsedAt || null,
        createdAt: subscription.createdAt || null,
        updatedAt: subscription.updatedAt || null,
    };
}

async function deliverTestPushNotification(subscription, historyEntry) {
    await deliverNotificationToSubscription({
        subscription,
        historyEntry,
        payload: buildTestNotificationPayload({ url: historyEntry?.url }),
        removeSubscriptionByEndpoint,
        expiredMessage: 'Push subscription expired and was removed. Please enable notifications again.',
    });
}

const savePushSubscriptionHandlerJSON = async (req, res) => {
    try {
        const deviceId = readDeviceId(req);
        if (!deviceId) {
            return res.status(400).json({ errors: ['Device id is required.'] });
        }

        const normalizedSubscription = normalizeSubscriptionPayload(req.body?.subscription, req.get('user-agent'));
        const errors = validateSubscriptionPayload(normalizedSubscription);

        if (errors.length > 0) {
            return res.status(400).json({ errors });
        }

        const mappedUserId = req.user?._id || null;

        // Remove any stale records for this device+user that have a different endpoint,
        // so a user never has more than one mapped device entry per physical device.
        if (mappedUserId) {
            await PushSubscription.deleteMany({
                deviceId,
                userId: mappedUserId,
                endpoint: { $ne: normalizedSubscription.endpoint },
            });
        }

        const subscription = await PushSubscription.findOneAndUpdate(
            { endpoint: normalizedSubscription.endpoint },
            {
                userId: mappedUserId,
                deviceId,
                endpoint: normalizedSubscription.endpoint,
                expirationTime: Number.isNaN(normalizedSubscription.expirationTime?.getTime()) ? null : normalizedSubscription.expirationTime,
                keys: normalizedSubscription.keys,
                userAgent: normalizedSubscription.userAgent,
                lastUsedAt: new Date(),
            },
            { returnDocument: 'after', upsert: true, setDefaultsOnInsert: true },
        );

        await backfillNotificationHistoryForSubscription(subscription);

        return res.status(200).json({
            message: 'Push subscription saved successfully.',
            subscription: {
                deviceId: subscription.deviceId,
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
        const deviceId = readDeviceId(req);
        if (!deviceId) {
            return res.status(400).json({ errors: ['Device id is required.'] });
        }

        const endpoint = typeof req.body?.endpoint === 'string' ? req.body.endpoint.trim() : '';
        if (!endpoint) {
            return res.status(400).json({ errors: ['Push subscription endpoint is required.'] });
        }

        await PushSubscription.deleteOne({ deviceId, endpoint });
        return res.status(200).json({ message: 'Push subscription removed successfully.' });
    } catch (error) {
        return res.status(500).json({ message: error.message });
    }
};

const sendPushSubscriptionTestHandlerJSON = async (req, res) => {
    try {
        const deviceId = readDeviceId(req);
        if (!deviceId) {
            return res.status(400).json({ errors: ['Device id is required.'] });
        }

        const endpoint = typeof req.body?.endpoint === 'string' ? req.body.endpoint.trim() : '';
        const subscription = await findSubscriptionForDevice(deviceId, endpoint);
        if (!subscription) {
            return res.status(404).json({ errors: ['No saved push subscription was found for this device. Enable notifications on this device first.'] });
        }

        const delaySeconds = parseDelaySeconds(req.body?.delaySeconds);
        const historyEntry = await createNotificationHistoryEntry({
            userId: resolveMappedUserId(req, subscription),
            deviceId,
            subscription,
            payload: buildTestNotificationPayload(),
            category: 'test',
            status: 'scheduled',
        });

        try {
            if (delaySeconds > 0) {
                setTimeout(() => {
                    deliverTestPushNotification(subscription, historyEntry)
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

            await deliverTestPushNotification(subscription, historyEntry);
            await updateNotificationHistoryEntry(historyEntry, {
                status: 'sent',
                sentAt: new Date(),
            });
        } catch (error) {
            await updateNotificationHistoryEntry(historyEntry, {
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
        const deviceId = readDeviceId(req);
        if (!deviceId) {
            return res.status(400).json({ errors: ['Device id is required.'] });
        }

        const historyFilter = { deviceId, status: 'sent' };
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

const getMappedDevicesHandlerJSON = async (req, res) => {
    try {
        if (!req.user?._id) {
            return res.status(401).json({ errors: ['Unauthorized'] });
        }

        const devices = await PushSubscription.find({ userId: req.user._id })
            .sort({ lastUsedAt: -1, updatedAt: -1, createdAt: -1 });

        return res.status(200).json({
            devices: devices.map(serializeMappedDevice),
        });
    } catch (error) {
        return res.status(500).json({ message: error.message });
    }
};

const deleteMappedDeviceHandlerJSON = async (req, res) => {
    try {
        if (!req.user?._id) {
            return res.status(401).json({ errors: ['Unauthorized'] });
        }

        const mappedDeviceId = typeof req.params?.mappedDeviceId === 'string' ? req.params.mappedDeviceId.trim() : '';
        if (!mappedDeviceId) {
            return res.status(400).json({ errors: ['Mapped device id is required.'] });
        }

        const deletedDevice = await PushSubscription.findOneAndDelete({
            _id: mappedDeviceId,
            userId: req.user._id,
        });

        if (!deletedDevice) {
            return res.status(404).json({ errors: ['Mapped device not found.'] });
        }

        return res.status(200).json({
            message: 'Mapped device deleted successfully.',
            device: serializeMappedDevice(deletedDevice),
        });
    } catch (error) {
        if (error?.name === 'CastError') {
            return res.status(404).json({ errors: ['Mapped device not found.'] });
        }

        return res.status(500).json({ message: error.message });
    }
};

const setNotificationHistoryReadStateHandlerJSON = async (req, res) => {
    try {
        const deviceId = readDeviceId(req);
        if (!deviceId) {
            return res.status(400).json({ errors: ['Device id is required.'] });
        }

        const notificationId = typeof req.params?.notificationId === 'string' ? req.params.notificationId.trim() : '';
        if (!notificationId) {
            return res.status(400).json({ errors: ['Notification id is required.'] });
        }

        const notification = await NotificationHistory.findOne({
            _id: notificationId,
            deviceId,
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

const sendArrivalReviewPromptHandlerJSON = async (req, res) => {
    try {
        const deviceId = readDeviceId(req);
        if (!deviceId) {
            return res.status(400).json({ errors: ['Device id is required.'] });
        }

        const carparkPayload = normalizeArrivalReviewPayload(req.body);
        const errors = validateArrivalReviewPayload(carparkPayload);
        if (errors.length > 0) {
            return res.status(400).json({ errors });
        }

        const endpoint = typeof req.body?.endpoint === 'string' ? req.body.endpoint.trim() : '';
        const subscription = await findSubscriptionForDevice(deviceId, endpoint);
        if (!subscription) {
            return res.status(200).json({
                message: 'No saved push subscription was found for this device.',
                delivered: false,
                skipped: true,
            });
        }

        const tag = `carpark-review-arrival-${carparkPayload.source}-${carparkPayload.code}`;

        const destinationLabel = carparkPayload.title || `${carparkPayload.source} ${carparkPayload.code}`;
        const payload = {
            title: `Arrived at ${destinationLabel}?`,
            body: 'Please leave a quick review to help other drivers choose this carpark.',
            tag,
            url: getFrontEndUrl(`/carparks/${encodeURIComponent(carparkPayload.source)}/${encodeURIComponent(carparkPayload.code)}?openReview=1`),
        };

        const result = await sendPushNotificationToSubscription({
            subscription,
            userId: resolveMappedUserId(req, subscription),
            payload,
            category: ARRIVAL_REVIEW_CATEGORY,
        });

        if (!result.delivered) {
            return res.status(200).json({
                message: 'Arrival review push notification could not be delivered.',
                delivered: false,
                skipped: false,
                errorMessage: result.errorMessage,
            });
        }

        return res.status(200).json({
            message: 'Arrival review push notification sent successfully.',
            delivered: true,
            notificationId: result.notificationId,
            deviceId: result.deviceId,
        });
    } catch (error) {
        return res.status(500).json({ message: error.message });
    }
};

const sendEVArrivalNotificationHandlerJSON = async (req, res) => {
    try {
        const deviceId = readDeviceId(req);
        if (!deviceId) {
            return res.status(400).json({ errors: ['Device id is required.'] });
        }

        const evPayload = normalizeEVArrivalPayload(req.body);
        const errors = validateEVArrivalPayload(evPayload);
        if (errors.length > 0) {
            return res.status(400).json({ errors });
        }

        const endpoint = typeof req.body?.endpoint === 'string' ? req.body.endpoint.trim() : '';
        const subscription = await findSubscriptionForDevice(deviceId, endpoint);
        if (!subscription) {
            return res.status(200).json({
                message: 'No saved push subscription was found for this device.',
                delivered: false,
                skipped: true,
            });
        }

        const tag = `ev-charger-arrival-${evPayload.locationId}`;
        const destinationLabel = evPayload.name || 'EV charging point';

        const payload = {
            title: `Arrived at ${destinationLabel}`,
            body: 'You have reached your EV charging destination. Happy charging!',
            tag,
            url: getFrontEndUrl('/find?filter=ev'),
        };

        const result = await sendPushNotificationToSubscription({
            subscription,
            userId: resolveMappedUserId(req, subscription),
            payload,
            category: EV_ARRIVAL_CATEGORY,
        });

        if (!result.delivered) {
            return res.status(200).json({
                message: 'EV arrival push notification could not be delivered.',
                delivered: false,
                skipped: false,
                errorMessage: result.errorMessage,
            });
        }

        return res.status(200).json({
            message: 'EV arrival push notification sent successfully.',
            delivered: true,
            notificationId: result.notificationId,
            deviceId: result.deviceId,
        });
    } catch (error) {
        return res.status(500).json({ message: error.message });
    }
};

module.exports = {
    getMappedDevicesHandlerJSON,
    deleteMappedDeviceHandlerJSON,
    getNotificationHistoryHandlerJSON,
    setNotificationHistoryReadStateHandlerJSON,
    savePushSubscriptionHandlerJSON,
    deletePushSubscriptionHandlerJSON,
    sendPushSubscriptionTestHandlerJSON,
    sendArrivalReviewPromptHandlerJSON,
    sendEVArrivalNotificationHandlerJSON,
};