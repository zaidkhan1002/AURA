import { PrismaClient } from '@prisma/client';

let prismaInstance: PrismaClient | null = null;

function buildDatabaseUrl(): string {
  const raw = process.env.DATABASE_URL || 'file:./dev.db';
  if (raw.startsWith('file:') && !raw.includes('connection_limit=')) {
    const sep = raw.includes('?') ? '&' : '?';
    return `${raw}${sep}connection_limit=1&socket_timeout=30`;
  }
  return raw;
}

export function getPrisma(): PrismaClient {
  if (!prismaInstance) {
    prismaInstance = new PrismaClient({
      datasources: {
        db: { url: buildDatabaseUrl() },
      },
      log: process.env.NODE_ENV === 'development' ? ['warn', 'error'] : ['error'],
    });
  }
  return prismaInstance;
}

export async function initDatabase(): Promise<PrismaClient> {
  const prisma = getPrisma();
  await prisma.$connect();
  await prisma.$executeRawUnsafe('PRAGMA foreign_keys = ON;');
  await prisma.$queryRawUnsafe('PRAGMA journal_mode = WAL;');
  await prisma.$queryRawUnsafe('PRAGMA busy_timeout = 5000;');
  await prisma.$queryRawUnsafe('PRAGMA synchronous = NORMAL;');
  return prisma;
}

export async function closeDatabase(): Promise<void> {
  if (prismaInstance) {
    await prismaInstance.$disconnect();
    prismaInstance = null;
  }
}
