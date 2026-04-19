const Stripe = require('stripe');

function getStripeClient() {
    const secretKey = process.env.STRIPE_SECRET_KEY;
    if (!secretKey) {
        throw new Error('Stripe is not configured. Missing STRIPE_SECRET_KEY.');
    }

    return new Stripe(secretKey);
}

function getMonthlyPriceCents() {
    const parsed = Number.parseInt(process.env.STRIPE_MONTHLY_PRICE_CENTS || '3000', 10);
    if (!Number.isFinite(parsed) || parsed <= 0) {
        throw new Error('Stripe monthly pricing is invalid. STRIPE_MONTHLY_PRICE_CENTS must be a positive integer.');
    }

    return parsed;
}

function getMonthlyCurrency() {
    const rawCurrency = String(process.env.STRIPE_MONTHLY_CURRENCY || 'sgd').trim().toLowerCase();
    return rawCurrency || 'sgd';
}

module.exports = {
    getStripeClient,
    getMonthlyPriceCents,
    getMonthlyCurrency,
};