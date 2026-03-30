const bcrypt = require('bcrypt');
const mongoose = require('mongoose');
const User = require('../models/user.models');
const { validateEmail, validatePassword, validateUserFields } = require('../middleware/validate');
const { generateResetToken, verifyResetToken } = require('../middleware/token');

function sanitizeUser(userDoc) {
    if (!userDoc) {
        return null;
    }

    const user = userDoc.toObject ? userDoc.toObject() : userDoc;
    const { password, passwordResetTokenHash, passwordResetExpires, __v, ...safeUser } = user;
    return safeUser;
}

const loginHandlerJSON = async (req, res) => {
    try {
        let { email, password } = req.body;
        let errors = [];

        if (!validateEmail(email) || typeof password !== 'string' || password.trim().length === 0) {
            errors.push('Please provide a valid email and password.');
            return res.status(400).json({ errors });
        }

        const normalizedEmail = email.toLowerCase();
        const user = await User.findOne({ email: normalizedEmail, deleted: null }).select('+password');
        if (!user) {
            return res.status(400).json({ errors: ['Invalid email/password.'] });
        }

        const isPasswordValid = await bcrypt.compare(password, user.password);
        if (!isPasswordValid) {
            return res.status(400).json({ errors: ['Invalid email/password.'] });
        }

        if (user.status === 'Deactivated') {
            return res.status(403).json({ errors: ['Account is deactivated.'] });
        }

        return res.status(200).json({
            success: true,
            message: `Welcome, ${user.name}!`,
            user: sanitizeUser(user)
        });
    } catch (error) {
        return res.status(500).json({ message: error.message });
    }
};

const getUserDetailsHandlerJSON = async (req, res) => {
    try {
        let errors = [];
        if (!req.isAuthenticated || !req.isAuthenticated() || !req.user || !req.user._id) {
            return res.status(401).json({ message: 'Unauthorized' });
        }

        let userId = req.user._id.toString();
        if (!mongoose.Types.ObjectId.isValid(userId)) {
            return res.status(400).json({ message: 'Invalid user id.' });
        }

        const user = await User.findOne({ _id: userId, deleted: null });
        if (!user) {
            errors.push('User not found.');
        }

        if (errors.length > 0) {
            return res.status(404).json({ errors });
        }

        return res.status(200).json({ user: sanitizeUser(user) });
    } catch (error) {
        return res.status(500).json({ message: error.message });
    }
};

const logoutHandlerJSON = async (req, res) => {
    try {
        if (typeof req.logout === 'function') {
            return req.logout((err) => {
                if (err) {
                    return res.status(500).json({ message: 'Logout failed on server' });
                }

                if (req.session && typeof req.session.destroy === 'function') {
                    return req.session.destroy((destroyError) => {
                        if (destroyError) {
                            return res.status(500).json({ message: 'Could not destroy session' });
                        }

                        res.clearCookie('connect.sid', { path: '/' });
                        return res.status(200).json({ message: 'Logged out successfully' });
                    });
                }

                return res.status(200).json({ message: 'Logged out successfully' });
            });
        }

        return res.status(200).json({ message: 'Logged out successfully' });
    } catch (error) {
        return res.status(500).json({ message: error.message });
    }
};

const forgetPasswordHandlerJSON = async (req, res) => {
    try {
        let { email } = req.body;
        let errors = [];

        if (!validateEmail(email)) {
            errors.push('Please input a valid email.');
        }

        if (errors.length > 0) {
            return res.status(400).json({ errors });
        }

        const normalizedEmail = email.toLowerCase();
        const user = await User.findOne({ email: normalizedEmail, deleted: null });
        let resetToken;

        if (user) {
            resetToken = generateResetToken(user);
        }

        return res.status(200).json({
            message: 'If an account associated with the email exists, a reset password link has been generated.',
            resetToken: process.env.NODE_ENV === 'production' ? undefined : resetToken
        });
    } catch (error) {
        return res.status(500).json({ message: error.message });
    }
};

const resetPasswordGETHandlerJSON = async (req, res) => {
    try {
        let { id, token } = req.params;
        let errors = [];

        if (!mongoose.Types.ObjectId.isValid(id)) {
            errors.push('Reset Password Link is invalid or has expired.');
            return res.status(400).json({ errors });
        }

        const user = await User.findById(id);
        const isTokenValid = user && verifyResetToken(user, token);

        if (!isTokenValid) {
            errors.push('Reset Password Link is invalid or has expired.');
        }

        if (errors.length > 0) {
            return res.status(400).json({ errors });
        }

        return res.sendStatus(204);
    } catch (error) {
        return res.status(500).json({ message: error.message });
    }
};

