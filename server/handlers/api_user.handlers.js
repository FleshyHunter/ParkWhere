const bcrypt = require('bcrypt');
const mongoose = require('mongoose');
const User = require('../models/user.models');
const { validateEmail, validatePassword, validateUserFields } = require('../middleware/validate');
const {
    generateAuthToken,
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

function buildAuthCookieOptions() {
    return {
        httpOnly: true,
        sameSite: 'lax',
        secure: process.env.NODE_ENV === 'production',
        maxAge: 7 * 24 * 60 * 60 * 1000,
    };
}

function buildUserResponse(userDoc) {
    if (!userDoc) {
        return null;
    }

    return {
        id: userDoc._id,
        name: userDoc.name,
        email: userDoc.email,
        role: userDoc.role,
        status: userDoc.status,
        pendingEmail: userDoc.pendingEmail || null,
    };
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

        const token = generateAuthToken(user);

        res.cookie('authToken', token, buildAuthCookieOptions());

        return res.status(200).json({
            message: `Welcome, ${user.name}!`,
            token
        });
    } catch (error) {
        return res.status(500).json({ message: error.message });
    }
};

const getUserDetailsHandlerJSON = async (req, res) => {
    try {
        if (!req.user) {
            return res.status(401).json({ message: 'Unauthorized' });
        }

        const user = await User.findOne({ _id: req.user._id, deleted: null });
        if (!user) {
            return res.status(404).json({ errors: ['User not found.'] });
        }

        return res.status(200).json({ user: buildUserResponse(user) });
    } catch (error) {
        return res.status(500).json({ message: error.message });
    }
};

const logoutHandlerJSON = async (req, res) => {
    res.clearCookie('authToken', {
        httpOnly: true,
        sameSite: 'lax',
        secure: process.env.NODE_ENV === 'production',
    });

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
            status: 'Unverified',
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

        // Generate verification token and URL
        const verifyEmailToken = generateVerifyEmailToken(user);
        const verifyUrl = `${process.env.FRONT_END_URL}/verifyemail/${user._id}/${verifyEmailToken}`;

        const accountCreationEmail = buildAccountCreationEmail({
            name: user.name,
            email: user.email,
            loginUrl: `${process.env.FRONT_END_URL}`,
            verifyUrl
        });
        void sendEmail(user.email, 'Carpark-Kaki - Account Creation', accountCreationEmail);

        return res.status(201).json({ user: buildUserResponse(user) });
    } catch (error) {
        return res.status(500).json({ message: error.message });
    }
};

const updateUserHandlerJSON = async (req, res) => {
    try {
        const { name, email, password, confirmPassword } = req.body;

        if (!req.user) {
            return res.status(401).json({ errors: ['Unauthorized'] });
        }

        const targetUserId = req.user._id.toString();

        if (!mongoose.Types.ObjectId.isValid(targetUserId)) {
            return res.status(400).json({ errors: ['Invalid user id.'] });
        }

        const user = await User.findOne({ _id: targetUserId, deleted: null }).select('+password');
        if (!user) {
            return res.status(404).json({ errors: ['User not found.'] });
        }

        const userData = {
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
            // Initiate email change with verification
            userData.pendingEmail = userData.email;
            userData.email = user.email;
            const token = generateChangeEmailToken({ ...user.toObject(), pendingEmail: userData.pendingEmail });
            const changeEmailEmail = buildChangeEmailEmail({
                oldEmail: user.email,
                updateUrl: `${process.env.FRONT_END_URL}/changeemail/${user._id}/${token}`
            });
            void sendEmail(userData.pendingEmail, 'Carpark-Kaki - Update Email', changeEmailEmail);
            messages.push('Update email link sent to new email.');
        }
            // Email verification handler
            const verifyEmailHandlerJSON = async (req, res) => {
                try {
                    const { id, token } = req.params;
                    const user = await User.findById(id);
                    if (!user) {
                        return res.status(404).json({ errors: ['Verify Email Link is invalid or has expired.'] });
                    }
                    const verificationStatus = verifyVerifyEmailToken(user, token);
                    if (!verificationStatus) {
                        return res.status(404).json({ errors: ['Verify Email Link is invalid or has expired.'] });
                    }
                    if (String(user.status || '') === 'Activated') {
                        return res.status(200).json({ messages: ['Email is already verified.'] });
                    }
                    user.status = 'Activated';
                    await user.save();
                    return res.status(200).json({ messages: ['Email has been verified successfully.'] });
                } catch (error) {
                    return res.status(500).json({ messages: [error.message] });
                }
            };

            // Resend verification email handler
            const resendVerifyEmailHandlerJSON = async (req, res) => {
                try {
                    if (!req.user) {
                        return res.status(401).json({ message: 'Unauthorized' });
                    }
                    const user = await User.findById(req.user._id);
                    if (!user) {
                        return res.status(404).json({ message: 'User not found.' });
                    }
                    if (String(user.status || '') === 'Activated') {
                        return res.status(400).json({ errors: ['Account is already verified.'] });
                    }
                    const verifyEmailToken = generateVerifyEmailToken(user);
                    const verifyUrl = `${process.env.FRONT_END_URL}/verifyemail/${user._id}/${verifyEmailToken}`;
                    const verifyEmailEmail = buildVerifyEmailEmail({
                        name: user.name,
                        verifyUrl
                    });
                    void sendEmail(user.email, 'Carpark-Kaki - Verify Email', verifyEmailEmail);
                    return res.status(200).json({
                        messages: ['Verification email has been sent to your email address.']
                    });
                } catch (error) {
                    return res.status(500).json({ messages: [error.message] });
                }
            };

            // Confirm email change handler
            const changeEmailHandlerJSON = async (req, res) => {
                try {
                    const { id, token } = req.params;
                    const user = await User.findById(id);
                    if (!user || !user.pendingEmail) {
                        return res.status(404).json({ errors: ['Change Email Link is invalid or has expired.'] });
                    }
                    const { verificationStatus, pendingEmail } = verifyChangeEmailToken(user, token);
                    if (!verificationStatus || pendingEmail !== user.pendingEmail) {
                        return res.status(404).json({ errors: ['Change Email Link is invalid or has expired.'] });
                    }
                    user.email = user.pendingEmail;
                    user.pendingEmail = undefined;
                    await user.save();
                    return res.status(200).json({ messages: ['Email has been updated successfully.'] });
                } catch (error) {
                    return res.status(500).json({ messages: [error.message] });
                }
            };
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
                user: buildUserResponse(user),
            });
        }

        if (Object.keys(updates).length === 0) {
            return res.status(200).json({ messages: ['No modifications made.'], user: buildUserResponse(user) });
        }

        Object.assign(user, updates);
        await user.save();
        messages.push('User updated successfully.');

        return res.status(200).json({ messages, user: buildUserResponse(user) });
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
