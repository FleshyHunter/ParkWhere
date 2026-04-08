const express = require('express');
const router = express.Router();
const {
    listReviewsForCarparkHandlerJSON,
    createReviewHandlerJSON,
    updateReviewHandlerJSON,
    deleteReviewHandlerJSON,
    listMyReviewsHandlerJSON
} = require('../handlers/api_review.handlers');

router.get('/', listReviewsForCarparkHandlerJSON);
router.get('/me', listMyReviewsHandlerJSON);
router.post('/', createReviewHandlerJSON);
router.patch('/:id', updateReviewHandlerJSON);
router.delete('/:id', deleteReviewHandlerJSON);

module.exports = router;
