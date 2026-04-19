const mongoose = require('mongoose');

const userSchema = new mongoose.Schema({
    name: { type: String, required: true },
    email: { type: String, required: true, unique: true },
    password: { type: String, required: true, select: false },
    role: { type: String, required: true, default: 'user' },
    status: { type: String, enum: ['Activated', 'Unverified', 'Deactivated'], default: 'Unverified' },
    companyName: { type: String, default: null },
    companyDescription: { type: String, default: null },
    pendingEmail: { type: String, default: null },
    deleted: { type: Date, default: null },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    deletedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null }
}, { timestamps: true });

const User = mongoose.model('User', userSchema);

module.exports = User;