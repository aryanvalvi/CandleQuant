const axios = require('axios');
const jwt = require('jsonwebtoken');
const { getPrisma } = require('../config/prisma');
const { encrypt, decrypt } = require('../utils/crypto');

const ANGEL_BASE_URL = 'https://apiconnect.angelone.in';
const PUBLISHER_LOGIN_URL = 'https://smartapi.angelone.in/publisher-login';

// In-memory per-user session cache to avoid DB + decryption on every request
const sessionCache = new Map();

function todayIST() {
    return new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' }); // YYYY-MM-DD
}

function getPublisherApiKey() {
    return process.env.ANGEL_PUBLISHER_API_KEY || process.env.ANGEL_API_KEY || '';
}

function getStateSecret() {
    return process.env.JWT_SECRET || 'candlequant_ultra_secure_jwt_secret_aryan_2026';
}

function buildHeaders(apiKey, jwtToken) {
    return {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'X-UserType': 'USER',
        'X-SourceID': 'WEB',
        'X-ClientLocalIP': '127.0.0.1',
        'X-ClientPublicIP': '106.193.147.98',
        'X-MACAddress': '00:00:00:00:00:00',
        'X-PrivateKey': apiKey,
        ...(jwtToken ? { Authorization: `Bearer ${jwtToken}` } : {}),
    };
}

/**
 * Generates an Angel One Publisher OAuth URL with a short-lived signed state token.
 */
function buildPublisherLoginUrl(userId) {
    const apiKey = getPublisherApiKey();
    if (!apiKey) {
        throw new Error('ANGEL_PUBLISHER_API_KEY (or ANGEL_API_KEY) is not configured in server/.env');
    }
    const state = jwt.sign({ userId: String(userId), purpose: 'angel_oauth' }, getStateSecret(), {
        expiresIn: '10m',
    });
    return `${PUBLISHER_LOGIN_URL}?api_key=${encodeURIComponent(apiKey)}&state=${encodeURIComponent(state)}`;
}

function verifyOAuthState(stateToken) {
    const decoded = jwt.verify(stateToken, getStateSecret());
    if (!decoded?.userId || decoded.purpose !== 'angel_oauth') {
        throw new Error('Invalid OAuth state token');
    }
    return String(decoded.userId);
}

/**
 * Fetches the Angel One user profile using a freshly issued auth_token.
 */
async function fetchUserProfileWithToken(authToken, apiKey = getPublisherApiKey()) {
    const { data } = await axios.get(`${ANGEL_BASE_URL}/rest/secure/angelbroking/user/v1/getProfile`, {
        headers: buildHeaders(apiKey, authToken),
        timeout: 8000,
    });
    if (!data?.status || !data?.data) {
        throw new Error(data?.message || 'Failed to fetch Angel One user profile');
    }
    return data.data;
}

/**
 * Saves encrypted OAuth tokens for a user in PostgreSQL (BrokerAccount).
 */
async function saveUserBrokerSession({ userId, authToken, feedToken, refreshToken }) {
    const apiKey = getPublisherApiKey();
    const profile = await fetchUserProfileWithToken(authToken, apiKey);
    const clientCode = profile.clientcode || profile.clientCode || 'UNKNOWN';
    const accountName = profile.name || clientCode;
    const tokenDate = todayIST();

    const prisma = getPrisma();
    const account = await prisma.brokerAccount.upsert({
        where: { userId: String(userId) },
        create: {
            userId: String(userId),
            broker: 'ANGEL_ONE',
            clientCode,
            accountName,
            encryptedJwt: encrypt(authToken),
            encryptedFeed: feedToken ? encrypt(feedToken) : null,
            encryptedRefresh: refreshToken ? encrypt(refreshToken) : null,
            tokenDate,
            isActive: true,
            lastError: null,
        },
        update: {
            clientCode,
            accountName,
            encryptedJwt: encrypt(authToken),
            encryptedFeed: feedToken ? encrypt(feedToken) : null,
            encryptedRefresh: refreshToken ? encrypt(refreshToken) : null,
            tokenDate,
            isActive: true,
            lastError: null,
        },
    });

    sessionCache.set(String(userId), {
        clientCode,
        accountName,
        jwtToken: authToken,
        feedToken: feedToken || null,
        apiKey,
        tokenDate,
    });

    return { clientCode, accountName, tokenDate, id: account.id };
}

