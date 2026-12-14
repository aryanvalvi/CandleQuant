const express = require('express');
const http = require('http');
const app = express();
const server = http.createServer(app);
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '../.env') });
const cors = require('cors');
const cookieParser = require('cookie-parser');
const { connectDB } = require('./config/db');
const User = require('./models/User');

const localWebSocketService = require('./services/localWebSocketService');
const angelWebSocketService = require('./services/angelWebSocketService');

const PORT = parseInt(process.env.PORT, 10) || 5000;

// CORS setup to allow client dev server
app.use(cors({
    origin: process.env.CORS_ORIGIN || 'http://localhost:5173',
    credentials: true,
}));

app.use(cookieParser());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Connect to Database & Start Trading Daemon + WebSockets
connectDB().then(() => {
    User.seedAdminUser();
    // Auto-start Autonomous Trading Daemon
    const daemon = require('./engine/liveTradingDaemon');
    daemon.start();

    // Initialize Local Client WebSocket Hub (/ws/market)
    localWebSocketService.init(server);

    // Initialize Angel One SmartStream WebSocket 2.0
    angelWebSocketService.start();
}).catch(err => {
    console.error('Database connection error in bootstrap:', err.message);
});

// Routes
const authRoutes = require('./routes/authRoutes');
const strategyRoutes = require('./routes/strategyRoutes');
const riskRoutes = require('./routes/riskRoutes');
const dashboardRoutes = require('./routes/dashboardRoutes');
const backtestRoutes = require('./routes/backtestRoutes');
const brokerRoutes = require('./routes/brokerRoutes');
const customStrategyRoutes = require('./routes/customStrategyRoutes');

app.use('/api/auth', authRoutes);
app.use('/api/strategies', strategyRoutes);
app.use('/api/risk', riskRoutes);
app.use('/api/dashboard', dashboardRoutes);
app.use('/api/backtest', backtestRoutes);
app.use('/api/broker', brokerRoutes);
app.use('/api/custom-strategies', customStrategyRoutes);

// Base Health Check
app.get('/api/health', (req, res) => {
    res.json({
        status: 'online',
        service: 'CandleQuant Core Server',
        version: '4.2',
        timestamp: new Date().toISOString()
    });
});

server.listen(PORT, () => {
    console.log(`🚀 CandleQuant Engine Server is running on port ${PORT}`);
});

module.exports = app;
