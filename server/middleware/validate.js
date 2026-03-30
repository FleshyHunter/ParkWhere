const validator = require('validator');

function validateEmail(email) {
    return typeof email === 'string' && validator.isEmail(email);
}

function validateName(name) {
    const errors = [];

    if (typeof name !== 'string' || validator.isEmpty(name.trim())) {
        errors.push('Name is required.');
    }

    return errors;
}

function validateRole(role) {
    const errors = [];
    const validRoles = ['user', 'admin'];

    if (role !== undefined && !validRoles.includes(role)) {
        errors.push('Please select a valid role.');
    }

    return errors;
}

function validateStatus(status) {
    const errors = [];
    const validStatuses = ['Activated', 'Deactivated'];

    if (status !== undefined && !validStatuses.includes(status)) {
        errors.push('Please select a valid status.');
    }

    return errors;
}

function validatePassword(password, confirmPassword, minLength = 8) {
    const errors = [];

    if (typeof password !== 'string' || !validator.isLength(password, { min: minLength })) {
        errors.push(`Password must be at least ${minLength} characters long.`);
    }

    if (password !== confirmPassword) {
        errors.push('Password and confirmPassword do not match.');
    }

    return errors;
}

function validateUserFields(user) {
    const { name, email, role, status } = user;
    const errors = validateName(name);

    if (!validateEmail(email)) {
        errors.push('A valid email is required.');
    }

    errors.push(...validateRole(role));
    errors.push(...validateStatus(status));

    return errors;
}

module.exports = {
    validateEmail,
    validateName,
    validateRole,
    validateStatus,
    validatePassword,
    validateUserFields
};
