function buildAccountCreationEmail({ name, email, password, loginUrl }) {
    return `
Hello ${name || 'there'},

Welcome to Carpark-Kaki. Your account has been created successfully.

Account details:
- Email: ${email}
${typeof password !== 'undefined' ? `- Password: ${password}` : ''}

Please sign in and change your password as soon as possible.

Login URL: ${loginUrl}

If you did not expect this account, please contact the administrator immediately.

Best regards,
Carpark-Kaki Team
    `;
}

function buildResetPasswordEmail({ resetUrl }) {
    return `
Hello,

We received a request to reset your Carpark-Kaki password.

Use the link below to set a new password:
${resetUrl}

If you did not request this, you can safely ignore this email.

Best regards,
Carpark-Kaki Team
    `;
}

function buildChangeEmailEmail({ oldEmail, updateUrl }) {
    return `
Hello,

We received a request to update your Carpark-Kaki account of ${oldEmail} to use this email.

Use the link below to update your email to this email:
${updateUrl}

If you did not request this, you can safely ignore this email.

Best regards,
Carpark-Kaki Team
    `;
}

module.exports = {
    buildAccountCreationEmail,
    buildResetPasswordEmail,
    buildChangeEmailEmail,
};