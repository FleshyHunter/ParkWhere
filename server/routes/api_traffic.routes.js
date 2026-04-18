const express = require('express');
const router = express.Router();
const { getTrafficIncidentsHandler } = require('../handlers/api_traffic.handlers');

router.get('/incidents', getTrafficIncidentsHandler);

module.exports = router;
