const express = require('express');
const router = express.Router();
const { ensureApiUserAuthenticated } = require('../middleware/api_auth');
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
router.post('/', createUserHandlerJSON);
router.patch('/', ensureApiUserAuthenticated, updateUserHandlerJSON);
router.patch('/:id', ensureApiUserAuthenticated, updateUserHandlerJSON);

module.exports = router;
