const mongoose = require('mongoose');

let isConnected = false;

async function connectDB() {
    if (isConnected) {
        return;
    }

    const uri = process.env.MONGODB_URI;
    if (!uri) {
        console.warn('⚠️ MONGODB_URI is not set in environment. Skipping database connection.');
        return;
    }

    try {
        mongoose.set('strictQuery', false);
        const conn = await mongoose.connect(uri, {
            serverSelectionTimeoutMS: 8000,
            socketTimeoutMS: 45000,
        });
        isConnected = true;
        console.log(`✅ MongoDB Connected successfully to: ${conn.connection.host}`);
    } catch (error) {
        console.error(`❌ MongoDB connection error: ${error.message}`);
        // Allow app to continue even if network/db temporarily fails
    }
}

module.exports = { connectDB };

