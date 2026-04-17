const express = require('express');
const router = express.Router();
const {
	getLTALiveCarparkAvailabilityHandler,
	getHDBCarparkInformationHandler,
	getCarparkRatesHandler,
	getURAParkingPlacesDBHandler,
	getCombinedCarparkListingsHandler,
	getCarparkRatesBySourceAndCodeHandler,
	getCarparkRatesBulkHandler,
} = require('../handlers/api_carpark.handlers');

router.get('/LTALiveCarparkAvailability', getLTALiveCarparkAvailabilityHandler);

router.get('/HDBCarparkInformation', getHDBCarparkInformationHandler);

router.get('/CarparkRates', getCarparkRatesHandler);

router.get('/URAParkingPlaces', getURAParkingPlacesDBHandler);

router.get('/listings', getCombinedCarparkListingsHandler);
router.get('/rates/:source/:code', getCarparkRatesBySourceAndCodeHandler);
router.post('/rates/bulk', getCarparkRatesBulkHandler);

module.exports = router;
