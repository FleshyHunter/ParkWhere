const mongoose = require('mongoose');

const notificationHistorySchema = new mongoose.Schema({
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null, index: true },
    deviceId: { type: String, required: true, index: true },
    channel: { type: String, required: true, default: 'web-push' },
    category: { type: String, required: true, default: 'test' },
    status: { type: String, required: true, enum: ['scheduled', 'sent', 'failed'], default: 'sent', index: true },
    title: { type: String, required: true },
    body: { type: String, required: true },
    tag: { type: String, default: null },
    url: { type: String, default: null },
    endpoint: { type: String, default: null },
    sentAt: { type: Date, default: null },
    readAt: { type: Date, default: null },
    errorMessage: { type: String, default: null },
}, { timestamps: true });

notificationHistorySchema.index({ deviceId: 1, createdAt: -1 });
notificationHistorySchema.index({ userId: 1, deviceId: 1, createdAt: -1 });

const NotificationHistory = mongoose.model('NotificationHistory', notificationHistorySchema);

module.exports = NotificationHistory;