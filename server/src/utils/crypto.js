const crypto = require('crypto');

const ALGORITHM = 'aes-256-gcm';

function getMasterKey() {
    const hex = process.env.ENCRYPTION_MASTER_KEY;
    if (!hex || hex.length !== 64) {
        throw new Error('ENCRYPTION_MASTER_KEY must be a 64-character hex string (32 bytes) in server/.env');
    }
    return Buffer.from(hex, 'hex');
}

/**
 * Encrypts a UTF-8 string using AES-256-GCM.
 * Output format: "<ivHex>:<authTagHex>:<cipherHex>"
 */
function encrypt(plainText) {
    if (!plainText) return null;
    const key = getMasterKey();
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv(ALGORITHM, key, iv);
    const encrypted = Buffer.concat([cipher.update(String(plainText), 'utf8'), cipher.final()]);
    const authTag = cipher.getAuthTag();
    return `${iv.toString('hex')}:${authTag.toString('hex')}:${encrypted.toString('hex')}`;
}

/**
 * Decrypts a payload produced by encrypt().
 */
function decrypt(cipherPayload) {
    if (!cipherPayload) return null;
    const parts = String(cipherPayload).split(':');
    if (parts.length !== 3) {
        throw new Error('Invalid encrypted payload format');
    }
    const [ivHex, authTagHex, encryptedHex] = parts;
    const key = getMasterKey();
    const decipher = crypto.createDecipheriv(ALGORITHM, key, Buffer.from(ivHex, 'hex'));
    decipher.setAuthTag(Buffer.from(authTagHex, 'hex'));
    const decrypted = Buffer.concat([
        decipher.update(Buffer.from(encryptedHex, 'hex')),
        decipher.final(),
    ]);
    return decrypted.toString('utf8');
}

module.exports = {
    encrypt,
    decrypt,
};
