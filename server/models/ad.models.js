const mongoose = require('mongoose');

const adSchema = new mongoose.Schema({
    businessUserId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    title: { type: String, required: true, trim: true, maxlength: 120 },
    description: { type: String, trim: true, maxlength: 500, default: '' },
    imageUrl: { type: String, required: true, trim: true },
    targetUrl: { type: String, required: true, trim: true },
    ctaLabel: { type: String, trim: true, maxlength: 40, default: 'Learn More' },

    targetLocationName: { type: String, trim: true, default: '' },
    targetLatitude: { type: Number, default: null },
    targetLongitude: { type: Number, default: null },
    targetRadiusKm: { type: Number, default: null },

    billingPlan: {
        type: String,
        enum: ['monthly', 'six_month', 'yearly'],
        default: 'monthly',
    },

    workflowStatus: {
        type: String,
        enum: ['draft', 'pending_payment', 'pending_approval', 'approved', 'rejected', 'paused'],
        default: 'draft',
        index: true,
    },
    paymentStatus: {
        type: String,
        enum: ['unpaid', 'paid', 'refunded', 'canceled'],
        default: 'unpaid',
    },
    isActive: { type: Boolean, default: false, index: true },

    stripePriceId: { type: String, default: null },
    stripeCustomerId: { type: String, default: null },
    stripeCheckoutSessionId: { type: String, default: null },
    stripeSubscriptionId: { type: String, default: null },
    stripeLastPaymentIntentId: { type: String, default: null },
    stripeLastRefundId: { type: String, default: null },

    reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    reviewedAt: { type: Date, default: null },
    rejectionReason: { type: String, default: null },

    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    deletedAt: { type: Date, default: null, index: true },
}, { timestamps: true });

const Advertisement = mongoose.model('Advertisement', adSchema);

module.exports = Advertisement;