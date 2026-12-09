const path = require('path');
const fs = require('fs');
require('dotenv').config({ path: path.resolve(__dirname, '../../.env') });
const axios = require('axios');
const { generateSync } = require('otplib');

const SMARTAPI_BASE_URL = 'https://apiconnect.angelone.in';
const SESSION_FILE = path.resolve(__dirname, '../../data/.session.json');

// Token mappings for Indian Indices on Angel One NSE
const INDEX_TOKENS = {
    NIFTY: { token: '99926000', exchange: 'NSE', name: 'Nifty 50' },
    BANKNIFTY: { token: '99926009', exchange: 'NSE', name: 'Nifty Bank' },
    FINNIFTY: { token: '99926037', exchange: 'NSE', name: 'Nifty Fin Service' }
};

class AngelService {
    constructor() {
        this.apiKey = process.env.ANGEL_API_KEY || '';
        this.clientCode = process.env.ANGEL_CLIENT_CODE || '';
        this.pin = process.env.ANGEL_PIN || '';
        this.totpSecret = process.env.ANGEL_TOTP_SECRET || '';

        this.jwtToken = null;
        this.refreshToken = null;
        this.feedToken = null;
        this.lastLoginTime = null;
        this.lastRequestTime = 0;
        this.throttlePromise = Promise.resolve();
        this.clockOffsetMs = 0;
        this.loginPromise = null;
        this.lastFailedLoginTime = 0;

        this.loadSession();
    }

    async throttle() {
        this.throttlePromise = this.throttlePromise.then(async () => {
            const now = Date.now();
            const elapsed = now - this.lastRequestTime;
            if (elapsed < 1800) {
                await new Promise(r => setTimeout(r, 1800 - elapsed));
            }
            this.lastRequestTime = Date.now();
        });
        await this.throttlePromise;
    }

    loadSession() {
        try {
            if (fs.existsSync(SESSION_FILE)) {
                const session = JSON.parse(fs.readFileSync(SESSION_FILE, 'utf-8'));
                if (session && session.jwtToken && (Date.now() - session.lastLoginTime < 18 * 60 * 60 * 1000)) {
                    this.jwtToken = session.jwtToken;
                    this.refreshToken = session.refreshToken;
                    this.feedToken = session.feedToken;
                    this.lastLoginTime = session.lastLoginTime;
                    console.log('[AngelService] Reusing active session token.');
                }
            }
        } catch (e) { }
    }

    saveSession() {
        try {
            const dataDir = path.dirname(SESSION_FILE);
            if (!fs.existsSync(dataDir)) {
                fs.mkdirSync(dataDir, { recursive: true });
            }
            fs.writeFileSync(SESSION_FILE, JSON.stringify({
                jwtToken: this.jwtToken,
                refreshToken: this.refreshToken,
                feedToken: this.feedToken,
                lastLoginTime: this.lastLoginTime
            }), 'utf-8');
        } catch (e) { }
    }

    /**
     * Sync local clock skew against remote HTTP Date header (prevents TOTP failures when PC clock is skewed)
     */
    syncClockFromHeaders(headers) {
        if (headers && headers.date) {
            const serverMs = new Date(headers.date).getTime();
            if (!isNaN(serverMs)) {
                this.clockOffsetMs = serverMs - Date.now();
            }
        }
    }

    async syncClockWithNetwork() {
        try {
            const res = await axios.head('https://www.google.com', { timeout: 3000 });
            this.syncClockFromHeaders(res.headers);
        } catch (e) { }
    }

    /**
     * Generate 6-digit TOTP from secret using clock-skew-compensated epoch
     */
    generateTOTP() {
        if (!this.totpSecret) {
            throw new Error('ANGEL_TOTP_SECRET is not configured in .env');
        }
        const syncedEpochSec = Math.floor((Date.now() + this.clockOffsetMs) / 1000);
        return generateSync({ secret: this.totpSecret, epoch: syncedEpochSec });
    }

