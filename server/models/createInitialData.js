const bcrypt = require('bcrypt');
const User = require('./user.models');

async function ensureMockAdminAccount() {
    const mockAdminName = ('Admin').trim();
    const mockAdminEmail = ('admin@gmail.com').trim().toLowerCase();
    const mockAdminPassword = 'admin123';

    const existingUser = await User.findOne({ email: mockAdminEmail }).select('+password');

    if (existingUser) {
        let hasChanges = false;

        if (!existingUser.name) {
            existingUser.name = mockAdminName;
            hasChanges = true;
        }

        if (existingUser.role !== 'admin') {
            existingUser.role = 'admin';
            hasChanges = true;
        }

        if (existingUser.status !== 'Activated') {
            existingUser.status = 'Activated';
            hasChanges = true;
        }

        if (existingUser.deleted !== null) {
            existingUser.deleted = null;
            existingUser.deletedBy = null;
            hasChanges = true;
        }

        if (hasChanges) {
            await existingUser.save();
            console.log(`Mock admin account ensured and updated: ${mockAdminEmail}`);
        } else {
            console.log(`Mock admin account already exists: ${mockAdminEmail}`);
        }

        return;
    }

    const hashedPassword = await bcrypt.hash(mockAdminPassword, 10);
    await User.create({
        name: mockAdminName,
        email: mockAdminEmail,
        password: hashedPassword,
        role: 'admin',
        status: 'Activated',
        pendingEmail: null,
        deleted: null,
    });

    console.log(`Mock admin account created: ${mockAdminEmail}`);
}

module.exports = {
    ensureMockAdminAccount,
};
