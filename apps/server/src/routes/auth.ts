import {
  AVATAR_SKIN_IDS,
  type AvatarSkinId,
  CONSENT_POLICY_VERSION,
  DISPLAY_NAME_MAX_LENGTH,
  INTENT_TAG_MAX_LENGTH,
  type StoreRemovedPayload,
  validateDisplayName,
} from '@saas-town/shared';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { type AuthRepository, toAuthUser } from '../db/authRepository.js';
import type { StoreRepository } from '../db/storeRepository.js';
import {
  clearSessionCookie,
  getRawSessionToken,
  getSessionUser,
  requireAuth,
  SESSION_TTL_SECONDS,
  setSessionCookie,
} from '../middleware/auth.js';
import {
  generateOpaqueToken,
  hashPassword,
  hashToken,
  verifyPassword,
} from '../services/authService.js';
import type { EmailService } from '../services/emailService.js';
import { createRateLimiter } from '../services/rateLimit.js';

const EMAIL_VERIFY_TTL_MS = 24 * 60 * 60 * 1000;
const PASSWORD_RESET_TTL_MS = 60 * 60 * 1000;

const registerSchema = z.object({
  email: z.string().trim().email().max(254),
  password: z.string().min(8).max(128),
  displayName: z
    .string()
    .trim()
    .min(1)
    .max(DISPLAY_NAME_MAX_LENGTH * 2),
  skin: z.enum(AVATAR_SKIN_IDS).optional(),
  intentTag: z.string().trim().max(INTENT_TAG_MAX_LENGTH).optional(),
  acceptedTerms: z.literal(true),
  acceptedPrivacy: z.literal(true),
  policyVersion: z.string().max(32).optional(),
});

const loginSchema = z.object({
  email: z.string().trim().email().max(254),
  password: z.string().min(1).max(128),
});

const tokenSchema = z.object({
  token: z.string().trim().min(16).max(256),
});

const forgotPasswordSchema = z.object({
  email: z.string().trim().email().max(254),
});

const resetPasswordSchema = z.object({
  token: z.string().trim().min(16).max(256),
  newPassword: z.string().min(8).max(128),
});

const deleteAccountSchema = z.object({
  confirm: z.literal(true),
});

export interface AuthRoutesOptions {
  authRepo: AuthRepository;
  storeRepo: StoreRepository;
  emailService: EmailService;
  webUrl: string;
  autoVerifyEmail?: boolean;
  onStoreRemoved?: (payload: StoreRemovedPayload) => void;
}

