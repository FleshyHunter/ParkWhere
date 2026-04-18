const NotificationHistory = require('../models/notificationHistory.models');
const { webpush } = require('../config/webPush');

const DEFAULT_NOTIFICATION_URL = process.env.FRONT_END_URL || '/';

function buildWebPushPayload({ title, body, tag, url, notificationId = null, icon = '/favicon.ico', badge = '/favicon.ico' }) {
    return {
        title,
        body,
        tag,
        url: url || DEFAULT_NOTIFICATION_URL,
        notificationId: notificationId ? String(notificationId) : null,
        icon,
        badge,
    };
}

async function createNotificationHistoryEntry({ userId = null, deviceId, subscription, payload, category = 'test', status, sentAt = null, errorMessage = null }) {
    return NotificationHistory.create({
        userId,
        deviceId,
        channel: 'web-push',
        category,
        status,
        title: payload.title,
        body: payload.body,
        tag: payload.tag,
        url: payload.url || DEFAULT_NOTIFICATION_URL,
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

async function deliverNotificationToSubscription({ subscription, historyEntry, payload, removeSubscriptionByEndpoint, expiredMessage }) {
    const serializedPayload = JSON.stringify(buildWebPushPayload({
        title: payload.title,
        body: payload.body,
        tag: payload.tag,
        url: payload.url,
        notificationId: historyEntry?._id,
    }));

    try {
        await webpush.sendNotification({
            endpoint: subscription.endpoint,
            expirationTime: subscription.expirationTime,
            keys: subscription.keys,
        }, serializedPayload);
    } catch (error) {
        if (error?.statusCode === 404 || error?.statusCode === 410) {
            await removeSubscriptionByEndpoint(subscription.endpoint);
            const expiredError = new Error(expiredMessage || 'Push subscription expired and was removed.');
            expiredError.statusCode = 410;
            throw expiredError;
        }

        throw error;
    }

    if (subscription) {
        subscription.lastUsedAt = new Date();
        await subscription.save();
    }
}

module.exports = {
    DEFAULT_NOTIFICATION_URL,
    buildWebPushPayload,
    createNotificationHistoryEntry,
    updateNotificationHistoryEntry,
    deliverNotificationToSubscription,
};