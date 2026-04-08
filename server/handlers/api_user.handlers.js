const bcrypt = require('bcrypt');
const mongoose = require('mongoose');
const User = require('../models/user.models');
const { validateEmail, validatePassword, validateUserFields } = require('../middleware/validate');
const {
    generateResetToken,
    verifyResetToken,
    generateChangeEmailToken,
    verifyChangeEmailToken,
} = require('../middleware/token');
const {
    buildAccountCreationEmail,
    buildResetPasswordEmail,
    buildChangeEmailEmail,
} = require('../middleware/emailBuilder');
const sendEmail = require('../middleware/sendEmail');

function sanitizeUser(userDoc) {
    if (!userDoc) {
        return null;
    }

    const user = userDoc.toObject ? userDoc.toObject() : userDoc;
    const { password, __v, ...safeUser } = user;
    return safeUser;
}

function resolveUserIdFromRequest(req) {
    if (req.session && req.session.userId) {
        return String(req.session.userId);
    }

    if (req.user && req.user._id) {
        return req.user._id.toString();
    }

    const headerUserId = req.get('x-user-id');
    if (typeof headerUserId === 'string' && headerUserId.trim() !== '') {
        return headerUserId.trim();
    }

    return null;
}

const loginHandlerJSON = async (req, res) => {
    try {
        const { email, password } = req.body;

        if (!validateEmail(email) || typeof password !== 'string' || password.trim().length === 0) {
            return res.status(400).json({ errors: ['Please provide a valid email and password.'] });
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

        if (req.session) {
            req.session.userId = user._id.toString();
            await new Promise((resolve, reject) => {
                req.session.save((err) => {
                    if (err) {
                        reject(err);
                        return;
                    }

                    resolve();
                });
            });
        }

        return res.status(200).json({
            success: true,
            message: `Welcome, ${user.name}!`,
            user: sanitizeUser(user),
        });
    } catch (error) {
        return res.status(500).json({ message: error.message });
    }
};

const getUserDetailsHandlerJSON = async (req, res) => {
    try {
        const userId = resolveUserIdFromRequest(req);
        if (!userId) {
            return res.status(401).json({ message: 'Unauthorized' });
        }

        if (!mongoose.Types.ObjectId.isValid(userId)) {
            return res.status(400).json({ message: 'Invalid user id.' });
        }

        const user = await User.findOne({ _id: userId, deleted: null });
        if (!user) {
            return res.status(404).json({ errors: ['User not found.'] });
        }

        return res.status(200).json({ user: sanitizeUser(user) });
    } catch (error) {
        return res.status(500).json({ message: error.message });
    }
};

const logoutHandlerJSON = async (req, res) => {
    if (req.session) {
        await new Promise((resolve) => {
            req.session.destroy(() => resolve());
        });
    }

    res.clearCookie('connect.sid', { path: '/' });
    return res.status(200).json({ message: 'Logged out successfully' });
};

const forgetPasswordHandlerJSON = async (req, res) => {
    try {
        const { email } = req.body;

        if (!validateEmail(email)) {
            return res.status(400).json({ errors: ['Please input a valid email.'] });
        }

        const normalizedEmail = email.toLowerCase();
        const user = await User.findOne({ email: normalizedEmail, deleted: null }).select('+password');
        let resetToken;
        let resetUrl;

        if (user) {
            resetToken = generateResetToken(user);
            resetUrl = `${process.env.FRONT_END_URL}/resetpassword/${user._id}/${resetToken}`;

            const resetPasswordEmail = buildResetPasswordEmail({ resetUrl });
            void sendEmail(normalizedEmail, 'Carpark-Kaki - Reset Password', resetPasswordEmail);
        }

        return res.status(200).json({
            message: 'If an account associated with the email exists, a reset password link has been generated.',
            resetToken: process.env.NODE_ENV === 'production' ? undefined : resetToken,
        });
    } catch (error) {
        return res.status(500).json({ message: error.message });
    }
};

const resetPasswordGETHandlerJSON = async (req, res) => {
    try {
        const { id, token } = req.params;

        if (!mongoose.Types.ObjectId.isValid(id)) {
            return res.status(400).json({ errors: ['Reset Password Link is invalid or has expired.'] });
        }

        const user = await User.findById(id).select('+password');
        const isTokenValid = user && verifyResetToken(user, token);

        if (!isTokenValid) {
            return res.status(400).json({ errors: ['Reset Password Link is invalid or has expired.'] });
        }

        return res.sendStatus(204);
    } catch (error) {
        return res.status(500).json({ message: error.message });
    }
};

const resetPasswordPOSTHandlerJSON = async (req, res) => {
    try {
        const { id, token } = req.params;
        const { password, confirmPassword } = req.body;

        if (!mongoose.Types.ObjectId.isValid(id)) {
            return res.status(400).json({ errors: ['Reset Password Link is invalid or has expired.'] });
        }

        const user = await User.findById(id).select('+password');
        const isTokenValid = user && verifyResetToken(user, token);

        if (!isTokenValid) {
            return res.status(400).json({ errors: ['Reset Password Link is invalid or has expired.'] });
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
        const userData = {
            name: typeof name === 'string' ? name.trim() : name,
            email: typeof email === 'string' ? email.toLowerCase() : email,
            role: 'user',
            status: 'Activated',
            password,
            confirmPassword,
        };

        const errors = validateUserFields(userData);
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
            status: userData.status,
        });

        const accountCreationEmail = buildAccountCreationEmail({
            name: user.name,
            email: user.email,
            loginUrl: `${process.env.FRONT_END_URL}`,
        });
        void sendEmail(user.email, 'Carpark-Kaki - Account Creation', accountCreationEmail);

        return res.status(201).json({ user: sanitizeUser(user) });
    } catch (error) {
        return res.status(500).json({ message: error.message });
    }
};

