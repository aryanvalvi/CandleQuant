const { PrismaClient } = require('@prisma/client');
const { PrismaPg } = require('@prisma/adapter-pg');
const { Pool } = require('pg');

let prismaInstance = null;
let poolInstance = null;

/**
 * Returns a shared PrismaClient instance backed by a PostgreSQL connection pool.
 * Uses Prisma 7's driver adapter (@prisma/adapter-pg).
 */
function getPrisma() {
    if (prismaInstance) {
        return prismaInstance;
    }

    const connectionString = process.env.DATABASE_URL;
    if (!connectionString) {
        throw new Error('DATABASE_URL is not set in server/.env');
    }

    poolInstance = new Pool({ connectionString });
    const adapter = new PrismaPg(poolInstance);
    prismaInstance = new PrismaClient({ adapter });

    return prismaInstance;
}

async function disconnectPrisma() {
    if (prismaInstance) {
        await prismaInstance.$disconnect();
        prismaInstance = null;
    }
    if (poolInstance) {
        await poolInstance.end();
        poolInstance = null;
    }
}

module.exports = {
    getPrisma,
    disconnectPrisma,
};