/**
 * Returns an active, today-valid Angel One session for the given user.
 */
async function getUserAngelSession(userId) {
    const key = String(userId);
    const today = todayIST();
    const cached = sessionCache.get(key);
    if (cached && cached.tokenDate === today) {
        return cached;
    }

    const prisma = getPrisma();
    const account = await prisma.brokerAccount.findUnique({ where: { userId: key } });
    if (!account || !account.isActive) {
        const err = new Error('No active Angel One account connected.');
        err.code = 'BROKER_NOT_CONNECTED';
        throw err;
    }

    if (account.tokenDate !== today) {
        const err = new Error('Angel One daily session expired at midnight. Please reconnect.');
        err.code = 'BROKER_SESSION_EXPIRED';
        throw err;
    }

    const session = {
        clientCode: account.clientCode,
        accountName: account.accountName,
        jwtToken: decrypt(account.encryptedJwt),
        feedToken: account.encryptedFeed ? decrypt(account.encryptedFeed) : null,
        apiKey: getPublisherApiKey(),
        tokenDate: account.tokenDate,
    };

    sessionCache.set(key, session);
    return session;
}

async function getUserBrokerStatus(userId) {
    const prisma = getPrisma();
    const account = await prisma.brokerAccount.findUnique({
        where: { userId: String(userId) },
        select: {
            clientCode: true,
            accountName: true,
            tokenDate: true,
            isActive: true,
            lastError: true,
            updatedAt: true,
        },
    });

    if (!account || !account.isActive) {
        return { connected: false, expired: false };
    }

    const expired = account.tokenDate !== todayIST();
    return {
        connected: !expired,
        expired,
        clientCode: account.clientCode,
        accountName: account.accountName,
        tokenDate: account.tokenDate,
        lastError: account.lastError,
        updatedAt: account.updatedAt,
    };
}

async function disconnectUserBroker(userId) {
    const key = String(userId);
    sessionCache.delete(key);
    const prisma = getPrisma();
    await prisma.brokerAccount.updateMany({
        where: { userId: key },
        data: { isActive: false, encryptedJwt: '', encryptedFeed: null, encryptedRefresh: null },
    });
}

async function getUserFunds(userId) {
    const session = await getUserAngelSession(userId);
    const { data } = await axios.get(`${ANGEL_BASE_URL}/rest/secure/angelbroking/user/v1/getRMS`, {
        headers: buildHeaders(session.apiKey, session.jwtToken),
        timeout: 8000,
    });
    if (!data?.status) throw new Error(data?.message || 'Failed to fetch RMS funds');
    return data.data;
}

async function getUserPositions(userId) {
    const session = await getUserAngelSession(userId);
    const { data } = await axios.get(`${ANGEL_BASE_URL}/rest/secure/angelbroking/order/v1/getPosition`, {
        headers: buildHeaders(session.apiKey, session.jwtToken),
        timeout: 8000,
    });
    if (!data?.status) throw new Error(data?.message || 'Failed to fetch positions');
    return data.data || [];
}

async function placeUserOrder(userId, orderParams) {
    const session = await getUserAngelSession(userId);
    const payload = {
        variety: 'NORMAL',
        exchange: 'NFO',
        ordertype: 'MARKET',
        producttype: 'INTRADAY',
        duration: 'DAY',
        price: '0',
        squareoff: '0',
        stoploss: '0',
        ...orderParams,
    };
    const { data } = await axios.post(`${ANGEL_BASE_URL}/rest/secure/angelbroking/order/v1/placeOrder`, payload, {
        headers: buildHeaders(session.apiKey, session.jwtToken),
        timeout: 8000,
    });
    if (!data?.status || !data?.data?.orderid) {
        throw new Error(data?.message || 'Angel One rejected order');
    }
    return data.data;
}

module.exports = {
    todayIST,
    buildPublisherLoginUrl,
    verifyOAuthState,
    fetchUserProfileWithToken,
    saveUserBrokerSession,
    getUserAngelSession,
    getUserBrokerStatus,
    disconnectUserBroker,
    getUserFunds,
    getUserPositions,
    placeUserOrder,
};
