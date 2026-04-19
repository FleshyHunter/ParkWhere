const mongoose = require("mongoose");

const evIdSchema = new mongoose.Schema({
    id: { type: String, default: "" },
    evCpId: { type: String, default: "" },
    status: { type: String, default: "" },
}, { _id: false });

const plugTypeSchema = new mongoose.Schema({
    plugType: { type: String, default: "" },
    powerRating: { type: String, default: "" },
    chargingSpeed: { type: String, default: "" },
    price: { type: String, default: "" },
    priceType: { type: String, default: "" },
    evIds: { type: [evIdSchema], default: [] },
}, { _id: false });

const chargingPointSchema = new mongoose.Schema({
    status: { type: String, default: "" },
    operationHours: { type: String, default: "", alias: "operatingHours" },
    operator: { type: String, default: "" },
    position: { type: String, default: "" },
    name: { type: String, default: "" },
    id: { type: String, default: "" },
    plugTypes: { type: [plugTypeSchema], default: [] },
}, { _id: false });

const evChargingPointSchema = new mongoose.Schema({
    locationId: { type: String, required: true, unique: true, index: true },
    address: { type: String, default: "" },
    name: { type: String, default: "" },
    longtitude: { type: Number, default: null },
    latitude: { type: Number, default: null },
    postalCode: { type: String, default: "" },
    status: { type: String, default: "" },
    chargingPoints: { type: [chargingPointSchema], default: [] },
}, { timestamps: true });

const EVChargingPoint = mongoose.model("EVChargingPoint", evChargingPointSchema);

module.exports = EVChargingPoint;