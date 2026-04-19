const mongoose = require('mongoose');
const User = require('../models/user.models');
const { verifyAuthToken } = require('./token');

function readTokenFromAuthorizationHeader(authorizationHeader) {
    if (!authorizationHeader || typeof authorizationHeader !== 'string') {
        return null;
    }

    const [scheme, token] = authorizationHeader.split(' ');
    if (!scheme || !token) {
        return null;
    }

    if (scheme.toLowerCase() !== 'bearer') {
        return null;
    }

    return token.trim();
}

function readTokenFromCookie(req) {
    const token = req?.cookies?.authToken;
    return typeof token === 'string' && token.trim() ? token.trim() : null;
}

async function ensureApiUserAuthenticated(req, res, next) {
    try {
        const token = readTokenFromCookie(req) || readTokenFromAuthorizationHeader(req.get('authorization'));
        if (!token) {
            return res.status(401).json({ message: 'Unauthorized' });
        }

        const payload = verifyAuthToken(token);
        const userId = payload?.id;

        if (!userId || !mongoose.Types.ObjectId.isValid(String(userId))) {
            return res.status(401).json({ message: 'Unauthorized' });
        }

        const user = await User.findOne({ _id: userId, deleted: null });
        if (!user || user.status === 'Deactivated') {
            return res.status(401).json({ message: 'Unauthorized' });
        }

        req.user = user;
        return next();
    } catch (error) {
        return res.status(401).json({ message: 'Unauthorized' });
    }
}

async function ensureApiAdminAuthenticated(req, res, next) {
    try {
        await ensureApiUserAuthenticated(req, res, () => {
            if (!req.user || req.user.role !== 'admin') {
                return res.status(403).json({ message: 'Forbidden' });
            }

            return next();
        });
    } catch (error) {
        return res.status(401).json({ message: 'Unauthorized' });
    }
}

async function attachApiUserIfAuthenticated(req, res, next) {
    try {
        const token = readTokenFromCookie(req) || readTokenFromAuthorizationHeader(req.get('authorization'));
        if (!token) {
            req.user = null;
            return next();
        }

        const payload = verifyAuthToken(token);
        const userId = payload?.id;

        if (!userId || !mongoose.Types.ObjectId.isValid(String(userId))) {
            req.user = null;
            return next();
        }

        const user = await User.findOne({ _id: userId, deleted: null });
        req.user = user && user.status !== 'Deactivated' ? user : null;
        return next();
    } catch (error) {
        req.user = null;
        return next();
    }
}

async function ensureApiBusinessAuthenticated(req, res, next) {
    try {
        await ensureApiUserAuthenticated(req, res, () => {
            if (!req.user || String(req.user.role || '').toLowerCase() !== 'business') {
                return res.status(403).json({ message: 'Forbidden' });
            }

            if (String(req.user.status || '') !== 'Activated') {
                return res.status(403).json({ message: 'Business account is pending admin approval.' });
            }

            return next();
        });
    } catch (error) {
        return res.status(401).json({ message: 'Unauthorized' });
    }
}

module.exports = {
    attachApiUserIfAuthenticated,
    ensureApiUserAuthenticated,
    ensureApiAdminAuthenticated,
    ensureApiBusinessAuthenticated,
};
