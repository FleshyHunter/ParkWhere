const express = require('express');
const router = express.Router();
const {
    loginHandlerJSON,
    getUserDetailsHandlerJSON,
    logoutHandlerJSON,
    forgetPasswordHandlerJSON,
    resetPasswordGETHandlerJSON,
    resetPasswordPOSTHandlerJSON,
    createUserHandlerJSON,
    updateUserHandlerJSON,
    changeEmailHandlerJSON,
} = require('../handlers/api_user.handlers');

router.post('/login', loginHandlerJSON);
router.get('/', getUserDetailsHandlerJSON);
router.get('/profile', getUserDetailsHandlerJSON);
router.post('/logout', logoutHandlerJSON);
router.post('/forgetpassword', forgetPasswordHandlerJSON);
router.get('/resetpassword/:id/:token', resetPasswordGETHandlerJSON);
router.post('/resetpassword/:id/:token', resetPasswordPOSTHandlerJSON);
router.get('/changeemail/:id/:token', changeEmailHandlerJSON);
router.post('/', createUserHandlerJSON);
router.patch('/', updateUserHandlerJSON);
router.patch('/:id', updateUserHandlerJSON);

module.exports = router;
