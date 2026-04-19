const express = require('express');
const router = express.Router();
const { ensureApiBusinessAuthenticated } = require('../middleware/api_auth');
const {
    loginBusinessHandlerJSON,
    getBusinessProfileHandlerJSON,
} = require('../handlers/api_business_auth.handlers');

router.post('/login', loginBusinessHandlerJSON);
router.get('/profile', ensureApiBusinessAuthenticated, getBusinessProfileHandlerJSON);

module.exports = router;