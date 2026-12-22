import type { AuthUser } from '@saas-town/shared';
import type { FastifyReply, FastifyRequest } from 'fastify';
import type { AuthRepository } from '../db/authRepository.js';
import { hashToken } from '../services/authService.js';

export const SESSION_COOKIE_NAME = 'st_session';
export const SESSION_TTL_SECONDS = 30 * 24 * 60 * 60;

export function setSessionCookie(reply: FastifyReply, rawToken: string): void {
  reply.setCookie(SESSION_COOKIE_NAME, rawToken, {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    secure: process.env.NODE_ENV === 'production',
    maxAge: SESSION_TTL_SECONDS,
  });
}

export function clearSessionCookie(reply: FastifyReply): void {
  reply.clearCookie(SESSION_COOKIE_NAME, {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
  });
}

export function getRawSessionToken(request: FastifyRequest): string | null {
  const value = request.cookies?.[SESSION_COOKIE_NAME];
  return typeof value === 'string' && value.length > 0 ? value : null;
}

export async function getSessionUser(
  request: FastifyRequest,
  authRepo: AuthRepository,
): Promise<AuthUser | null> {
  const rawToken = getRawSessionToken(request);
  if (!rawToken) {
    return null;
  }
  const session = await authRepo.findValidSessionByTokenHash(hashToken(rawToken));
  if (!session) {
    return null;
  }
  return session.user;
}

export async function requireAuth(
  request: FastifyRequest,
  reply: FastifyReply,
  authRepo: AuthRepository,
): Promise<AuthUser | null> {
  const user = await getSessionUser(request, authRepo);
  if (!user) {
    await reply.code(401).send({ error: 'Autenticacao necessaria.' });
    return null;
  }
  if (user.status === 'suspended') {
    await reply.code(403).send({ error: 'Esta conta esta suspensa.' });
    return null;
  }
  return user;
}

export async function requireVerifiedAuth(
  request: FastifyRequest,
  reply: FastifyReply,
  authRepo: AuthRepository,
): Promise<AuthUser | null> {
  const user = await requireAuth(request, reply, authRepo);
  if (!user) {
    return null;
  }
  if (!user.emailVerified) {
    await reply.code(403).send({ error: 'Confirme seu e-mail antes de continuar.' });
    return null;
  }
  return user;
}

export async function requireAdmin(
  request: FastifyRequest,
  reply: FastifyReply,
  authRepo: AuthRepository,
): Promise<AuthUser | null> {
  const user = await requireAuth(request, reply, authRepo);
  if (!user) {
    return null;
  }
  if (user.role !== 'admin') {
    await reply.code(403).send({ error: 'Acesso restrito a administradores.' });
    return null;
  }
  return user;
}
