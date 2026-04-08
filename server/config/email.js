const nodemailer = require('nodemailer');

const smtpUser = process.env.GMAIL_ADDRESS || process.env.EMAIL_ADDRESS || '';
const rawSmtpPassword = process.env.GMAIL_PASSWORD || process.env.EMAIL_PASSWORD || '';
const smtpPassword = rawSmtpPassword.replace(/\s+/g, '');

const hasGmailCredentials = Boolean(smtpUser && smtpPassword);

const transporter = hasGmailCredentials
    ? nodemailer.createTransport({
        service: 'gmail',
        auth: {
            user: smtpUser,
            pass: smtpPassword,
        },
    })
    : nodemailer.createTransport({ jsonTransport: true });

if (!hasGmailCredentials) {
    console.warn('Email transport is running in jsonTransport mode because Gmail credentials are missing.');
}

module.exports = transporter;