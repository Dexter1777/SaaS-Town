import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import { type AuthUser, GUEST_COOKIE_NAME } from '@saas-town/shared';
import type { FastifyReply, FastifyRequest } from 'fastify';
import type { AuthRepository } from '../db/authRepository.js';
import { getSessionUser } from '../middleware/auth.js';

const GUEST_COOKIE_MAX_AGE_SECONDS = 365 * 24 * 60 * 60;

export function parseCookieValue(cookieHeader: string | undefined, name: string): string | null {
  if (!cookieHeader) {
    return null;
  }
  const parts = cookieHeader.split(';');
  for (const part of parts) {
    const eqIndex = part.indexOf('=');
    if (eqIndex <= 0) {
      continue;
    }
    const key = part.slice(0, eqIndex).trim();
    if (key !== name) {
      continue;
    }
    const rawValue = part.slice(eqIndex + 1).trim();
    try {
      return decodeURIComponent(rawValue);
    } catch {
      return rawValue;
    }
  }
  return null;
}

export function signGuestActorKey(actorKey: string, secret: string): string {
  const sig = createHmac('sha256', secret).update(actorKey).digest('hex');
  return `${actorKey}.${sig}`;
}

export function verifyGuestActorKey(
  cookieValue: string | undefined | null,
  secret: string,
): string | null {
  if (!cookieValue || !secret) {
    return null;
  }
  const dotIndex = cookieValue.lastIndexOf('.');
  if (dotIndex <= 0) {
    return null;
  }
  const actorKey = cookieValue.slice(0, dotIndex);
  const providedHex = cookieValue.slice(dotIndex + 1);
  if (
    !actorKey.startsWith('guest:') ||
    actorKey.length > 128 ||
    !/^[a-f0-9]{64}$/i.test(providedHex)
  ) {
    return null;
  }

  const expectedHex = createHmac('sha256', secret).update(actorKey).digest('hex');
  const providedBuf = Buffer.from(providedHex, 'hex');
  const expectedBuf = Buffer.from(expectedHex, 'hex');
  if (providedBuf.length !== expectedBuf.length) {
    return null;
  }
  return timingSafeEqual(providedBuf, expectedBuf) ? actorKey : null;
}

/**
 * Hash temporario e nao reversivel do IP (nunca armazenamos IP em texto claro).
 */
export function hashClientIp(ip: string | undefined | null, secret: string): string | null {
  const normalized = ip?.trim();
  if (!normalized || !secret) {
    return null;
  }
  return createHmac('sha256', `ip:${secret}`).update(normalized).digest('hex').slice(0, 32);
}

export function setGuestCookie(reply: FastifyReply, actorKey: string, secret: string): void {
  const signed = signGuestActorKey(actorKey, secret);
  reply.setCookie(GUEST_COOKIE_NAME, signed, {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    secure: process.env.NODE_ENV === 'production',
    maxAge: GUEST_COOKIE_MAX_AGE_SECONDS,
  });
}

export interface ResolvedActorIdentity {
  actorKey: string;
  user: AuthUser | null;
  isAuthenticated: boolean;
  ipHash: string | null;
}

export async function resolveActorIdentity(
  request: FastifyRequest,
  reply: FastifyReply,
  authRepo: AuthRepository,
  cookieSecret: string,
  options: { autoMintGuest?: boolean } = {},
): Promise<ResolvedActorIdentity | null> {
  const ipHash = hashClientIp(request.ip, cookieSecret);
  const user = await getSessionUser(request, authRepo);
  if (user) {
    return {
      actorKey: user.id,
      user,
      isAuthenticated: true,
      ipHash,
    };
  }

  const rawGuestCookie = request.cookies?.[GUEST_COOKIE_NAME];
  const verifiedGuest = verifyGuestActorKey(
    typeof rawGuestCookie === 'string' ? rawGuestCookie : null,
    cookieSecret,
  );
  if (verifiedGuest) {
    return {
      actorKey: verifiedGuest,
      user: null,
      isAuthenticated: false,
      ipHash,
    };
  }

  if (options.autoMintGuest) {
    const newGuestKey = `guest:${randomUUID()}`;
    setGuestCookie(reply, newGuestKey, cookieSecret);
    return {
      actorKey: newGuestKey,
      user: null,
      isAuthenticated: false,
      ipHash,
    };
  }

  return null;
}
