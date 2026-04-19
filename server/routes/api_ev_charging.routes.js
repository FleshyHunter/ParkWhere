const express = require("express");
const router = express.Router();
const { getEVChargingPointsHandlerJSON } = require("../handlers/api_ev_charging.handlers");

router.get("/", getEVChargingPointsHandlerJSON);

module.exports = router;