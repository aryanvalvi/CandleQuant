const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

const userSchema = new mongoose.Schema({
    username: {
        type: String,
        required: true,
        unique: true,
        trim: true,
        lowercase: true,
    },
    email: {
        type: String,
        required: true,
        unique: true,
        trim: true,
        lowercase: true,
    },
    passwordHash: {
        type: String,
        required: true,
    },
    clientCode: {
        type: String,
        default: 'AP-88291',
        trim: true,
    },
    role: {
        type: String,
        enum: ['admin', 'trader'],
        default: 'admin',
    },
    angelConnected: {
        type: Boolean,
        default: true,
    },
    accountTier: {
        type: String,
        default: 'Pro Account',
    },
    lastLogin: {
        type: Date,
        default: Date.now,
    }
}, {
    timestamps: true,
});

userSchema.methods.comparePassword = async function (candidatePassword) {
    return await bcrypt.compare(candidatePassword, this.passwordHash);
};

userSchema.statics.seedAdminUser = async function () {
    try {
        const existing = await this.findOne({ 
            $or: [{ username: 'aryanvalvi323' }, { email: 'aryan@candlequant.com' }] 
        });
        if (!existing) {
            const salt = await bcrypt.genSalt(10);
            const passwordHash = await bcrypt.hash('CandleQuant@2026', salt);
            await this.create({
                username: 'aryanvalvi323',
                email: 'aryan@candlequant.com',
                passwordHash,
                clientCode: 'AP-88291',
                role: 'admin',
                accountTier: 'Pro Account',
            });
            console.log('✅ Admin user auto-seeded: aryanvalvi323 / CandleQuant@2026');
        }
    } catch (err) {
        console.warn('⚠️ Admin seed notice:', err.message);
    }
};

module.exports = mongoose.model('User', userSchema);

