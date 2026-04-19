const mongoose = require('mongoose');

mongoose.set('bufferCommands', false);

const dbStatus = {
    state: 'disconnected',
    databaseName: null,
    lastConnectedAt: null,
    lastError: null,
};

let connectPromise = null;

function getDBStatus() {
    return {
        ...dbStatus,
        readyState: mongoose.connection.readyState,
    };
}

const connectDB = async () => {
    if (mongoose.connection.readyState === 1) {
        dbStatus.state = 'connected';
        dbStatus.databaseName = mongoose.connection.name || null;
        return mongoose.connection;
    }

    if (mongoose.connection.readyState === 2 && connectPromise) {
        return connectPromise;
    }
    const connectionString = `${process.env.MONGODB_URI}/${process.env.MONGODB_DBNAME}`;
    console.log(`Attempting to connect to MongoDB at ${connectionString}`);
    dbStatus.state = 'connecting';
    dbStatus.lastError = null;

    try {
        connectPromise = mongoose.connect(connectionString, {
            serverSelectionTimeoutMS: 15000
        });
        await connectPromise;
        dbStatus.state = 'connected';
        dbStatus.databaseName = mongoose.connection.name || null;
        dbStatus.lastConnectedAt = new Date().toISOString();
        console.log('MongoDB connected successfully');
        console.log('Database name:', mongoose.connection.name);
        return mongoose.connection;
    } catch (error) {
        dbStatus.state = 'error';
        dbStatus.lastError = error.message;
        throw error;
    } finally {
        connectPromise = null;
    }
};

module.exports = connectDB;
module.exports.getDBStatus = getDBStatus;
