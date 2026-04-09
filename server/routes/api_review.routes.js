const express = require('express');
const router = express.Router();
const { ensureApiUserAuthenticated } = require('../middleware/api_auth');
const {
    listReviewsForCarparkHandlerJSON,
    createReviewHandlerJSON,
    updateReviewHandlerJSON,
    deleteReviewHandlerJSON,
    listMyReviewsHandlerJSON
} = require('../handlers/api_review.handlers');

router.get('/', listReviewsForCarparkHandlerJSON);
router.get('/me', ensureApiUserAuthenticated, listMyReviewsHandlerJSON);
router.post('/', ensureApiUserAuthenticated, createReviewHandlerJSON);
router.patch('/:id', ensureApiUserAuthenticated, updateReviewHandlerJSON);
router.delete('/:id', ensureApiUserAuthenticated, deleteReviewHandlerJSON);

module.exports = router;
