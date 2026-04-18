const express = require('express');
const router = express.Router();
const {
	getLTALiveCarparkAvailabilityHandler,
	getHDBCarparkInformationHandler,
	getLTARawCarparkRatesHandler,
	getURARawCarparkRatesHandler,
	getURAParkingPlacesDBHandler,
	getCombinedCarparkListingsHandler,
	getCarparkDetailsHandler,
} = require('../handlers/api_carpark.handlers');

router.get('/LTALiveCarparkAvailability', getLTALiveCarparkAvailabilityHandler);

router.get('/HDBCarparkInformation', getHDBCarparkInformationHandler);

router.get('/rates/raw/lta', getLTARawCarparkRatesHandler);
router.get('/rates/raw/ura', getURARawCarparkRatesHandler);

router.get('/URAParkingPlaces', getURAParkingPlacesDBHandler);

router.get('/listings', getCombinedCarparkListingsHandler);
router.get('/details/:source/:code', getCarparkDetailsHandler);

module.exports = router;