    /**
     * Authenticate with Angel One SmartAPI using ClientCode + MPIN + TOTP
     * Uses a singleton mutex promise to prevent concurrent login bursts / 403 rate limits.
     */
    async login() {
            if (this.loginPromise) {
                return this.loginPromise;
            }

            // Prevent hammering login endpoint if it recently failed (20s cooldown)
            if (this.lastFailedLoginTime && (Date.now() - this.lastFailedLoginTime < 20000)) {
                return { success: false, message: 'Login in rate-limit cooldown' };
            }

            this.loginPromise = this._executeLogin().finally(() => {
                this.loginPromise = null;
            });

            return this.loginPromise;
        }

    async _executeLogin(retryCount = 0) {
            this.apiKey = process.env.ANGEL_API_KEY || this.apiKey;
            this.clientCode = process.env.ANGEL_CLIENT_CODE || this.clientCode;
            this.pin = process.env.ANGEL_PIN || this.pin;
            this.totpSecret = process.env.ANGEL_TOTP_SECRET || this.totpSecret;

            if (!this.apiKey || !this.clientCode || !this.pin || !this.totpSecret) {
                console.warn('[AngelService] Missing credentials in .env (ANGEL_CLIENT_CODE, ANGEL_PIN, ANGEL_TOTP_SECRET, ANGEL_API_KEY)');
                return null;
            }

            // Sync clock offset once before first login attempt so TOTP is accurate even if PC clock drifts
            if (this.clockOffsetMs === 0 && retryCount === 0) {
                await this.syncClockWithNetwork();
            }

            const totp = this.generateTOTP();

            const headers = {
                'Content-Type': 'application/json',
                'Accept': 'application/json',
                'X-UserType': 'USER',
                'X-SourceID': 'WEB',
                'X-ClientLocalIP': '192.168.1.1',
                'X-ClientPublicIP': '106.219.135.110',
                'X-MACAddress': 'fe80::1',
                'X-PrivateKey': this.apiKey
            };

            const payload = {
                clientcode: this.clientCode,
                password: this.pin,
                totp: totp
            };

            try {
                const response = await axios.post(
                    `${SMARTAPI_BASE_URL}/rest/auth/angelbroking/user/v1/loginByPassword`,
                    payload,
                    { headers }
                );

                this.syncClockFromHeaders(response.headers);

                if (response.data && response.data.status && response.data.data) {
                    this.jwtToken = response.data.data.jwtToken;
                    this.refreshToken = response.data.data.refreshToken;
                    this.feedToken = response.data.data.feedToken;
                    this.lastLoginTime = Date.now();
                    this.lastFailedLoginTime = 0;
                    this.saveSession();
                    console.log(`[AngelService] Login successful! (Clock offset: ${(this.clockOffsetMs / 1000).toFixed(1)}s)`);
                    return { success: true, jwtToken: this.jwtToken };
                } else {
                    console.error('[AngelService] Login failed:', response.data.message);
                        if (retryCount < 1 && response.data.message && response.data.message.includes('Invalid totp')) {
                            console.log(`[AngelService] Clock offset adjusted to ${(this.clockOffsetMs / 1000).toFixed(1)}s. Retrying login in 3s...`);
                            await new Promise(r => setTimeout(r, 3000));
                            return this._executeLogin(retryCount + 1);
                        }
                        this.lastFailedLoginTime = Date.now();
                        return { success: false, message: response.data.message };
                    }
                } catch (error) {
                    this.syncClockFromHeaders(error?.response?.headers);
                    this.lastFailedLoginTime = Date.now();
                    console.error('[AngelService] Login error:', error?.response?.data?.message || error?.response?.data || error.message);
                    return { success: false, error: error?.response?.data || error.message };
                }
            }

    /**
     * Ensure we have a valid session before making requests
     */
    async ensureAuthenticated() {
                // If not logged in or token is older than 6 hours, re-login
                if (!this.jwtToken || (Date.now() - this.lastLoginTime > 6 * 60 * 60 * 1000)) {
                    await this.login();
                }
                return !!this.jwtToken;
            }

