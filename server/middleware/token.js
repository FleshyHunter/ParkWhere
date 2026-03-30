const jwt = require('jsonwebtoken');

const generateResetToken = (user) => {
    const secret = process.env.JWT_SECRET + user._id;
    const payload = {
        id: user._id,
        email: user.email,
    };

    return jwt.sign(payload, secret, { expiresIn: '15m' });
};

const verifyResetToken = (user, token) => {
    const secret = process.env.JWT_SECRET + user._id;
    let verificationStatus = false;

    try {
        jwt.verify(token, secret);
        verificationStatus = true;
    } catch (tokenError) {
        switch (tokenError.name) {
            case 'TokenExpiredError':
            case 'JsonWebTokenError':
            case 'NotBeforeError':
            default:
                console.error(tokenError);
        }
    }

    return verificationStatus;
};

module.exports = { generateResetToken, verifyResetToken };
