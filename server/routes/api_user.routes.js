const express = require('express');
const router = express.Router();
const { attachApiUserIfAuthenticated, ensureApiUserAuthenticated } = require('../middleware/api_auth');
const {
    loginHandlerJSON,
    getUserDetailsHandlerJSON,
    logoutHandlerJSON,
    forgetPasswordHandlerJSON,
    resetPasswordGETHandlerJSON,
    resetPasswordPOSTHandlerJSON,
    createUserHandlerJSON,
    updateUserHandlerJSON,
    verifyEmailHandlerJSON,
    resendVerifyEmailHandlerJSON,
    changeEmailHandlerJSON,
} = require('../handlers/api_user.handlers');
const {
    getMappedDevicesHandlerJSON,
    deleteMappedDeviceHandlerJSON,
    getNotificationHistoryHandlerJSON,
    setNotificationHistoryReadStateHandlerJSON,
    savePushSubscriptionHandlerJSON,
    deletePushSubscriptionHandlerJSON,
    sendPushSubscriptionTestHandlerJSON,
    sendArrivalReviewPromptHandlerJSON,
    sendEVArrivalNotificationHandlerJSON,
} = require('../handlers/api_push_subscription.handlers');

router.post('/login', loginHandlerJSON);
router.get('/', ensureApiUserAuthenticated, getUserDetailsHandlerJSON);
router.get('/profile', ensureApiUserAuthenticated, getUserDetailsHandlerJSON);
router.post('/logout', logoutHandlerJSON);
router.post('/forgetpassword', forgetPasswordHandlerJSON);
router.get('/resetpassword/:id/:token', resetPasswordGETHandlerJSON);
router.post('/resetpassword/:id/:token', resetPasswordPOSTHandlerJSON);
router.get('/changeemail/:id/:token', changeEmailHandlerJSON);
router.get('/verifyemail/:id/:token', verifyEmailHandlerJSON);
router.post('/resendverifyemail', ensureApiUserAuthenticated, resendVerifyEmailHandlerJSON);
router.get('/mapped-devices', ensureApiUserAuthenticated, getMappedDevicesHandlerJSON);
router.delete('/mapped-devices/:mappedDeviceId', ensureApiUserAuthenticated, deleteMappedDeviceHandlerJSON);
router.get('/notifications', attachApiUserIfAuthenticated, getNotificationHistoryHandlerJSON);
router.patch('/notifications/:notificationId/read', attachApiUserIfAuthenticated, setNotificationHistoryReadStateHandlerJSON);
router.post('/notifications/review-arrival', attachApiUserIfAuthenticated, sendArrivalReviewPromptHandlerJSON);
router.post('/notifications/ev-arrival', attachApiUserIfAuthenticated, sendEVArrivalNotificationHandlerJSON);
router.post('/push-subscription', attachApiUserIfAuthenticated, savePushSubscriptionHandlerJSON);
router.delete('/push-subscription', attachApiUserIfAuthenticated, deletePushSubscriptionHandlerJSON);
router.post('/push-subscription/test', attachApiUserIfAuthenticated, sendPushSubscriptionTestHandlerJSON);
router.post('/', createUserHandlerJSON);
router.patch('/', ensureApiUserAuthenticated, updateUserHandlerJSON);
router.patch('/:id', ensureApiUserAuthenticated, updateUserHandlerJSON);

module.exports = router;
