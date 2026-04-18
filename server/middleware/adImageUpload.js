const fs = require('fs');
const path = require('path');
const multer = require('multer');

const uploadDir = path.join(__dirname, '..', 'uploads', 'ad-images');
fs.mkdirSync(uploadDir, { recursive: true });

const storage = multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, uploadDir),
    filename: (_req, file, cb) => {
        const ext = path.extname(file.originalname || '').toLowerCase();
        const safeExt = ext || '.jpg';
        cb(null, `ad-${Date.now()}-${Math.round(Math.random() * 1e9)}${safeExt}`);
    },
});

const allowedMimeTypes = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp', 'image/gif']);

const uploadAdImageMiddleware = multer({
    storage,
    limits: {
        fileSize: 5 * 1024 * 1024,
    },
    fileFilter: (_req, file, cb) => {
        if (!allowedMimeTypes.has(String(file.mimetype || '').toLowerCase())) {
            cb(new Error('Only JPG, PNG, WEBP, and GIF files are allowed.'));
            return;
        }

        cb(null, true);
    },
}).single('image');

module.exports = {
    uploadAdImageMiddleware,
};