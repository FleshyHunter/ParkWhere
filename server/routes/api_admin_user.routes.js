const express = require('express');
const router = express.Router();
const {
    getUsersHandlerJSON,
    getUserByIdHandlerJSON,
    createUserHandlerJSON,
    updateUserHandlerJSON,
    deleteUserHandlerJSON,
} = require('../handlers/api_admin_user.handlers');

router.get('/', getUsersHandlerJSON);
router.get('/:id', getUserByIdHandlerJSON);
router.post('/', createUserHandlerJSON);
router.put('/:id', updateUserHandlerJSON);
router.delete('/:id', deleteUserHandlerJSON);

module.exports = router;
