const mongoose = require('mongoose');

const userSchema = new mongoose.Schema({
    name: { type: String, required: true },
    email: { type: String, required: true, unique: true },
    password: { type: String, required: true, select: false },
    role: { type: String, required: true, default: 'user' },
    status: { type: String, enum: ['Activated', 'Deactivated'], default: 'Activated' },
    pendingEmail: { type: String, default: null },
    deleted: { type: Date, default: null },
    passwordResetTokenHash: { type: String, default: null, select: false },
    passwordResetExpires: { type: Date, default: null, select: false }
}, { timestamps: true });

const User = mongoose.model('User', userSchema);

module.exports = User;