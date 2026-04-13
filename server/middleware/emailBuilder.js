function buildEmailText(lines = []) {
    return lines.join('\n').trim();
}

function buildAccountCreationEmail({ name, email, password, loginUrl, verifyUrl }) {
    const includePassword = typeof password !== 'undefined';
    const normalizedVerifyUrl = String(verifyUrl || '').trim();

    const lines = [
        `Hello ${name || 'there'},`,
        '',
        'Welcome to Carpark-Kaki. Your account has been created successfully.',
        '',
        'Account details:',
        `- Email: ${email}`,
    ];

    if (includePassword) {
        lines.push(`- Password: ${password}`);
    }

    if (normalizedVerifyUrl) {
        lines.push('');
        lines.push('Please verify your email before using your account:');
        lines.push(normalizedVerifyUrl);
    }

    if (includePassword) {
        lines.push('');
        lines.push('Please sign in and change your password as soon as possible.');
    }

    lines.push('');
    lines.push(`Login URL: ${loginUrl}`);
    lines.push('');
    lines.push('If you did not expect this account, please contact the administrator immediately.');
    lines.push('');
    lines.push('Best regards,');
    lines.push('Carpark-Kaki Team');

    return buildEmailText(lines);
}

function buildResetPasswordEmail({ resetUrl }) {
    return buildEmailText([
        'Hello,',
        '',
        'We received a request to reset your Carpark-Kaki password.',
        '',
        'Use the link below to set a new password:',
        resetUrl,
        '',
        'If you did not request this, you can safely ignore this email.',
        '',
        'Best regards,',
        'Carpark-Kaki Team'
    ]);
}

function buildChangeEmailEmail({ oldEmail, updateUrl }) {
    return buildEmailText([
        'Hello,',
        '',
        `We received a request to update your Carpark-Kaki account of ${oldEmail} to use this email.`,
        '',
        'Use the link below to update your email to this email:',
        updateUrl,
        '',
        'If you did not request this, you can safely ignore this email.',
        '',
        'Best regards,',
        'Carpark-Kaki Team'
    ]);
}

function buildVerifyEmailEmail({ name, verifyUrl }) {
    return buildEmailText([
        `Hello ${name || 'there'},`,
        '',
        'Please verify your Carpark-Kaki email address using the link below:',
        verifyUrl,
        '',
        'If you did not request this, you can safely ignore this email.',
        '',
        'Best regards,',
        'Carpark-Kaki Team'
    ]);
}

module.exports = {
    buildAccountCreationEmail,
    buildResetPasswordEmail,
    buildChangeEmailEmail,
    buildVerifyEmailEmail,
};