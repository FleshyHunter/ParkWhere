const mongoose = require('mongoose');

const connectDB = async () => {
    try {
        await mongoose.connect(`mongodb+srv://${process.env.MONGODB_USERNAME}:${process.env.MONGODB_PASSWORD}@${process.env.MONGODB_CLUSTERNAME}.mongodb.net/${process.env.MONGODB_DBNAME}`);
        console.log('MongoDB connected successfully');
        console.log('Database name:', mongoose.connection.name);
    } catch (err) {
        console.error('MongoDB connection failed:', err.message);
        process.exit(1); // Stop server if DB fails
    }
};

module.exports = connectDB;