    /**
     * Fetch historical candle data from SmartAPI
     * @param {string} symbol - 'NIFTY', 'BANKNIFTY', 'FINNIFTY'
     * @param {string} interval - 'ONE_DAY' | 'FIVE_MINUTE'
     * @param {string} fromDate - format "YYYY-MM-DD HH:mm"
     * @param {string} toDate - format "YYYY-MM-DD HH:mm"
     */
    async getCandleData(symbol = 'NIFTY', interval = 'ONE_DAY', fromDate, toDate) {
                const isAuth = await this.ensureAuthenticated();
                if (!isAuth) {
                    throw new Error('Not authenticated with Angel One SmartAPI');
                }

                const indexConfig = INDEX_TOKENS[symbol.toUpperCase()];
                if (!indexConfig) {
                    throw new Error(`Unsupported symbol ${symbol}. Supported: NIFTY, BANKNIFTY, FINNIFTY`);
                }

                const headers = {
                    'Content-Type': 'application/json',
                    'Accept': 'application/json',
                    'X-UserType': 'USER',
                    'X-SourceID': 'WEB',
                    'X-ClientLocalIP': '192.168.1.1',
                    'X-ClientPublicIP': '106.219.135.110',
                    'X-MACAddress': 'fe80::1',
                    'X-PrivateKey': this.apiKey,
                    'Authorization': `Bearer ${this.jwtToken}`
                };

                // Sanitize toDate: If toDate is today, cap it to current time or market close (15:30).
                // Angel One returns HTTP 403 "Access denied because of exceeding access rate" if todate is in the future or past market close!
                const now = new Date();
                const currentHM = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
                const effectiveEndHM = currentHM > '15:30' ? '15:30' : currentHM;
                const todayYMD = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
                let sanitizedToDate = toDate;
                if (sanitizedToDate && sanitizedToDate.startsWith(todayYMD)) {
                    const reqHM = sanitizedToDate.slice(11, 16);
                    if (reqHM > effectiveEndHM) {
                        sanitizedToDate = `${todayYMD} ${effectiveEndHM}`;
                    }
                }

                const payload = {
                    exchange: indexConfig.exchange,
                    symboltoken: indexConfig.token,
                    interval: interval,
                    fromdate: fromDate,
                    todate: sanitizedToDate
                };

                for (let attempt = 1; attempt <= 2; attempt++) {
                    try {
                        await this.throttle();
                        const response = await axios.post(
                            `${SMARTAPI_BASE_URL}/rest/secure/angelbroking/historical/v1/getCandleData`,
                            payload,
                            { headers }
                        );

                        if (response.data && response.data.status && Array.isArray(response.data.data)) {
                            return response.data.data.map(c => ({
                                time: c[0],
                                open: c[1],
                                high: c[2],
                                low: c[3],
                                close: c[4],
                                volume: c[5]
                            }));
                        }
                        return [];
                    } catch (error) {
                        if (error?.response?.status === 403 && attempt === 1) {
                            console.log('[AngelService] Rate limited (403). Waiting 4.0s before single retry...');
                            await new Promise(r => setTimeout(r, 4000));
                            continue;
                        }
                        console.error('[AngelService] getCandleData error:', error?.response?.status, error?.response?.data || error.message);
                        throw error;
                    }
                }
            }

    /**
     * Fetch Live LTP & Day change from Angel One SmartAPI
     */
    async getLiveQuote(symbol = 'NIFTY') {
                try {
                    const isAuth = await this.ensureAuthenticated();
                    if (!isAuth) return null;

                    const indexConfig = INDEX_TOKENS[symbol.toUpperCase()];
                    if (!indexConfig) return null;

                    const headers = {
                        'Content-Type': 'application/json',
                        'Accept': 'application/json',
                        'X-UserType': 'USER',
                        'X-SourceID': 'WEB',
                        'X-ClientLocalIP': '192.168.1.1',
                        'X-ClientPublicIP': '106.219.135.110',
                        'X-MACAddress': 'fe80::1',
                        'X-PrivateKey': this.apiKey,
                        'Authorization': `Bearer ${this.jwtToken}`
                    };

                    await this.throttle();
                    const response = await axios.post(
                        `${SMARTAPI_BASE_URL}/rest/secure/angelbroking/order/v1/getLtpData`,
                        {
                            exchange: indexConfig.exchange,
                            tradingsymbol: indexConfig.name,
                            symboltoken: indexConfig.token
                        },
                        { headers }
                    );

                    if (response.data && response.data.status && response.data.data) {
                        const d = response.data.data;
                        const change = d.close > 0 ? Number((((d.ltp - d.close) / d.close) * 100).toFixed(2)) : 0;
                        const points = Number((d.ltp - d.close).toFixed(2));
                        return {
                            spot: d.ltp,
                            open: d.open,
                            high: d.high,
                            low: d.low,
                            close: d.close,
                            change,
                            points
                        };
                    }
                    return null;
                } catch (e) {
                    return null;
                }
            }

