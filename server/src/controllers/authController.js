const User = require('../models/User');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');

const signToken = (id) => {
    const secret = process.env.JWT_SECRET || 'candlequant_ultra_secure_jwt_secret_aryan_2026';
    return jwt.sign({ id }, secret, { expiresIn: '7d' });
};

exports.register = async (req, res) => {
    try {
        const { username, email, password, clientCode } = req.body;
        if (!username || !email || !password) {
            return res.status(400).json({ success: false, message: 'Username, email, and password are required.' });
        }

        const existing = await User.findOne({ $or: [{ email: email.toLowerCase() }, { username: username.toLowerCase() }] });
        if (existing) {
            return res.status(400).json({ success: false, message: 'User with this email or username already exists.' });
        }

        const salt = await bcrypt.genSalt(10);
        const passwordHash = await bcrypt.hash(password, salt);

        const newUser = await User.create({
            username,
            email,
            passwordHash,
            clientCode: clientCode || 'AP-88291',
            role: 'admin',
        });

        const token = signToken(newUser._id);

        res.status(201).json({
            success: true,
            token,
            user: {
                id: newUser._id,
                username: newUser.username,
                email: newUser.email,
                clientCode: newUser.clientCode,
                accountTier: newUser.accountTier,
                angelConnected: newUser.angelConnected,
            }
        });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
};

exports.login = async (req, res) => {
    try {
        const { loginId, password } = req.body; // loginId can be username or email
        if (!loginId || !password) {
            return res.status(400).json({ success: false, message: 'Please provide credentials.' });
        }

        let user = await User.findOne({
            $or: [{ email: loginId.toLowerCase() }, { username: loginId.toLowerCase() }]
        });

        // If DB has no users or admin is logging in for first time, seed automatically
        if (!user && (loginId === 'aryanvalvi323' || loginId === 'aryan@candlequant.com') && password === 'CandleQuant@2026') {
            await User.seedAdminUser();
            user = await User.findOne({ username: 'aryanvalvi323' });
        }

        if (!user) {
            return res.status(401).json({ success: false, message: 'Invalid credentials.' });
        }

        const isMatch = await user.comparePassword(password);
        if (!isMatch) {
            return res.status(401).json({ success: false, message: 'Invalid credentials.' });
        }

        user.lastLogin = new Date();
        await user.save();

        const token = signToken(user._id);

        res.json({
            success: true,
            token,
            user: {
                id: user._id,
                username: user.username,
                email: user.email,
                clientCode: user.clientCode,
                accountTier: user.accountTier,
                angelConnected: user.angelConnected,
            }
        });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
};

exports.getMe = async (req, res) => {
    try {
        const user = req.user;
        res.json({
            success: true,
            user: {
                id: user._id,
                username: user.username,
                email: user.email,
                clientCode: user.clientCode,
                accountTier: user.accountTier,
                angelConnected: user.angelConnected,
            }
        });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
};

exports.demoAdminLogin = async (req, res) => {
    try {
        let user = await User.findOne({ username: 'aryanvalvi323' });
        if (!user) {
            await User.seedAdminUser();
            user = await User.findOne({ username: 'aryanvalvi323' });
        }

        if (!user) {
            // Fallback object if mongo isn't reached
            const fallbackToken = jwt.sign(
                { id: 'admin_demo_id' }, 
                process.env.JWT_SECRET || 'candlequant_ultra_secure_jwt_secret_aryan_2026', 
                { expiresIn: '7d' }
            );
            return res.json({
                success: true,
                token: fallbackToken,
                user: {
                    id: 'admin_demo_id',
                    username: 'aryanvalvi323',
                    email: 'aryan@candlequant.com',
                    clientCode: 'AP-88291',
                    accountTier: 'Pro Account',
                    angelConnected: true,
                }
            });
        }

        const token = signToken(user._id);
        res.json({
            success: true,
            token,
            user: {
                id: user._id,
                username: user.username,
                email: user.email,
                clientCode: user.clientCode,
                accountTier: user.accountTier,
                angelConnected: user.angelConnected,
            }
        });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
};

