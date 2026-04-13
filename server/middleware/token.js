const jwt = require('jsonwebtoken');

const AUTH_TOKEN_EXPIRY = '1d';

const buildAuthSecret = () => process.env.JWT_SECRET;

const generateAuthToken = (user) => {
    const payload = {
        id: user._id,
        password: user.password
    };

    return jwt.sign(payload, buildAuthSecret(), { expiresIn: AUTH_TOKEN_EXPIRY });
};

const verifyAuthToken = (token) => {
    return jwt.verify(token, buildAuthSecret());
};

const buildResetSecret = (user) => {
    const userId = user._id;
    if (!process.env.JWT_SECRET || !userId || !user.password) {
        throw new Error('Unable to build reset token secret. Missing JWT secret, user id, or password hash.');
    }

    return process.env.JWT_SECRET + userId + user.password;
};

const generateResetToken = (user) => {
    const secret = buildResetSecret(user);
    const payload = {
        id: user._id,
        email: user.email,
    };

    return jwt.sign(payload, secret, { expiresIn: '15m' });
};

const verifyResetToken = (user, token) => {
    if (!user || !user.password) {
        return false;
    }

    const secret = buildResetSecret(user);
    let verificationStatus = false;

    try {
        jwt.verify(token, secret);
        verificationStatus = true;
    } catch (tokenError) {
        switch (tokenError.name) {
            case 'TokenExpiredError':
            case 'JsonWebTokenError':
            case 'NotBeforeError':
            default:
                console.error(tokenError);
        }
    }

    return verificationStatus;
};

const generateChangeEmailToken = (user) => {
    const userId = user._id;
    if (!process.env.JWT_SECRET || !userId || !user.pendingEmail) {
        throw new Error('Unable to generate change-email token. Missing JWT secret, user id, or pending email.');
    }

    const secret = process.env.JWT_SECRET + userId;
    const payload = {
        id: userId,
        pendingEmail: user.pendingEmail,
    };

    return jwt.sign(payload, secret, { expiresIn: '15m' });
};

const verifyChangeEmailToken = (user, token) => {
    const userId = user._id;
    if (!process.env.JWT_SECRET || !userId) {
        return { verificationStatus: false, pendingEmail: null };
    }

    const secret = process.env.JWT_SECRET + userId;
    let verificationStatus = false;
    let pendingEmail = null;

    try {
        const payload = jwt.verify(token, secret);
        pendingEmail = payload.pendingEmail;
        verificationStatus = true;
    } catch (tokenError) {
        switch (tokenError.name) {
            case 'TokenExpiredError':
            case 'JsonWebTokenError':
            case 'NotBeforeError':
            default:
                console.error(tokenError);
        }
    }

    return { verificationStatus, pendingEmail };
};

// Secret includes email + status so token auto-invalidates once status changes to Activated
const buildVerifyEmailSecret = (user) => {
    return process.env.JWT_SECRET + user._id + user.email + String(user.status || '');
};

const generateVerifyEmailToken = (user) => {
    const secret = buildVerifyEmailSecret(user);
    const payload = {
        id: user._id,
        email: user.email,
    };

    return jwt.sign(payload, secret, { expiresIn: '1d' });
};

const verifyVerifyEmailToken = (user, token) => {
    if (!user || !user._id || !user.email) {
        return false;
    }

    const secret = buildVerifyEmailSecret(user);

    try {
        const payload = jwt.verify(token, secret);
        return String(payload?.id || '') === String(user._id)
            && String(payload?.email || '').toLowerCase() === String(user.email).toLowerCase();
    } catch (tokenError) {
        switch (tokenError.name) {
            case 'TokenExpiredError':
            case 'JsonWebTokenError':
            case 'NotBeforeError':
            default:
                console.error(tokenError);
        }
        return false;
    }
};

module.exports = {
    generateAuthToken,
    verifyAuthToken,
    generateResetToken,
    verifyResetToken,
    generateChangeEmailToken,
    verifyChangeEmailToken,
    generateVerifyEmailToken,
    verifyVerifyEmailToken,
};
