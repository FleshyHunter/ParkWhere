const express = require('express');
const router = express.Router();
const { ensureApiAdminAuthenticated } = require('../middleware/api_auth');
const {
    getUsersHandlerJSON,
    getUserByIdHandlerJSON,
    getUserDevicesHandlerJSON,
    deleteUserDeviceHandlerJSON,
    createUserHandlerJSON,
    updateUserHandlerJSON,
    deleteUserHandlerJSON,
    sendUserNotificationHandlerJSON,
} = require('../handlers/api_admin_user.handlers');

router.get('/', ensureApiAdminAuthenticated, getUsersHandlerJSON);
router.get('/:id', ensureApiAdminAuthenticated, getUserByIdHandlerJSON);
router.get('/:id/devices', ensureApiAdminAuthenticated, getUserDevicesHandlerJSON);
router.delete('/:id/devices/:deviceId', ensureApiAdminAuthenticated, deleteUserDeviceHandlerJSON);
router.post('/:id/notifications', ensureApiAdminAuthenticated, sendUserNotificationHandlerJSON);
router.post('/', ensureApiAdminAuthenticated, createUserHandlerJSON);
router.put('/:id', ensureApiAdminAuthenticated, updateUserHandlerJSON);
router.delete('/:id', ensureApiAdminAuthenticated, deleteUserHandlerJSON);

module.exports = router;
