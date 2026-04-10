const express = require('express');
const router = express.Router();
const { ensureApiAdminAuthenticated } = require('../middleware/api_auth');
const {
    getUsersHandlerJSON,
    getUserByIdHandlerJSON,
    createUserHandlerJSON,
    updateUserHandlerJSON,
    deleteUserHandlerJSON,
} = require('../handlers/api_admin_user.handlers');

router.get('/', ensureApiAdminAuthenticated, getUsersHandlerJSON);
router.get('/:id', ensureApiAdminAuthenticated, getUserByIdHandlerJSON);
router.post('/', ensureApiAdminAuthenticated, createUserHandlerJSON);
router.put('/:id', ensureApiAdminAuthenticated, updateUserHandlerJSON);
router.delete('/:id', ensureApiAdminAuthenticated, deleteUserHandlerJSON);

module.exports = router;
