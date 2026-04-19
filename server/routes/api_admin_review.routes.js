const express = require('express');
const router = express.Router();
const { ensureApiAdminAuthenticated } = require('../middleware/api_auth');
const {
    getAllReviewsHandlerJSON,
    flagReviewByAdminHandlerJSON,
    unflagReviewByAdminHandlerJSON,
    deleteReviewByAdminHandlerJSON
} = require('../handlers/api_admin_review.handlers');

router.get('/', ensureApiAdminAuthenticated, getAllReviewsHandlerJSON);
router.patch('/:id/flag', ensureApiAdminAuthenticated, flagReviewByAdminHandlerJSON);
router.patch('/:id/unflag', ensureApiAdminAuthenticated, unflagReviewByAdminHandlerJSON);
router.delete('/:id', ensureApiAdminAuthenticated, deleteReviewByAdminHandlerJSON);

module.exports = router;
