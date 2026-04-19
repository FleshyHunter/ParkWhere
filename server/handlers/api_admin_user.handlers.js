const bcrypt = require('bcrypt');
const mongoose = require('mongoose');
const { randomInt } = require('crypto');
const User = require('../models/user.models');
const PushSubscription = require('../models/pushSubscription.models');
const {
    DEFAULT_NOTIFICATION_URL,
    createNotificationHistoryEntry,
    updateNotificationHistoryEntry,
    deliverNotificationToSubscription,
} = require('./notificationDelivery.helpers');
const { validateEmail, validateUserFields } = require('../middleware/validate');
const { buildAccountCreationEmail, buildChangeEmailEmail } = require('../middleware/emailBuilder');
const { generateChangeEmailToken } = require('../middleware/token');
const sendEmail = require('../middleware/sendEmail');

function normalizeUserNotificationPayload(payload = {}) {
    const title = typeof payload.title === 'string' ? payload.title.trim() : '';
    const body = typeof payload.body === 'string' ? payload.body.trim() : '';
    const url = typeof payload.url === 'string' && payload.url.trim() ? payload.url.trim() : DEFAULT_NOTIFICATION_URL;
    const tag = typeof payload.tag === 'string' && payload.tag.trim() ? payload.tag.trim() : 'parkwhere-user-notification';
    const category = typeof payload.category === 'string' && payload.category.trim() ? payload.category.trim() : 'admin-user-send';

    return { title, body, url, tag, category };
}

function validateUserNotificationPayload(payload) {
    const errors = [];

    if (!payload.title) {
        errors.push('Notification title is required.');
    }

    if (!payload.body) {
        errors.push('Notification body is required.');
    }

    return errors;
}

async function sendNotificationToSubscription(subscription, userId, payload) {
    const historyEntry = await createNotificationHistoryEntry({
        userId,
        deviceId: subscription.deviceId,
        subscription,
        payload,
        category: payload.category,
        status: 'scheduled',
    });

    try {
        await deliverNotificationToSubscription({
            subscription,
            historyEntry,
            payload,
            removeSubscriptionByEndpoint: async (endpoint) => {
                await PushSubscription.deleteOne({ endpoint });
            },
            expiredMessage: 'Push subscription expired and was removed.',
        });
        await updateNotificationHistoryEntry(historyEntry, {
            status: 'sent',
            sentAt: new Date(),
            errorMessage: null,
        });

        return {
            deviceId: subscription.deviceId,
            endpoint: subscription.endpoint,
            status: 'sent',
            notificationId: String(historyEntry._id),
        };
    } catch (error) {
        await updateNotificationHistoryEntry(historyEntry, {
            status: 'failed',
            errorMessage: error.message,
        });

        return {
            deviceId: subscription.deviceId,
            endpoint: subscription.endpoint,
            status: 'failed',
            notificationId: String(historyEntry._id),
            errorMessage: error.message,
        };
    }
}

function sanitizeUser(userDoc) {
    if (!userDoc) {
        return null;
    }

    const user = userDoc.toObject ? userDoc.toObject() : userDoc;
    const { password, __v, ...safeUser } = user;
    return safeUser;
}

