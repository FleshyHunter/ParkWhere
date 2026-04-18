const fs = require('fs');
const path = require('path');
const multer = require('multer');

const MAX_IMAGE_SIZE_BYTES = 1_000_000;
const ALLOWED_FILE_TYPES = /jpeg|jpg|png|gif/i;

function ensureUploadDirectory(userId) {
    const uploadDirectory = path.join(__dirname, '..', 'uploads', 'reviews', String(userId));
    fs.mkdirSync(uploadDirectory, { recursive: true });
    return uploadDirectory;
}

const storage = multer.diskStorage({
    destination: (req, file, callback) => {
        try {
            if (!req.user || !req.user._id) {
                callback(new Error('Unauthorized'));
                return;
            }

            callback(null, ensureUploadDirectory(req.user._id));
        } catch (error) {
            callback(error);
        }
    },
    filename: (req, file, callback) => {
        const safeExtension = path.extname(file.originalname || '').toLowerCase();
        callback(null, `${req.user._id}-${Date.now()}${safeExtension}`);
    },
});

function checkFileType(file, callback) {
    const extension = path.extname(file.originalname || '').toLowerCase();
    const extensionMatches = ALLOWED_FILE_TYPES.test(extension);
    const mimeMatches = ALLOWED_FILE_TYPES.test(file.mimetype || '');

    if (extensionMatches && mimeMatches) {
        callback(null, true);
        return;
    }

    callback(new Error('Images only. Allowed types: jpeg, jpg, png, gif.'));
}

const upload = multer({
    storage,
    limits: {
        fileSize: MAX_IMAGE_SIZE_BYTES,
    },
    fileFilter: (req, file, callback) => {
        checkFileType(file, callback);
    },
}).single('image');

function reviewImageUpload(req, res, next) {
    upload(req, res, (error) => {
        if (!error) {
            next();
            return;
        }

        if (error instanceof multer.MulterError && error.code === 'LIMIT_FILE_SIZE') {
            res.status(400).json({ errors: ['Image must be 1 MB or smaller.'] });
            return;
        }

        res.status(400).json({ errors: [error.message || 'Image upload failed.'] });
    });
}

module.exports = reviewImageUpload;