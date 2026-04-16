const bcrypt = require('bcrypt');
const mongoose = require('mongoose');
const { randomInt } = require('crypto');
const User = require('../models/user.models');
const { validateEmail, validateUserFields } = require('../middleware/validate');
const { buildAccountCreationEmail, buildChangeEmailEmail } = require('../middleware/emailBuilder');
const { generateChangeEmailToken } = require('../middleware/token');
const sendEmail = require('../middleware/sendEmail');

function sanitizeUser(userDoc) {
    if (!userDoc) {
        return null;
    }

    const user = userDoc.toObject ? userDoc.toObject() : userDoc;
    const { password, __v, ...safeUser } = user;
    return safeUser;
}

function buildUserFilter(searchQuery = '', roleFilter = '', statusFilter = '') {
    const filter = { deleted: null };

    const normalizedRole = String(roleFilter || '').trim().toLowerCase();
    const normalizedStatus = String(statusFilter || '').trim();
    const trimmedQuery = String(searchQuery || '').trim();

    if (normalizedRole) {
        filter.role = normalizedRole;
    }

    if (normalizedStatus === 'Activated') {
        filter.$and = [{ $or: [{ status: { $exists: false } }, { status: 'Activated' }] }];
    } else if (normalizedStatus === 'Unverified') {
        filter.status = 'Unverified';
    } else if (normalizedStatus === 'Deactivated') {
        filter.status = 'Deactivated';
    }

    if (trimmedQuery) {
        const safeRegex = new RegExp(trimmedQuery.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
        const queryFilter = {
            $or: [{ name: { $regex: safeRegex } }, { email: { $regex: safeRegex } }],
        };

        if (Array.isArray(filter.$and)) {
            filter.$and.push(queryFilter);
        } else {
            filter.$and = [queryFilter];
        }
    }

    return filter;
}

function parsePaginationParams(query) {
    const page = Math.max(Number.parseInt(query?.page, 10) || 1, 1);
    const limit = Math.max(Number.parseInt(query?.limit, 10) || 5, 1);
    return { page, limit, skip: (page - 1) * limit };
}

function generatePassword(length = 8) {
    const charset = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%^&*';
    let password = '';

    for (let i = 0; i < length; i += 1) {
        password += charset[randomInt(0, charset.length)];
    }

    return password;
}

const getUsersHandlerJSON = async (req, res) => {
    try {
        const searchQuery = (req.query.q || '').trim();
        const selectedRole = (req.query.role || '').trim().toLowerCase();
        const selectedStatus = (req.query.status || '').trim();

        const { page, limit } = parsePaginationParams(req.query);
        const listFilter = buildUserFilter(searchQuery, selectedRole, selectedStatus);

        const [totalRecords, total, activated, deactivated, newThisMonth] = await Promise.all([
            User.countDocuments(listFilter),
            User.countDocuments({ deleted: null }),
            User.countDocuments({ deleted: null, $or: [{ status: { $exists: false } }, { status: 'Activated' }] }),
            User.countDocuments({ deleted: null, status: 'Deactivated' }),
            User.countDocuments({
                deleted: null,
                createdAt: {
                    $gte: new Date(new Date().getFullYear(), new Date().getMonth(), 1),
                    $lt: new Date(new Date().getFullYear(), new Date().getMonth() + 1, 1),
                },
            }),
        ]);

        const totalPages = Math.max(Math.ceil(totalRecords / limit), 1);
        const safePage = Math.min(page, totalPages);
        const skip = (safePage - 1) * limit;
        const users = await User.find(listFilter).sort({ createdAt: -1, _id: -1 }).skip(skip).limit(limit);

        return res.status(200).json({
            users: users.map(sanitizeUser),
            stats: { total, activated, deactivated, newThisMonth },
            pagination: {
                page: safePage,
                limit,
                totalPages,
                totalRecords,
                hasPrev: safePage > 1,
                hasNext: safePage < totalPages,
            },
            searchQuery,
            selectedRole,
            selectedStatus,
        });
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
        const { name, email, role, status } = req.body;
        const generatedPassword = generatePassword(8);
        let userData = {
            name,
            email,
            role: role || 'user',
            status: status || 'Activated',
            pendingEmail: null,
        };

        if (typeof userData.name === 'string') {
            userData.name = userData.name.trim();
        }

        if (typeof userData.email === 'string') {
            userData.email = userData.email.toLowerCase();
        }

        let errors = validateUserFields(userData);

        if (errors.length > 0) {
            return res.status(400).json({ errors });
        }

        const existingUser = await User.findOne({ email: userData.email, deleted: null });
        if (existingUser) {
            return res.status(409).json({ errors: [`${userData.email} has already been used before.`] });
        }

        const hashedPassword = await bcrypt.hash(generatedPassword, 10);
        const user = await User.create({
            name: userData.name,
            email: userData.email,
            password: hashedPassword,
            role: userData.role,
            status: userData.status,
            pendingEmail: userData.pendingEmail,
            createdBy: req.user?._id || null,
        });

        const accountCreationEmail = buildAccountCreationEmail({
            name: user.name,
            email: user.email,
            password: generatedPassword,
            loginUrl: `${process.env.FRONT_END_URL}/login`,
        });
        void sendEmail(user.email, 'Carpark-Kaki - Account Creation', accountCreationEmail);

        return res.status(201).json({ user: sanitizeUser(user) });
    } catch (error) {
        return res.status(500).json({ message: error.message });
    }
};

const updateUserHandlerJSON = async (req, res) => {
    try {
        const { id } = req.params;
        const { name, email, role, status } = req.body;
        const isSelfEdit = req.user && req.user._id && req.user._id.toString() === id;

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
            pendingEmail: user.pendingEmail,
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

        if (role !== undefined && !isSelfEdit) {
            updates.role = userData.role;
        }

        if (status !== undefined && !isSelfEdit) {
            updates.status = userData.status;
        }

        if (email !== undefined && user.email !== userData.email) {
            updates.pendingEmail = userData.email;
            updates.email = user.email;

            const token = generateChangeEmailToken({ _id: user._id, pendingEmail: userData.email });
            const changeEmailEmail = buildChangeEmailEmail({
                oldEmail: user.email,
                updateUrl: `${process.env.FRONT_END_URL}/changeemail/${user._id}/${token}`,
            });
            void sendEmail(userData.email, 'Carpark-Kaki - Update Email', changeEmailEmail);
        }

        if (Object.keys(updates).length === 0) {
            return res.status(200).json({ messages: ['No modifications made.'], user: sanitizeUser(user) });
        }

        Object.assign(user, updates);
        user.updatedBy = req.user?._id || null;
        await user.save();

        const messages = [];
        if (email !== undefined && user.email !== userData.email) {
            messages.push('Update email link sent to new email.');
        } else {
            messages.push('User updated successfully.');
        }

        if (isSelfEdit && (role !== undefined || status !== undefined)) {
            messages.push('Your own role and account status cannot be changed from the admin panel.');
        }

        return res.status(200).json({ messages, user: sanitizeUser(user) });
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

        if (req.user && req.user._id && req.user._id.toString() === id) {
            return res.status(400).json({ errors: ['You cannot delete your own account.'] });
        }

        user.deleted = new Date();
        user.deletedBy = req.user?._id || null;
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
