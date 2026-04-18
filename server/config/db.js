const mongoose = require('mongoose');

mongoose.set('bufferCommands', false);

const connectDB = async () => {
    // const connectionString = `mongodb+srv://${process.env.MONGODB_USERNAME}:${process.env.MONGODB_PASSWORD}@${process.env.MONGODB_CLUSTERNAME}.mongodb.net/${process.env.MONGODB_DBNAME}`;
    const connectionString = `mongodb://${process.env.MONGODB_USERNAME}:${process.env.MONGODB_PASSWORD}@ac-sduruku-shard-00-00.vqgshjs.mongodb.net:27017,ac-sduruku-shard-00-01.vqgshjs.mongodb.net:27017,ac-sduruku-shard-00-02.vqgshjs.mongodb.net:27017/${process.env.MONGODB_DBNAME}?ssl=true&replicaSet=atlas-73qbfp-shard-0&authSource=admin&appName=CarparkDevCluster`;
    console.log('Attempting to connect to MongoDB');
    await mongoose.connect(connectionString, {
        serverSelectionTimeoutMS: 15000
    });
    console.log('MongoDB connected successfully');
    console.log('Database name:', mongoose.connection.name);
    return mongoose.connection;
};

module.exports = connectDB;
