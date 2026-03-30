const express = require('express');
const router = express.Router();
const { getLTALiveCarparkAvailabilityHandler, getURAParkingPlacesHandler } = require('../handlers/api_carpark.handlers');

router.get('/LTALiveCarparkAvailability', getLTALiveCarparkAvailabilityHandler);

router.get('/URAParkingPlaces', getURAParkingPlacesHandler);

module.exports = router;
