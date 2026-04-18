const validator = require('validator');

const REVIEW_TAGS = [
    'Well-lit',
    'Tight Parking',
    'EV Charging',
    'Family-Friendly',
    'Sheltered',
    'Clean',
    'Spacious',
    'Affordable',
    'Killer Kerbs',
    'Narrow Entrance'
];
const MAX_TAGS_PER_REVIEW = 5;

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
    const validRoles = ['user', 'admin', 'business'];

    if (role !== undefined && !validRoles.includes(role)) {
        errors.push('Please select a valid role.');
    }

    return errors;
}

function validateStatus(status) {
    const errors = [];
    const validStatuses = ['Activated', 'Unverified', 'Deactivated'];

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

function validateTags(tags) {
    const errors = [];

    if (tags === undefined || tags === null) {
        return errors;
    }

    if (!Array.isArray(tags)) {
        errors.push('Tags must be an array.');
        return errors;
    }

    if (tags.length > MAX_TAGS_PER_REVIEW) {
        errors.push(`You can select at most ${MAX_TAGS_PER_REVIEW} tags.`);
    }

    const seen = new Set();
    for (const tag of tags) {
        if (typeof tag !== 'string' || !REVIEW_TAGS.includes(tag)) {
            errors.push(`"${tag}" is not a valid tag.`);
        } else if (seen.has(tag)) {
            errors.push(`Tag "${tag}" is duplicated.`);
        } else {
            seen.add(tag);
        }
    }

    return errors;
}

function validateReviewFields(review) {
    const errors = [];
    const { carparkId, carparkSource, rating, body, title, tags } = review;

    if (typeof carparkId !== 'string' || validator.isEmpty((carparkId || '').trim())) {
        errors.push('A carparkId is required.');
    }

    const validSources = ['LTA', 'URA'];
    if (!validSources.includes(carparkSource)) {
        errors.push('carparkSource must be either "LTA" or "URA".');
    }

    const numericRating = Number(rating);
    if (!Number.isFinite(numericRating) || numericRating < 1 || numericRating > 5 || !Number.isInteger(numericRating)) {
        errors.push('Rating must be an integer between 1 and 5.');
    }

    if (typeof body !== 'string' || validator.isEmpty(body.trim())) {
        errors.push('Review body is required.');
    } else if (body.trim().length > 2000) {
        errors.push('Review body must be at most 2000 characters.');
    }

    if (title !== undefined && title !== null && typeof title === 'string' && title.length > 200) {
        errors.push('Review title must be at most 200 characters.');
    }

    errors.push(...validateTags(tags));

    return errors;
}

module.exports = {
    validateEmail,
    validateName,
    validateRole,
    validateStatus,
    validatePassword,
    validateUserFields,
    validateReviewFields,
    validateTags,
    REVIEW_TAGS,
    MAX_TAGS_PER_REVIEW
};