function serializeMappedDevice(subscriptionDoc) {
    if (!subscriptionDoc) {
        return null;
    }

    return {
        id: String(subscriptionDoc._id),
        deviceId: subscriptionDoc.deviceId,
        endpoint: subscriptionDoc.endpoint,
        userAgent: subscriptionDoc.userAgent || null,
        expirationTime: subscriptionDoc.expirationTime || null,
        lastUsedAt: subscriptionDoc.lastUsedAt || null,
        createdAt: subscriptionDoc.createdAt || null,
        updatedAt: subscriptionDoc.updatedAt || null,
    };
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
        const userIds = users.map((user) => String(user._id));

        const deviceCounts = userIds.length > 0
            ? await PushSubscription.aggregate([
                { $match: { userId: { $in: users.map((user) => user._id) } } },
                { $group: { _id: '$userId', count: { $sum: 1 } } },
            ])
            : [];

        const deviceCountMap = new Map(deviceCounts.map((row) => [String(row._id), row.count]));

        return res.status(200).json({
            users: users.map((user) => ({
                ...sanitizeUser(user),
                mappedDevicesCount: deviceCountMap.get(String(user._id)) || 0,
            })),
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

const getUserDevicesHandlerJSON = async (req, res) => {
    try {
        const { id } = req.params;
        if (!mongoose.Types.ObjectId.isValid(id)) {
            return res.status(400).json({ errors: ['Invalid user id.'] });
        }

        const user = await User.findOne({ _id: id, deleted: null });
        if (!user) {
            return res.status(404).json({ errors: ['User not found.'] });
        }

        const devices = await PushSubscription.find({ userId: id }).sort({ lastUsedAt: -1, updatedAt: -1, createdAt: -1 });

        return res.status(200).json({
            user: sanitizeUser(user),
            devices: devices.map(serializeMappedDevice),
        });
    } catch (error) {
        return res.status(500).json({ message: error.message });
    }
};

const deleteUserDeviceHandlerJSON = async (req, res) => {
    try {
        const { id, deviceId } = req.params;
        if (!mongoose.Types.ObjectId.isValid(id)) {
            return res.status(400).json({ errors: ['Invalid user id.'] });
        }

        if (!mongoose.Types.ObjectId.isValid(deviceId)) {
            return res.status(400).json({ errors: ['Invalid mapped device id.'] });
        }

        const user = await User.findOne({ _id: id, deleted: null });
        if (!user) {
            return res.status(404).json({ errors: ['User not found.'] });
        }

        const deletedDevice = await PushSubscription.findOneAndDelete({ _id: deviceId, userId: id });
        if (!deletedDevice) {
            return res.status(404).json({ errors: ['Mapped device not found for this user.'] });
        }

        return res.status(200).json({
            message: 'Mapped device deleted successfully.',
            device: serializeMappedDevice(deletedDevice),
        });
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
        void sendEmail(user.email, 'ParkWhere - Account Creation', accountCreationEmail);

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
            name: name !== undefined ? name : user.name,
            email: email !== undefined ? email : user.email,
            role: role !== undefined ? role : user.role,
            status: status !== undefined ? status : user.status,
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
            void sendEmail(userData.email, 'ParkWhere - Update Email', changeEmailEmail);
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

const sendUserNotificationHandlerJSON = async (req, res) => {
    try {
        const { id } = req.params;
        if (!mongoose.Types.ObjectId.isValid(id)) {
            return res.status(400).json({ errors: ['Invalid user id.'] });
        }

        const user = await User.findOne({ _id: id, deleted: null });
        if (!user) {
            return res.status(404).json({ errors: ['User not found.'] });
        }

        const payload = normalizeUserNotificationPayload(req.body);
        const errors = validateUserNotificationPayload(payload);
        if (errors.length > 0) {
            return res.status(400).json({ errors });
        }

        const subscriptions = await PushSubscription.find({ userId: id }).sort({ updatedAt: -1, createdAt: -1 });
        if (subscriptions.length === 0) {
            return res.status(404).json({ errors: ['No mapped devices were found for this user.'] });
        }

        const results = await Promise.all(subscriptions.map((subscription) => sendNotificationToSubscription(subscription, user._id, payload)));
        const sentCount = results.filter((result) => result.status === 'sent').length;
        const failedCount = results.length - sentCount;

        return res.status(sentCount > 0 ? 200 : 502).json({
            message: sentCount > 0
                ? `Notification sent to ${sentCount} device${sentCount === 1 ? '' : 's'}.`
                : 'Notification could not be delivered to any mapped device.',
            targetUser: sanitizeUser(user),
            summary: {
                totalDevices: results.length,
                sentCount,
                failedCount,
            },
            results,
        });
    } catch (error) {
        return res.status(500).json({ message: error.message });
    }
};

module.exports = {
    getUsersHandlerJSON,
    getUserByIdHandlerJSON,
    getUserDevicesHandlerJSON,
    deleteUserDeviceHandlerJSON,
    createUserHandlerJSON,
    updateUserHandlerJSON,
    deleteUserHandlerJSON,
    sendUserNotificationHandlerJSON,
};
