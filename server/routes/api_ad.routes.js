const express = require('express');
const router = express.Router();
const { getActiveAdsHandlerJSON } = require('../handlers/api_ad.handlers');

router.get('/active', getActiveAdsHandlerJSON);

module.exports = router;