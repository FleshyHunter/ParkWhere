const express = require('express');
const router = express.Router();
const { attachApiUserIfAuthenticated, ensureApiUserAuthenticated } = require('../middleware/api_auth');
const reviewImageUpload = require('../middleware/reviewImageUpload');
const {
    listReviewsForCarparkHandlerJSON,
    createReviewHandlerJSON,
    updateReviewHandlerJSON,
    deleteReviewHandlerJSON,
    listMyReviewsHandlerJSON
} = require('../handlers/api_review.handlers');

router.get('/', attachApiUserIfAuthenticated, listReviewsForCarparkHandlerJSON);
router.get('/me', ensureApiUserAuthenticated, listMyReviewsHandlerJSON);
router.post('/', ensureApiUserAuthenticated, reviewImageUpload, createReviewHandlerJSON);
router.patch('/:id', ensureApiUserAuthenticated, reviewImageUpload, updateReviewHandlerJSON);
router.delete('/:id', ensureApiUserAuthenticated, deleteReviewHandlerJSON);

module.exports = router;