    /**
     * Fetch real Angel One account funds / RMS limits
     */
    async getRMSFunds() {
                try {
                    const isAuth = await this.ensureAuthenticated();
                    if (!isAuth) return null;

                    const headers = {
                        'Content-Type': 'application/json',
                        'Accept': 'application/json',
                        'X-UserType': 'USER',
                        'X-SourceID': 'WEB',
                        'X-ClientLocalIP': '192.168.1.1',
                        'X-ClientPublicIP': '106.219.135.110',
                        'X-MACAddress': 'fe80::1',
                        'X-PrivateKey': this.apiKey,
                        'Authorization': `Bearer ${this.jwtToken}`
                    };

                    const response = await axios.get(
                        `${SMARTAPI_BASE_URL}/rest/secure/angelbroking/user/v1/getRMS`,
                        { headers }
                    );

                    if (response.data && response.data.status && response.data.data) {
                        const d = response.data.data;
                        return {
                            netFunds: Number(parseFloat(d.net || 0).toFixed(2)),
                            availableCash: Number(parseFloat(d.availablecash || 0).toFixed(2)),
                            availableIntradayPayin: Number(parseFloat(d.availableintradaypayin || 0).toFixed(2)),
                            availableLimitMargin: Number(parseFloat(d.availablelimitmargin || 0).toFixed(2)),
                            collateral: Number(parseFloat(d.collateral || 0).toFixed(2)),
                            m2mUnrealized: Number(parseFloat(d.m2munrealized || 0).toFixed(2)),
                            m2mRealized: Number(parseFloat(d.m2mrealized || 0).toFixed(2)),
                            utilisedDebits: Number(parseFloat(d.utiliseddebits || 0).toFixed(2)),
                        };
                    }
                    return null;
                } catch (e) {
                    console.error('[AngelService] getRMSFunds error:', e.message);
                    return null;
                }
            }

    /**
     * Build standard SmartAPI auth headers
     */
    getAuthHeaders() {
        return {
            'Content-Type': 'application/json',
            'Accept': 'application/json',
            'X-UserType': 'USER',
            'X-SourceID': 'WEB',
            'X-ClientLocalIP': '192.168.1.1',
            'X-ClientPublicIP': '106.219.135.110',
            'X-MACAddress': 'fe80::1',
            'X-PrivateKey': this.apiKey,
            'Authorization': `Bearer ${this.jwtToken}`
        };
    }

    /**
     * Load & cache NFO Index Option contracts (OPTIDX) for NIFTY, BANKNIFTY, FINNIFTY
     */
    async loadOptionContracts() {
        const CACHE_FILE = path.resolve(__dirname, '../../data/nfo_options_cache.json');
        const TWELVE_HOURS = 12 * 60 * 60 * 1000;

        if (this._optionContractsCache && (Date.now() - this._optionContractsLoadedAt < TWELVE_HOURS)) {
            return this._optionContractsCache;
        }

        try {
            if (fs.existsSync(CACHE_FILE)) {
                const stat = fs.statSync(CACHE_FILE);
                if (Date.now() - stat.mtimeMs < TWELVE_HOURS) {
                    const cached = JSON.parse(fs.readFileSync(CACHE_FILE, 'utf-8'));
                    if (Array.isArray(cached) && cached.length > 0) {
                        this._optionContractsCache = cached;
                        this._optionContractsLoadedAt = Date.now();
                        return cached;
                    }
                }
            }
        } catch (e) {}

        console.log('[AngelService] Downloading Angel One NFO Option ScripMaster...');
        const response = await axios.get(
            'https://margincalculator.angelbroking.com/OpenAPI_File/files/OpenAPIScripMaster.json',
            { timeout: 25000 }
        );
        const allInstruments = Array.isArray(response.data) ? response.data : [];
        const filtered = allInstruments
            .filter(x =>
                x.exch_seg === 'NFO' &&
                x.instrumenttype === 'OPTIDX' &&
                (x.name === 'NIFTY' || x.name === 'BANKNIFTY' || x.name === 'FINNIFTY')
            )
            .map(x => ({
                token: x.token,
                symbol: x.symbol,
                name: x.name,
                expiry: x.expiry,
                strike: Math.round(parseFloat(x.strike || 0) / 100),
                lotsize: parseInt(x.lotsize, 10) || 65,
            }));

        try {
            const dataDir = path.dirname(CACHE_FILE);
            if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir, { recursive: true });
            fs.writeFileSync(CACHE_FILE, JSON.stringify(filtered), 'utf-8');
        } catch (e) {}

