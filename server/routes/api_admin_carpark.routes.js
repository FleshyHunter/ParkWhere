const express = require('express');
const router = express.Router();
const { ensureApiAdminAuthenticated } = require('../middleware/api_auth');
const {
    getAllCustomCarparksHandler,
    getCustomCarparkByIdHandler,
    createCustomCarparkHandler,
    updateCustomCarparkHandler,
    deleteCustomCarparkHandler,
    getFieldOptionsHandler,
    checkDuplicateHandler,
    exportCustomCarparksHandler
} = require('../handlers/api_admin_carpark.handlers');

// Literal paths must come before `/:id` so they match first.
router.get('/field-options', ensureApiAdminAuthenticated, getFieldOptionsHandler);
router.get('/export', ensureApiAdminAuthenticated, exportCustomCarparksHandler);
router.post('/check-duplicate', ensureApiAdminAuthenticated, checkDuplicateHandler);
router.get('/', ensureApiAdminAuthenticated, getAllCustomCarparksHandler);
router.get('/:id', ensureApiAdminAuthenticated, getCustomCarparkByIdHandler);
router.post('/', ensureApiAdminAuthenticated, createCustomCarparkHandler);
router.put('/:id', ensureApiAdminAuthenticated, updateCustomCarparkHandler);
router.delete('/:id', ensureApiAdminAuthenticated, deleteCustomCarparkHandler);

module.exports = router;
