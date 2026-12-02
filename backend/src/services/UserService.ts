import bcrypt from 'bcryptjs';
import { getPrisma } from '../config/database';
import { AppError } from '../middleware/errorHandler';
import { signToken, UserRole } from '../middleware/auth';
import { auditService } from './AuditService';

export class UserService {
  async registerCitizen(input: { email: string; password: string; name: string; phone?: string }) {
    const prisma = getPrisma();
    const existing = await prisma.user.findUnique({ where: { email: input.email.toLowerCase() } });
    if (existing) {
      throw new AppError(409, 'EMAIL_EXISTS', 'An account with this email already exists');
    }

    const passwordHash = await bcrypt.hash(input.password, 10);
    const user = await prisma.user.create({
      data: {
        email: input.email.toLowerCase(),
        passwordHash,
        name: input.name,
        role: 'CITIZEN',
        phone: input.phone ?? null,
        status: 'ACTIVE',
        source: 'CITIZEN_REGISTRATION',
      },
    });

    await auditService.record({
      actorId: user.id,
      actorRole: user.role,
      action: 'USER_REGISTERED',
      entityType: 'USER',
      entityId: user.id,
      after: { id: user.id, email: user.email, role: user.role },
      source: 'USER_SERVICE',
    });

    const token = signToken({
      userId: user.id,
      email: user.email,
      role: user.role as UserRole,
      name: user.name,
    });

    return {
      token,
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
        phone: user.phone,
        unitCode: user.unitCode,
      },
    };
  }

  async login(input: { email: string; password: string }) {
    const prisma = getPrisma();
    const user = await prisma.user.findUnique({ where: { email: input.email.toLowerCase() } });
    if (!user || user.status !== 'ACTIVE') {
      throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password');
    }

    const valid = await bcrypt.compare(input.password, user.passwordHash);
    if (!valid) {
      throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password');
    }

    const token = signToken({
      userId: user.id,
      email: user.email,
      role: user.role as UserRole,
      name: user.name,
    });

    await auditService.record({
      actorId: user.id,
      actorRole: user.role,
      action: 'USER_LOGIN',
      entityType: 'USER',
      entityId: user.id,
      source: 'USER_SERVICE',
    });

    return {
      token,
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
        phone: user.phone,
        unitCode: user.unitCode,
      },
    };
  }

  async getById(userId: string) {
    const prisma = getPrisma();
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        status: true,
        phone: true,
        unitCode: true,
        createdAt: true,
      },
    });
    if (!user) {
      throw new AppError(404, 'USER_NOT_FOUND', 'User not found');
    }
    return user;
  }

  async listUsers() {
    const prisma = getPrisma();
    return prisma.user.findMany({
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        status: true,
        phone: true,
        unitCode: true,
        createdAt: true,
      },
      orderBy: { createdAt: 'asc' },
    });
  }
}

export const userService = new UserService();
