const express = require('express');
const router = express.Router();
const { ensureApiAdminAuthenticated } = require('../middleware/api_auth');
const {
    getAllReviewsHandlerJSON,
    deleteReviewByAdminHandlerJSON
} = require('../handlers/api_admin_review.handlers');

router.get('/', ensureApiAdminAuthenticated, getAllReviewsHandlerJSON);
router.delete('/:id', ensureApiAdminAuthenticated, deleteReviewByAdminHandlerJSON);

module.exports = router;
