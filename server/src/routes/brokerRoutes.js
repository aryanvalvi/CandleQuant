const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/authMiddleware');
const {
    buildPublisherLoginUrl,
    verifyOAuthState,
    saveUserBrokerSession,
    getUserBrokerStatus,
    disconnectUserBroker,
    getUserFunds,
} = require('../services/angelMultiUserService');

function getFrontendUrl() {
    return process.env.CORS_ORIGIN || 'http://localhost:5173';
}

// GET /api/broker/angel/connect — returns the Angel One Publisher OAuth URL for the logged-in user
router.get('/angel/connect', protect, (req, res) => {
    try {
        const userId = String(req.user.id || req.user._id);
        const url = buildPublisherLoginUrl(userId);
        res.json({ success: true, url });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
});

// GET /api/broker/angel/callback — Angel One redirects here with auth_token, feed_token, refresh_token, state
router.get('/angel/callback', async (req, res) => {
    const frontendUrl = getFrontendUrl();
    try {
        const { auth_token: authToken, feed_token: feedToken, refresh_token: refreshToken, state } = req.query;
        if (!authToken || !state) {
            return res.redirect(`${frontendUrl}/?broker=error&reason=missing_tokens`);
        }

        const userId = verifyOAuthState(String(state));
        const saved = await saveUserBrokerSession({
            userId,
            authToken: String(authToken),
            feedToken: feedToken ? String(feedToken) : null,
            refreshToken: refreshToken ? String(refreshToken) : null,
        });

        return res.redirect(`${frontendUrl}/?broker=connected&client=${encodeURIComponent(saved.clientCode)}`);
    } catch (err) {
        return res.redirect(`${frontendUrl}/?broker=error&reason=${encodeURIComponent(err.message)}`);
    }
});

// GET /api/broker/status — returns current user's Angel One connection status (never secrets)
router.get('/status', protect, async (req, res) => {
    try {
        const userId = String(req.user.id || req.user._id);
        const status = await getUserBrokerStatus(userId);
        res.json({ success: true, ...status });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
});

// GET /api/broker/funds — returns current user's Angel One RMS available cash
router.get('/funds', protect, async (req, res) => {
    try {
        const userId = String(req.user.id || req.user._id);
        const funds = await getUserFunds(userId);
        res.json({ success: true, funds });
    } catch (err) {
        const code = err.code === 'BROKER_SESSION_EXPIRED' || err.code === 'BROKER_NOT_CONNECTED' ? 401 : 500;
        res.status(code).json({ success: false, code: err.code, message: err.message });
    }
});

// POST /api/broker/disconnect — deactivates and clears user's encrypted broker tokens
router.post('/disconnect', protect, async (req, res) => {
    try {
        const userId = String(req.user.id || req.user._id);
        await disconnectUserBroker(userId);
        res.json({ success: true, message: 'Angel One account disconnected.' });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
});

module.exports = router;
