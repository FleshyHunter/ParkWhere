const express = require('express');
const router = express.Router();
const { ensureApiBusinessAuthenticated } = require('../middleware/api_auth');
const { uploadAdImageMiddleware } = require('../middleware/adImageUpload');
const {
    uploadAdImageHandlerJSON,
    listMyAdsHandlerJSON,
    createAdAndCheckoutHandlerJSON,
    createCheckoutSessionForAdHandlerJSON,
    verifyCheckoutHandlerJSON,
} = require('../handlers/api_business_ad.handlers');

function runAdImageUploadMiddleware(req, res, next) {
    uploadAdImageMiddleware(req, res, (error) => {
        if (error) {
            return res.status(400).json({ errors: [error.message || 'Image upload failed.'] });
        }

        return next();
    });
}

router.get('/', ensureApiBusinessAuthenticated, listMyAdsHandlerJSON);
router.post('/upload-image', ensureApiBusinessAuthenticated, runAdImageUploadMiddleware, uploadAdImageHandlerJSON);
router.post('/', ensureApiBusinessAuthenticated, createAdAndCheckoutHandlerJSON);
router.post('/:id/checkout', ensureApiBusinessAuthenticated, createCheckoutSessionForAdHandlerJSON);
router.post('/verify-checkout', ensureApiBusinessAuthenticated, verifyCheckoutHandlerJSON);

module.exports = router;