const resetPasswordPOSTHandlerJSON = async (req, res) => {
    try {
        let { id, token } = req.params;
        let { password, confirmPassword } = req.body;
        let errors = [];

        if (!mongoose.Types.ObjectId.isValid(id)) {
            errors.push('Reset Password Link is invalid or has expired.');
            return res.status(400).json({ errors });
        }

        const user = await User.findById(id).select('+password');
        const isTokenValid = user && verifyResetToken(user, token);

        if (!isTokenValid) {
            errors.push('Reset Password Link is invalid or has expired.');
        }

        if (errors.length > 0) {
            return res.status(400).json({ errors });
        }

        const passwordErrors = validatePassword(password, confirmPassword);
        if (passwordErrors.length > 0) {
            return res.status(400).json({ errors: passwordErrors });
        }

        user.password = await bcrypt.hash(password, 10);
        await user.save();

        return res.status(200).json({ messages: ['Password has been updated successfully.'] });
    } catch (error) {
        return res.status(500).json({ message: error.message });
    }
};

const createUserHandlerJSON = async (req, res) => {
    try {
        const { name, email, password, confirmPassword } = req.body;
        let userData = {
            name,
            email,
            role: 'user',
            status: 'Activated',
            password,
            confirmPassword
        };

        if (typeof userData.name === 'string') {
            userData.name = userData.name.trim();
        }

        if (typeof userData.email === 'string') {
            userData.email = userData.email.toLowerCase();
        }

        let errors = validateUserFields(userData);
        errors.push(...validatePassword(password, confirmPassword));

        if (errors.length > 0) {
            return res.status(400).json({ errors });
        }

        const existingUser = await User.findOne({ email: userData.email, deleted: null });
        if (existingUser) {
            return res.status(409).json({ errors: [`${userData.email} has already been used before.`] });
        }

        const hashedPassword = await bcrypt.hash(password, 10);
        const user = await User.create({
            name: userData.name,
            email: userData.email,
            password: hashedPassword,
            role: userData.role,
            status: userData.status
        });

        return res.status(201).json({ user: sanitizeUser(user) });
    } catch (error) {
        return res.status(500).json({ message: error.message });
    }
};

const updateUserHandlerJSON = async (req, res) => {
    try {
        const { name, email, password, confirmPassword, role, status, pendingEmail } = req.body;
        const targetUserId = req.user._id.toString();

        if (!mongoose.Types.ObjectId.isValid(targetUserId)) {
            return res.status(400).json({ errors: ['Invalid user id.'] });
        }

        const user = await User.findOne({ _id: targetUserId, deleted: null }).select('+password');
        if (!user) {
            return res.status(404).json({ errors: ['User not found.'] });
        }

        let userData = {
            ...sanitizeUser(user),
            name,
            email,
            role,
            status,
            pendingEmail
        };

        if (typeof userData.name === 'string') {
            userData.name = userData.name.trim();
        }

        if (typeof userData.email === 'string') {
            userData.email = userData.email.toLowerCase();
        }

        let errors = validateUserFields(userData);

        if (email !== undefined && validateEmail(userData.email)) {
            const existingUser = await User.findOne({
                email: userData.email,
                _id: { $ne: targetUserId },
                deleted: null
            });
            if (existingUser) {
                errors.push(`${userData.email} has already been used before.`);
            }
        }

        if (password !== undefined || confirmPassword !== undefined) {
            if ((password || '') !== '' || (confirmPassword || '') !== '') {
                errors.push(...validatePassword(password || '', confirmPassword || ''));
            }
        }

        if (errors.length > 0) {
            return res.status(400).json({ errors });
        }

        let messages = [];

        const updates = {};
        if (name !== undefined) {
            updates.name = userData.name;
        }

        if (email !== undefined) {
            updates.email = userData.email;
            if (user.email !== userData.email) {
                messages.push('Email updated successfully.');
            }
        }

        if (role !== undefined) {
            updates.role = userData.role;
        }

        if (status !== undefined) {
            updates.status = userData.status;
        }

        if (pendingEmail !== undefined) {
            updates.pendingEmail = pendingEmail;
        }

        if ((password || '') !== '') {
            updates.password = await bcrypt.hash(password, 10);
        }

        if (Object.keys(updates).length === 0) {
            messages.push('No modifications made.');
            return res.status(200).json({ messages, user: sanitizeUser(user) });
        }

        Object.assign(user, updates);
        await user.save();

        messages.push('User updated successfully.');

        return res.status(200).json({ messages, user: sanitizeUser(user) });
    } catch (error) {
        return res.status(500).json({ message: error.message });
    }
};

module.exports = {
    loginHandlerJSON,
    getUserDetailsHandlerJSON,
    logoutHandlerJSON,
    forgetPasswordHandlerJSON,
    resetPasswordGETHandlerJSON,
    resetPasswordPOSTHandlerJSON,
    createUserHandlerJSON,
    updateUserHandlerJSON
};
