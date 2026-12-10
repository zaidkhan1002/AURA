import dotenv from 'dotenv';
import path from 'path';

dotenv.config();

const defaultUploadDir = process.env.VERCEL ? '/tmp/aura-uploads' : './uploads';

export function getAiServiceUrl(): string {
  return process.env.AI_SERVICE_URL || 'http://127.0.0.1:8001';
}

export const env = {
  nodeEnv: process.env.NODE_ENV || 'development',
  port: Number(process.env.PORT || 4000),
  jwtSecret: process.env.JWT_SECRET || 'aura-dev-jwt-secret-change-in-production',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '24h',
  get aiServiceUrl() {
    return getAiServiceUrl();
  },
  uploadDir: path.resolve(process.cwd(), process.env.UPLOAD_DIR || defaultUploadDir),
  databaseUrl:
    process.env.DATABASE_URL ||
    process.env.POSTGRES_PRISMA_URL ||
    process.env.POSTGRES_URL ||
    'file:./dev.db',
};
