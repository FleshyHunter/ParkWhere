const express = require('express');
const router = express.Router();
const { ensureApiAdminAuthenticated } = require('../middleware/api_auth');
const {
    listAllAdsHandlerJSON,
    updateAdStatusHandlerJSON,
    approveAdHandlerJSON,
    rejectAdHandlerJSON,
    cancelAdHandlerJSON,
} = require('../handlers/api_admin_ad.handlers');

router.get('/', ensureApiAdminAuthenticated, listAllAdsHandlerJSON);
router.post('/:id/status', ensureApiAdminAuthenticated, updateAdStatusHandlerJSON);
router.post('/:id/approve', ensureApiAdminAuthenticated, approveAdHandlerJSON);
router.post('/:id/reject', ensureApiAdminAuthenticated, rejectAdHandlerJSON);
router.post('/:id/cancel', ensureApiAdminAuthenticated, cancelAdHandlerJSON);

module.exports = router;