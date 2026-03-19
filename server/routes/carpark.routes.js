const express = require('express');
const cron = require('node-cron');
const router = express.Router();
const { getLTALiveCarparkAvailabilityHandler, getURAParkingPlacesHandler } = require('../handlers/carpark.handlers');

router.get('/LTALiveCarparkAvailability', getLTALiveCarparkAvailabilityHandler);

router.get('/URAParkingPlaces', getURAParkingPlacesHandler);

module.exports = router;