        this._optionContractsCache = filtered;
        this._optionContractsLoadedAt = Date.now();
        console.log(`[AngelService] Cached ${filtered.length} NFO option contracts.`);
        return filtered;
    }

    /**
     * Find nearest unexpired NFO option contract for given index, strike, and option type ('CE' | 'PE')
     */
    async findOptionContract(indexSymbol, strikePrice, optionType = 'CE') {
        const contracts = await this.loadOptionContracts();
        const upperIndex = indexSymbol.toUpperCase();
        const suffix = optionType.toUpperCase();
        const months = { JAN: 0, FEB: 1, MAR: 2, APR: 3, MAY: 4, JUN: 5, JUL: 6, AUG: 7, SEP: 8, OCT: 9, NOV: 10, DEC: 11 };

        const today = new Date();
        today.setHours(0, 0, 0, 0);

        const matches = contracts
            .filter(c => c.name === upperIndex && c.strike === strikePrice && c.symbol.endsWith(suffix))
            .map(c => {
                // expiry format e.g. "08DEC2026"
                const m = String(c.expiry || '').match(/^(\d{2})([A-Z]{3})(\d{4})$/);
                if (!m) return null;
                const expDate = new Date(parseInt(m[3], 10), months[m[2]], parseInt(m[1], 10));
                return { ...c, expiryDate: expDate };
            })
            .filter(c => c && c.expiryDate >= today)
            .sort((a, b) => a.expiryDate - b.expiryDate);

        if (matches.length === 0) return null;
        const best = matches[0];
        return {
            tradingsymbol: best.symbol,
            symboltoken: best.token,
            lotsize: best.lotsize,
            expiry: best.expiry,
            strike: best.strike
        };
    }

    /**
     * Find the closest-to-ATM (ATM or OTM) option contract that fits within maxBudget (₹).
     * Uses binary search over nearest-expiry OTM strikes so it takes only ~5-6 LTP calls.
     */
    async findAffordableOptionContract(indexSymbol, spotPrice, optionType = 'CE', maxBudget = Infinity) {
        const contracts = await this.loadOptionContracts();
        const upperIndex = indexSymbol.toUpperCase();
        const suffix = optionType.toUpperCase();
        const step = upperIndex === 'BANKNIFTY' ? 100 : 50;
        const atmStrike = Math.round(spotPrice / step) * step;
        const months = { JAN: 0, FEB: 1, MAR: 2, APR: 3, MAY: 4, JUN: 5, JUL: 6, AUG: 7, SEP: 8, OCT: 9, NOV: 10, DEC: 11 };

        const today = new Date();
        today.setHours(0, 0, 0, 0);

        const unexpired = contracts
            .filter(c => c.name === upperIndex && c.symbol.endsWith(suffix))
            .map(c => {
                const m = String(c.expiry || '').match(/^(\d{2})([A-Z]{3})(\d{4})$/);
                if (!m) return null;
                const expDate = new Date(parseInt(m[3], 10), months[m[2]], parseInt(m[1], 10));
                return { ...c, expiryDate: expDate };
            })
            .filter(c => c && c.expiryDate >= today)
            .sort((a, b) => a.expiryDate - b.expiryDate);

        if (unexpired.length === 0) return null;
        const nearestExpiry = unexpired[0].expiry;

        // Build ordered list from ATM outward into OTM
        const candidates = unexpired
            .filter(c => c.expiry === nearestExpiry)
            .filter(c => suffix === 'CE' ? c.strike >= atmStrike : c.strike <= atmStrike)
            .sort((a, b) => suffix === 'CE' ? (a.strike - b.strike) : (b.strike - a.strike));

        if (candidates.length === 0) return null;

        // Reserve ~50 rs buffer for brokerage/slippage on small accounts
        const effectiveBudget = maxBudget === Infinity ? Infinity : Math.max(0, maxBudget - 50);

        // 1. Check ATM first
        const atm = candidates[0];
        const atmLtp = await this.getOptionLtp(atm.symbol, atm.token);
        if (atmLtp && (atmLtp * atm.lotsize <= effectiveBudget)) {
            return {
                tradingsymbol: atm.symbol,
                symboltoken: atm.token,
                lotsize: atm.lotsize,
                expiry: atm.expiry,
                strike: atm.strike,
                ltp: atmLtp,
                isOTM: false
            };
        }

        if (maxBudget === Infinity) return null;

        // 2. Binary search OTM strikes for closest-to-ATM affordable strike (ltp >= 1.5)
        let low = 1;
        let high = candidates.length - 1;
        let bestOTM = null;

        while (low <= high) {
            const mid = Math.floor((low + high) / 2);
            const c = candidates[mid];
            const ltp = await this.getOptionLtp(c.symbol, c.token);

            if (ltp !== null && ltp >= 1.5 && (ltp * c.lotsize <= effectiveBudget)) {
                bestOTM = {
                    tradingsymbol: c.symbol,
                    symboltoken: c.token,
                    lotsize: c.lotsize,
                    expiry: c.expiry,
                    strike: c.strike,
                    ltp,
                    isOTM: true
                };
                // Try closer to ATM
                high = mid - 1;
            } else if (ltp !== null && (ltp * c.lotsize > effectiveBudget)) {
                // Still too expensive -> go further OTM
                low = mid + 1;
            } else {
                // Illiquid / near-zero premium -> move closer to ATM
                high = mid - 1;
            }
        }

        return bestOTM;
    }

    /**
     * Fetch live LTP for an NFO option contract
     */
    async getOptionLtp(tradingsymbol, symboltoken) {
        try {
            const isAuth = await this.ensureAuthenticated();
            if (!isAuth) return null;

            await this.throttle();
            const response = await axios.post(
                `${SMARTAPI_BASE_URL}/rest/secure/angelbroking/order/v1/getLtpData`,
                {
                    exchange: 'NFO',
                    tradingsymbol,
                    symboltoken: String(symboltoken)
                },
                { headers: this.getAuthHeaders() }
            );

            if (response.data && response.data.status && response.data.data) {
                return Number(response.data.data.ltp);
            }
            return null;
        } catch (e) {
            console.error(`[AngelService] getOptionLtp error for ${tradingsymbol}:`, e.message);
            return null;
        }
    }

    /**
     * Place a REAL order on Angel One SmartAPI (NFO Options)
     */
    async placeOrder({
        tradingsymbol,
        symboltoken,
        transactiontype,
        quantity,
        ordertype = 'MARKET',
        producttype = 'INTRADAY',
        exchange = 'NFO',
        price = 0
    }) {
        const isAuth = await this.ensureAuthenticated();
        if (!isAuth) {
            return { success: false, message: 'Not authenticated with Angel One SmartAPI' };
        }

        const payload = {
            variety: 'NORMAL',
            tradingsymbol,
            symboltoken: String(symboltoken),
            transactiontype: transactiontype.toUpperCase(), // 'BUY' | 'SELL'
            exchange,
            ordertype,
            producttype,
            duration: 'DAY',
            price: String(price),
            squareoff: '0',
            stoploss: '0',
            quantity: String(quantity)
        };

        try {
            await this.throttle();
            console.log(`🚀 [AngelService] Dispatching REAL ${payload.transactiontype} order:`, payload);
            const response = await axios.post(
                `${SMARTAPI_BASE_URL}/rest/secure/angelbroking/order/v1/placeOrder`,
                payload,
                { headers: this.getAuthHeaders() }
            );

            if (response.data && response.data.status && response.data.data) {
                const orderId = response.data.data.orderid;
                console.log(`✅ [AngelService] REAL Order Placed! Order ID: ${orderId} (${tradingsymbol} x ${quantity})`);
                return {
                    success: true,
                    orderId,
                    tradingsymbol,
                    symboltoken,
                    quantity,
                    raw: response.data
                };
            }

            console.error('❌ [AngelService] placeOrder rejected:', response.data);
            return {
                success: false,
                message: response.data?.message || 'Order rejected by Angel One',
                errorcode: response.data?.errorcode
            };
        } catch (error) {
            const errData = error?.response?.data || error.message;
            console.error('❌ [AngelService] placeOrder error:', errData);
            return {
                success: false,
                message: errData?.message || error.message
            };
        }
    }

    /**
     * Convert an open Angel One position between INTRADAY and CARRYFORWARD
     */
    async convertPosition({
        tradingsymbol,
        symboltoken,
        exchange = 'NFO',
        transactiontype = 'BUY',
        quantity,
        oldProductType = 'INTRADAY',
        newProductType = 'CARRYFORWARD'
    }) {
        const isAuth = await this.ensureAuthenticated();
        if (!isAuth) {
            return { success: false, message: 'Not authenticated with Angel One SmartAPI' };
        }

        const payload = {
            exchange,
            oldproducttype: oldProductType,
            newproducttype: newProductType,
            tradingsymbol,
            symboltoken: String(symboltoken),
            transactiontype: transactiontype.toUpperCase(),
            quantity: Number(quantity),
            type: 'DAY'
        };

        try {
            await this.throttle();
            console.log('🔄 [AngelService] Converting position:', payload);
            const response = await axios.post(
                `${SMARTAPI_BASE_URL}/rest/secure/angelbroking/order/v1/convertPosition`,
                payload,
                { headers: this.getAuthHeaders() }
            );

            if (response.data && response.data.status) {
                console.log(`✅ [AngelService] Position converted to ${newProductType} for ${tradingsymbol}`);
                return { success: true, data: response.data };
            }
            return {
                success: false,
                message: response.data?.message || 'Position conversion rejected by Angel One'
            };
        } catch (error) {
            const errData = error?.response?.data || error.message;
            console.error('❌ [AngelService] convertPosition error:', errData);
            return {
                success: false,
                message: errData?.message || error.message
            };
        }
    }

    /**
     * Fetch current day / net positions from Angel One SmartAPI
     */
    async getPositions() {
        try {
            const isAuth = await this.ensureAuthenticated();
            if (!isAuth) return [];

            await this.throttle();
            const response = await axios.get(
                `${SMARTAPI_BASE_URL}/rest/secure/angelbroking/order/v1/getPosition`,
                { headers: this.getAuthHeaders() }
            );

            if (response.data && response.data.status && Array.isArray(response.data.data)) {
                return response.data.data;
            }
            return [];
        } catch (e) {
            console.error('[AngelService] getPositions error:', e.message);
            return [];
        }
    }

    /**
     * Fetch user profile from Angel One SmartAPI
     */
    async getUserProfile() {
                try {
                    const isAuth = await this.ensureAuthenticated();
                    if (!isAuth) return null;

                    const headers = {
                        'Content-Type': 'application/json',
                        'Accept': 'application/json',
                        'X-UserType': 'USER',
                        'X-SourceID': 'WEB',
                        'X-ClientLocalIP': '192.168.1.1',
                        'X-ClientPublicIP': '106.219.135.110',
                        'X-MACAddress': 'fe80::1',
                        'X-PrivateKey': this.apiKey,
                        'Authorization': `Bearer ${this.jwtToken}`
                    };

                    const response = await axios.get(
                        `${SMARTAPI_BASE_URL}/rest/secure/angelbroking/user/v1/getProfile`,
                        { headers }
                    );

                    if (response.data && response.data.status && response.data.data) {
                        const d = response.data.data;
                        return {
                            clientCode: d.clientcode,
                            name: d.name,
                            email: d.email,
                            exchanges: d.exchanges || [],
                            products: d.products || [],
                        };
                    }
                    return null;
                } catch (e) {
                    console.error('[AngelService] getUserProfile error:', e.message);
                    return null;
                }
            }
        }

        module.exports = new AngelService();
