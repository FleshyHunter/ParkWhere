const transporter = require('../config/email');

async function sendEmail(to, subject, text) {
    if (!to || !subject || !text) {
        return;
    }

    try {
        const info = await transporter.sendMail({
            from: `"Carpark-Kaki" <${process.env.GMAIL_ADDRESS}>`,
            to,
            subject,
            text,
        });

        console.log('Message sent:', info.messageId || '[jsonTransport]');
    } catch (error) {
        console.error('Failed to send email:', error.message);
    }
}

module.exports = sendEmail;