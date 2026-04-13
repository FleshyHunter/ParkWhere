const express = require('express');
const router = express.Router();
const { getLTALiveCarparkAvailabilityHandler, getHDBCarparkInformationHandler, getCarparkRatesHandler, getURAParkingPlacesDBHandler } = require('../handlers/api_carpark.handlers');

router.get('/LTALiveCarparkAvailability', getLTALiveCarparkAvailabilityHandler);

router.get('/HDBCarparkInformation', getHDBCarparkInformationHandler);

router.get('/CarparkRates', getCarparkRatesHandler);

router.get('/URAParkingPlaces', getURAParkingPlacesDBHandler);

module.exports = router;
