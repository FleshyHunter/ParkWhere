const mongoose = require('mongoose');

const pushSubscriptionSchema = new mongoose.Schema({
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null, index: true },
    deviceId: { type: String, required: true, index: true },
    endpoint: { type: String, required: true, unique: true },
    expirationTime: { type: Date, default: null },
    keys: {
        p256dh: { type: String, required: true },
        auth: { type: String, required: true },
    },
    userAgent: { type: String, default: null },
    lastUsedAt: { type: Date, default: null },
}, { timestamps: true });

pushSubscriptionSchema.index({ deviceId: 1, endpoint: 1 }, { unique: true });
pushSubscriptionSchema.index({ userId: 1, deviceId: 1 });

const PushSubscription = mongoose.model('PushSubscription', pushSubscriptionSchema);

module.exports = PushSubscription;