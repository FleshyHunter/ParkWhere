const webpush = require('web-push');

const { publicKey, privateKey } = webpush.generateVAPIDKeys();

console.log('Add the following values to your .env file:');
console.log(`VITE_WEB_PUSH_PUBLIC_KEY=${publicKey}`);
console.log(`WEB_PUSH_PRIVATE_KEY=${privateKey}`);
console.log('WEB_PUSH_SUBJECT=mailto:your-email@example.com');