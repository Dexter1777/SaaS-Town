import { createHash, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import type { AuthRepository } from '../db/authRepository.js';

const SCRYPT_KEY_LENGTH = 64;

export function hashPassword(password: string): string {
  const salt = randomBytes(16).toString('hex');
  const derived = scryptSync(password, salt, SCRYPT_KEY_LENGTH).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) {
    return false;
  }
  const [salt, keyHex] = parts;
  if (!salt || !keyHex) {
    return false;
  }

  const expected = Buffer.from(keyHex, 'hex');
  const derived = scryptSync(password, salt, expected.length);
  if (expected.length !== derived.length) {
    return false;
  }
  return timingSafeEqual(expected, derived);
}

export function generateOpaqueToken(): string {
  return randomBytes(32).toString('hex');
}

export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export async function bootstrapAdminFromEnv(
  authRepo: AuthRepository,
  env: NodeJS.ProcessEnv = process.env,
): Promise<boolean> {
  const adminEmail = env.ADMIN_EMAIL?.trim().toLowerCase();
  const adminPassword = env.ADMIN_PASSWORD;

  if (!adminEmail || !adminPassword || adminPassword.length < 8) {
    return false;
  }

  const existing = await authRepo.findUserByEmail(adminEmail);
  if (existing) {
    if (existing.role !== 'admin' || !existing.emailVerifiedAt) {
      await authRepo.promoteUserToVerifiedAdmin(existing.id);
    }
    return true;
  }

  await authRepo.createUser({
    email: adminEmail,
    passwordHash: hashPassword(adminPassword),
    displayName: 'Admin SaaS Town',
    role: 'admin',
    skin: 'indigo',
    intentTag: 'Admin',
    emailVerifiedAt: new Date().toISOString(),
  });

  return true;
}
