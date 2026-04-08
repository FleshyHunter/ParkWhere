const express = require('express');
const router = express.Router();
const {
    getAllReviewsHandlerJSON,
    deleteReviewByAdminHandlerJSON
} = require('../handlers/api_admin_review.handlers');

router.get('/', getAllReviewsHandlerJSON);
router.delete('/:id', deleteReviewByAdminHandlerJSON);

module.exports = router;
