import { PrismaClient } from '@prisma/client';
import path from 'path';

let prismaInstance: PrismaClient | null = null;

export function getRawDatabaseUrl(): string {
  return (
    process.env.DATABASE_URL ||
    process.env.POSTGRES_PRISMA_URL ||
    process.env.POSTGRES_URL ||
    'file:./dev.db'
  );
}

export function isSqliteDatabase(): boolean {
  return getRawDatabaseUrl().startsWith('file:');
}

export function getDatabaseLocationSummary() {
  const raw = getRawDatabaseUrl();
  if (raw.startsWith('file:')) {
    const filePart = raw.replace(/^file:/, '').split('?')[0];
    const resolved = path.resolve(process.cwd(), 'prisma', filePart.replace(/^\.\//, ''));
    return {
      engine: 'SQLite (Local File)',
      location: filePart.startsWith('/') ? filePart : resolved,
      isDockerPostgres: false,
    };
  }
  try {
    const parsed = new URL(raw);
    return {
      engine: 'PostgreSQL / PostGIS',
      location: `${parsed.hostname}:${parsed.port || '5432'}${parsed.pathname}`,
      isDockerPostgres: true,
    };
  } catch {
    return {
      engine: 'PostgreSQL / External DB',
      location: 'configured DATABASE_URL',
      isDockerPostgres: true,
    };
  }
}

function buildDatabaseUrl(): string {
  const raw = getRawDatabaseUrl();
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
  if (isSqliteDatabase()) {
    await prisma.$executeRawUnsafe('PRAGMA foreign_keys = ON;');
    await prisma.$queryRawUnsafe('PRAGMA journal_mode = WAL;');
    await prisma.$queryRawUnsafe('PRAGMA busy_timeout = 5000;');
    await prisma.$queryRawUnsafe('PRAGMA synchronous = NORMAL;');
  }
  return prisma;
}

export async function closeDatabase(): Promise<void> {
  if (prismaInstance) {
    await prismaInstance.$disconnect();
    prismaInstance = null;
  }
}