export function registerAuthRoutes(app: FastifyInstance, options: AuthRoutesOptions): void {
  const { authRepo, storeRepo, emailService, onStoreRemoved } = options;
  const autoVerifyEmail =
    options.autoVerifyEmail ??
    (process.env.ALLOW_CONSOLE_EMAIL === 'true' && !process.env.SMTP_HOST?.trim());
  const baseUrl = options.webUrl.replace(/\/+$/, '');
  const authRateLimiter = createRateLimiter({ max: 20, windowMs: 60_000 });
  const forgotRateLimiter = createRateLimiter({ max: 10, windowMs: 60_000 });

  const issueSession = async (userId: string): Promise<string> => {
    const rawToken = generateOpaqueToken();
    const expiresAt = new Date(Date.now() + SESSION_TTL_SECONDS * 1000).toISOString();
    await authRepo.createSession(userId, hashToken(rawToken), expiresAt);
    return rawToken;
  };

  app.post('/api/auth/register', async (request, reply) => {
    const limit = authRateLimiter.check(`register:${request.ip}`);
    if (!limit.allowed) {
      return reply.code(429).send({ error: 'Muitas tentativas. Aguarde um instante.' });
    }

    const parsed = registerSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({
        error:
          'Dados invalidos. Informe e-mail valido, senha (min. 8 caracteres), nome e aceite Termos e Privacidade.',
      });
    }

    const displayNameValidation = validateDisplayName(parsed.data.displayName);
    if (!displayNameValidation.ok) {
      return reply.code(400).send({ error: displayNameValidation.reason });
    }

    const existing = await authRepo.findUserByEmail(parsed.data.email);
    if (existing) {
      return reply.code(409).send({ error: 'Ja existe uma conta com este e-mail.' });
    }

    const policyVersion = parsed.data.policyVersion?.trim() || CONSENT_POLICY_VERSION;
    const displayName = displayNameValidation.value;
    const skin: AvatarSkinId = parsed.data.skin ?? 'indigo';
    const intentTag = parsed.data.intentTag?.trim() || 'Visitante';

    const created = await authRepo.createUser({
      email: parsed.data.email,
      passwordHash: hashPassword(parsed.data.password),
      displayName,
      skin,
      intentTag,
      emailVerifiedAt: autoVerifyEmail ? new Date().toISOString() : null,
    });

    await authRepo.recordConsent(created.id, 'terms', policyVersion);
    await authRepo.recordConsent(created.id, 'privacy', policyVersion);

    if (!autoVerifyEmail) {
      const verifyToken = generateOpaqueToken();
      await authRepo.createEmailToken(
        created.id,
        'verify_email',
        hashToken(verifyToken),
        new Date(Date.now() + EMAIL_VERIFY_TTL_MS).toISOString(),
      );

      await emailService.sendVerificationEmail({
        to: created.email,
        displayName: created.displayName,
        token: verifyToken,
        verifyUrl: `${baseUrl}/verificar-email?token=${encodeURIComponent(verifyToken)}`,
      });
    }

    const sessionToken = await issueSession(created.id);
    setSessionCookie(reply, sessionToken);

    return reply.code(201).send({
      user: toAuthUser(created),
      verificationRequired: !autoVerifyEmail,
    });
  });

  app.post('/api/auth/login', async (request, reply) => {
    const limit = authRateLimiter.check(`login:${request.ip}`);
    if (!limit.allowed) {
      return reply.code(429).send({ error: 'Muitas tentativas. Aguarde um instante.' });
    }

    const parsed = loginSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'Credenciais invalidas.' });
    }

    const user = await authRepo.findUserByEmail(parsed.data.email);
    if (!user || !verifyPassword(parsed.data.password, user.passwordHash)) {
      return reply.code(401).send({ error: 'E-mail ou senha incorretos.' });
    }

    if (user.status === 'suspended') {
      return reply.code(403).send({ error: 'Esta conta esta suspensa.' });
    }

    const sessionToken = await issueSession(user.id);
    setSessionCookie(reply, sessionToken);

    return { user: toAuthUser(user) };
  });

  app.post('/api/auth/logout', async (request, reply) => {
    const rawToken = getRawSessionToken(request);
    if (rawToken) {
      await authRepo.deleteSessionByTokenHash(hashToken(rawToken));
    }
    clearSessionCookie(reply);
    return { ok: true };
  });

  app.post('/api/auth/verify-email', async (request, reply) => {
    const parsed = tokenSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'Token de verificacao invalido.' });
    }

    const tokenRecord = await authRepo.findValidEmailToken(
      hashToken(parsed.data.token),
      'verify_email',
    );
    if (!tokenRecord) {
      return reply.code(400).send({ error: 'Token invalido ou expirado.' });
    }

    await authRepo.markEmailTokenUsed(tokenRecord.id);
    const user = await authRepo.markEmailVerified(tokenRecord.userId);
    if (!user) {
      return reply.code(404).send({ error: 'Conta nao encontrada.' });
    }

    return { ok: true, user };
  });

  app.post('/api/auth/forgot-password', async (request, reply) => {
    const limit = forgotRateLimiter.check(`forgot:${request.ip}`);
    if (!limit.allowed) {
      return reply.code(429).send({ error: 'Muitas solicitacoes. Aguarde um instante.' });
    }

    const parsed = forgotPasswordSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'E-mail invalido.' });
    }

    const user = await authRepo.findUserByEmail(parsed.data.email);
    if (user && user.status === 'active') {
      const resetToken = generateOpaqueToken();
      await authRepo.createEmailToken(
        user.id,
        'reset_password',
        hashToken(resetToken),
        new Date(Date.now() + PASSWORD_RESET_TTL_MS).toISOString(),
      );

      await emailService.sendPasswordResetEmail({
        to: user.email,
        displayName: user.displayName,
        token: resetToken,
        resetUrl: `${baseUrl}/redefinir-senha?token=${encodeURIComponent(resetToken)}`,
      });
    }

    // Sempre retorna 200 para evitar enumeracao de contas
    return { ok: true };
  });

  app.post('/api/auth/reset-password', async (request, reply) => {
    const limit = authRateLimiter.check(`reset:${request.ip}`);
    if (!limit.allowed) {
      return reply.code(429).send({ error: 'Muitas tentativas. Aguarde um instante.' });
    }

    const parsed = resetPasswordSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'Token ou nova senha invalidos (min. 8 caracteres).' });
    }

    const tokenRecord = await authRepo.findValidEmailToken(
      hashToken(parsed.data.token),
      'reset_password',
    );
    if (!tokenRecord) {
      return reply.code(400).send({ error: 'Token invalido ou expirado.' });
    }

    await authRepo.updatePassword(tokenRecord.userId, hashPassword(parsed.data.newPassword));
    await authRepo.markEmailTokenUsed(tokenRecord.id);
    await authRepo.revokeAllUserSessions(tokenRecord.userId);
    clearSessionCookie(reply);

    return { ok: true };
  });

  app.get('/api/auth/me', async (request) => {
    const user = await getSessionUser(request, authRepo);
    if (!user || user.status === 'suspended') {
      return { user: null };
    }
    return { user };
  });

  app.get('/api/auth/me/export', async (request, reply) => {
    const user = await requireAuth(request, reply, authRepo);
    if (!user) {
      return;
    }

    const ownedStores = await storeRepo.listFounderStores(user.id);
    const data = await authRepo.exportUserData(user.id, ownedStores);
    if (!data) {
      return reply.code(404).send({ error: 'Conta nao encontrada.' });
    }

    reply.header('Content-Disposition', 'attachment; filename="saas-town-dados.json"');
    return data;
  });

  app.delete('/api/auth/me', async (request, reply) => {
    const user = await requireAuth(request, reply, authRepo);
    if (!user) {
      return;
    }

    const parsed = deleteAccountSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'Confirmacao obrigatoria para excluir a conta.' });
    }

    const { deactivatedStoreSlugs } = await authRepo.deleteUserAccount(user.id);
    clearSessionCookie(reply);

    if (onStoreRemoved) {
      for (const removed of deactivatedStoreSlugs) {
        onStoreRemoved(removed);
      }
    }

    return { ok: true };
  });
}
