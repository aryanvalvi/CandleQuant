const axios = require('axios');
const { generateSync } = require('otplib');

const SMARTAPI_BASE_URL = 'https://apiconnect.angelone.in';

// Token mappings for Indian Indices on Angel One NSE
const INDEX_TOKENS = {
    NIFTY: { token: '99926000', exchange: 'NSE', name: 'Nifty 50' },
    BANKNIFTY: { token: '99926009', exchange: 'NSE', name: 'Nifty Bank' },
    FINNIFTY: { token: '99926037', exchange: 'NSE', name: 'Nifty Fin Services' }
};

class AngelService {
    constructor() {
        this.apiKey = process.env.ANGEL_API_KEY || '7PE4WQe7';
        this.clientCode = process.env.ANGEL_CLIENT_CODE || '';
        this.pin = process.env.ANGEL_PIN || '';
        this.totpSecret = process.env.ANGEL_TOTP_SECRET || '';
        
        this.jwtToken = null;
        this.refreshToken = null;
        this.feedToken = null;
        this.lastLoginTime = null;
    }

    /**
     * Generate 6-digit TOTP from secret
     */
    generateTOTP() {
        if (!this.totpSecret) {
            throw new Error('ANGEL_TOTP_SECRET is not configured in .env');
        }
        return generateSync({ secret: this.totpSecret });
    }

    /**
     * Authenticate with Angel One SmartAPI using ClientCode + MPIN + TOTP
     */
    async login() {
        if (!this.apiKey || !this.clientCode || !this.pin || !this.totpSecret) {
            console.warn('[AngelService] Missing credentials in .env (ANGEL_CLIENT_CODE, ANGEL_PIN, ANGEL_TOTP_SECRET, ANGEL_API_KEY)');
            return null;
        }

        const totp = this.generateTOTP();

        const headers = {
            'Content-Type': 'application/json',
            'Accept': 'application/json',
            'X-UserType': 'USER',
            'X-SourceID': 'WEB',
            'X-ClientLocalIP': '192.168.1.1',
            'X-ClientPublicIP': '106.219.135.223',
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

            if (response.data && response.data.status && response.data.data) {
                this.jwtToken = response.data.data.jwtToken;
                this.refreshToken = response.data.data.refreshToken;
                this.feedToken = response.data.data.feedToken;
                this.lastLoginTime = Date.now();
                console.log('[AngelService] Login successful!');
                return { success: true, jwtToken: this.jwtToken };
            } else {
                console.error('[AngelService] Login failed:', response.data.message);
                return { success: false, message: response.data.message };
            }
        } catch (error) {
            console.error('[AngelService] Login error:', error?.response?.data || error.message);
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
            'X-ClientPublicIP': '106.219.135.223',
            'X-MACAddress': 'fe80::1',
            'X-PrivateKey': this.apiKey,
            'Authorization': `Bearer ${this.jwtToken}`
        };

        const payload = {
            exchange: indexConfig.exchange,
            symboltoken: indexConfig.token,
            interval: interval,
            fromdate: fromDate,
            todate: toDate
        };

        try {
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
            console.error('[AngelService] getCandleData error:', error?.response?.status, error?.response?.data || error.message);
            throw error;
        }
    }
}

module.exports = new AngelService();
