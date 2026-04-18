const webpush = require('web-push');

let configured = false;

function normalizeEnvValue(value) {
    return String(value || '').trim();
}

function configureWebPush() {
    const publicKey = normalizeEnvValue(process.env.VITE_WEB_PUSH_PUBLIC_KEY);
    const privateKey = normalizeEnvValue(process.env.WEB_PUSH_PRIVATE_KEY);
    const subject = normalizeEnvValue(process.env.WEB_PUSH_SUBJECT) || 'mailto:admin@example.com';

    if (!publicKey || !privateKey) {
        configured = false;
        return {
            configured,
            publicKey,
            subject,
        };
    }

    webpush.setVapidDetails(subject, publicKey, privateKey);
    configured = true;

    return {
        configured,
        publicKey,
        subject,
    };
}

module.exports = {
    webpush,
    configureWebPush,
};