const updateUserHandlerJSON = async (req, res) => {
    try {
        const { name, email, password, confirmPassword } = req.body;
        const targetUserId = resolveUserIdFromRequest(req);

        if (!targetUserId) {
            return res.status(401).json({ errors: ['Unauthorized'] });
        }

        if (!mongoose.Types.ObjectId.isValid(targetUserId)) {
            return res.status(400).json({ errors: ['Invalid user id.'] });
        }

        const user = await User.findOne({ _id: targetUserId, deleted: null }).select('+password');
        if (!user) {
            return res.status(404).json({ errors: ['User not found.'] });
        }

        const userData = {
            ...sanitizeUser(user),
            name,
            email,
            role: user.role,
            status: user.status,
            pendingEmail: user.pendingEmail,
        };

        if (typeof userData.name === 'string') {
            userData.name = userData.name.trim();
        }

        if (typeof userData.email === 'string') {
            userData.email = userData.email.toLowerCase();
        }

        const errors = validateUserFields(userData);

        if (email !== undefined && validateEmail(userData.email)) {
            const existingUser = await User.findOne({
                email: userData.email,
                _id: { $ne: targetUserId },
                deleted: null,
            });
            if (existingUser) {
                errors.push(`${userData.email} has already been used before.`);
            }
        }

        if ((password || '') !== '' || (confirmPassword || '') !== '') {
            errors.push(...validatePassword(password || '', confirmPassword || ''));
        }

        if (errors.length > 0) {
            return res.status(400).json({ errors });
        }

        const updates = {};
        const messages = [];

        if (name !== undefined) {
            updates.name = userData.name;
        }

        if ((password || '') !== '') {
            updates.password = await bcrypt.hash(password, 10);
        }

        if (email !== undefined && user.email !== userData.email) {
            updates.pendingEmail = userData.email;
            const token = generateChangeEmailToken({ _id: user._id, pendingEmail: userData.email });
            const changeEmailUrl = `${process.env.FRONT_END_URL}/changeemail/${user._id}/${token}`;

            const changeEmailEmail = buildChangeEmailEmail({
                oldEmail: user.email,
                updateUrl: changeEmailUrl,
            });
            void sendEmail(userData.email, 'Carpark-Kaki - Update Email', changeEmailEmail);

            Object.assign(user, updates);
            await user.save();

            return res.status(200).json({
                messages: ['Change email link has been generated for the new email address.'],
                user: sanitizeUser(user),
            });
        }

        if (Object.keys(updates).length === 0) {
            return res.status(200).json({ messages: ['No modifications made.'], user: sanitizeUser(user) });
        }

        Object.assign(user, updates);
        await user.save();
        messages.push('User updated successfully.');

        return res.status(200).json({ messages, user: sanitizeUser(user) });
    } catch (error) {
        return res.status(500).json({ message: error.message });
    }
};

const changeEmailHandlerJSON = async (req, res) => {
    try {
        const { id, token } = req.params;

        if (!mongoose.Types.ObjectId.isValid(id)) {
            return res.status(404).json({ errors: ['Change Email Link is invalid or has expired.'] });
        }

        const user = await User.findById(id);
        if (!user || !user.pendingEmail) {
            return res.status(404).json({ errors: ['Change Email Link is invalid or has expired.'] });
        }

        const { verificationStatus, pendingEmail } = verifyChangeEmailToken(user, token);
        if (!verificationStatus || pendingEmail !== user.pendingEmail) {
            return res.status(404).json({ errors: ['Change Email Link is invalid or has expired.'] });
        }

        user.email = user.pendingEmail;
        user.pendingEmail = null;
        await user.save();

        return res.status(200).json({ messages: ['Email has been updated successfully.'] });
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
    updateUserHandlerJSON,
    changeEmailHandlerJSON,
};
