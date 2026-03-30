const bcrypt = require('bcrypt');
const mongoose = require('mongoose');
const User = require('../models/user.models');
const { validateEmail, validatePassword, validateUserFields } = require('../middleware/validate');

function sanitizeUser(userDoc) {
    if (!userDoc) {
        return null;
    }

    const user = userDoc.toObject ? userDoc.toObject() : userDoc;
    const { password, passwordResetTokenHash, passwordResetExpires, __v, ...safeUser } = user;
    return safeUser;
}

const getUsersHandlerJSON = async (req, res) => {
    try {
        const users = await User.find({ deleted: null }).sort({ createdAt: -1, _id: -1 });
        return res.status(200).json({ users: users.map(sanitizeUser) });
    } catch (error) {
        return res.status(500).json({ message: error.message });
    }
};

const getUserByIdHandlerJSON = async (req, res) => {
    try {
        const { id } = req.params;
        if (!mongoose.Types.ObjectId.isValid(id)) {
            return res.status(400).json({ errors: ['Invalid user id.'] });
        }

        const user = await User.findOne({ _id: id, deleted: null });
        if (!user) {
            return res.status(404).json({ errors: ['User not found.'] });
        }

        return res.status(200).json({ user: sanitizeUser(user) });
    } catch (error) {
        return res.status(500).json({ message: error.message });
    }
};

const createUserHandlerJSON = async (req, res) => {
    try {
        const { name, email, password, confirmPassword, role, status, pendingEmail } = req.body;
        let userData = {
            name,
            email,
            role: role || 'user',
            status: status || 'Activated',
            pendingEmail: pendingEmail || null,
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
            status: userData.status,
            pendingEmail: userData.pendingEmail
        });

        return res.status(201).json({ user: sanitizeUser(user) });
    } catch (error) {
        return res.status(500).json({ message: error.message });
    }
};

const updateUserHandlerJSON = async (req, res) => {
    try {
        const { id } = req.params;
        const { name, email, password, confirmPassword, role, status, pendingEmail } = req.body;

        if (!mongoose.Types.ObjectId.isValid(id)) {
            return res.status(400).json({ errors: ['Invalid user id.'] });
        }

        const user = await User.findOne({ _id: id, deleted: null }).select('+password');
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
                _id: { $ne: id },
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

        const updates = {};
        if (name !== undefined) {
            updates.name = userData.name;
        }

        if (email !== undefined) {
            updates.email = userData.email;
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
            return res.status(200).json({ messages: ['No modifications made.'], user: sanitizeUser(user) });
        }

        Object.assign(user, updates);
        await user.save();

        return res.status(200).json({ messages: ['User updated successfully.'], user: sanitizeUser(user) });
    } catch (error) {
        return res.status(500).json({ message: error.message });
    }
};

const deleteUserHandlerJSON = async (req, res) => {
    try {
        const { id } = req.params;
        if (!mongoose.Types.ObjectId.isValid(id)) {
            return res.status(400).json({ errors: ['Invalid user id.'] });
        }

        const user = await User.findOne({ _id: id, deleted: null });
        if (!user) {
            return res.status(404).json({ errors: ['User not found.'] });
        }

        user.deleted = new Date();
        await user.save();

        return res.status(200).json({ messages: ['User deleted successfully.'] });
    } catch (error) {
        return res.status(500).json({ message: error.message });
    }
};

module.exports = {
    getUsersHandlerJSON,
    getUserByIdHandlerJSON,
    createUserHandlerJSON,
    updateUserHandlerJSON,
    deleteUserHandlerJSON
};
