const bcrypt = require('bcrypt');
const User = require('../models/user.models');
const { validateEmail } = require('../middleware/validate');
const { generateAuthToken } = require('../middleware/token');

function buildAuthCookieOptions() {
    const isProduction = process.env.NODE_ENV === 'production';

    return {
        httpOnly: true,
        sameSite: isProduction ? 'none' : 'lax',
        secure: isProduction,
        maxAge: 7 * 24 * 60 * 60 * 1000,
    };
}

function sanitizeUser(userDoc) {
    if (!userDoc) {
        return null;
    }

    return {
        id: userDoc._id,
        name: userDoc.name,
        email: userDoc.email,
        role: userDoc.role,
        status: userDoc.status,
        companyName: userDoc.companyName || null,
        companyDescription: userDoc.companyDescription || null,
    };
}

const loginBusinessHandlerJSON = async (req, res) => {
    try {
        const { email, password } = req.body;

        if (!validateEmail(email) || typeof password !== 'string' || password.trim().length === 0) {
            return res.status(400).json({ errors: ['Please provide a valid email and password.'] });
        }

        const normalizedEmail = String(email).toLowerCase();
        const user = await User.findOne({ email: normalizedEmail, deleted: null }).select('+password');

        if (!user) {
            return res.status(400).json({ errors: ['Invalid email/password.'] });
        }

        if (String(user.role || '').toLowerCase() !== 'business') {
            return res.status(403).json({ errors: ['This account is not a business account.'] });
        }

        if (user.status === 'Deactivated') {
            return res.status(403).json({ errors: ['Account is deactivated.'] });
        }

        if (String(user.status || '') !== 'Activated') {
            return res.status(403).json({
                errors: ['Business account is pending admin approval. Please wait for approval before logging in.'],
            });
        }

        const isPasswordValid = await bcrypt.compare(password, user.password);
        if (!isPasswordValid) {
            return res.status(400).json({ errors: ['Invalid email/password.'] });
        }

        const token = generateAuthToken(user);
        res.cookie('authToken', token, buildAuthCookieOptions());

        return res.status(200).json({
            message: `Welcome back, ${user.name}!`,
            token,
            user: sanitizeUser(user),
        });
    } catch (error) {
        return res.status(500).json({ message: error.message });
    }
};

const getBusinessProfileHandlerJSON = async (req, res) => {
    try {
        if (!req.user) {
            return res.status(401).json({ message: 'Unauthorized' });
        }

        return res.status(200).json({ user: sanitizeUser(req.user) });
    } catch (error) {
        return res.status(500).json({ message: error.message });
    }
};

module.exports = {
    loginBusinessHandlerJSON,
    getBusinessProfileHandlerJSON,
};