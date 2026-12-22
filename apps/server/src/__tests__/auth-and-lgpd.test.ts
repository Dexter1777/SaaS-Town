import type { AuthUser, UserDataExport } from '@saas-town/shared';
import { describe, expect, it } from 'vitest';
import { buildAppWithContext } from '../app.js';
import type { EmailService } from '../services/emailService.js';

function createEmailSpy() {
  const verifications: Array<{ to: string; token: string }> = [];
  const resets: Array<{ to: string; token: string }> = [];
  const leads: Array<{
    to: string;
    storeName: string;
    message: string;
    contactEmail: string | null;
  }> = [];

  const service: EmailService = {
    async sendVerificationEmail(payload) {
      verifications.push({ to: payload.to, token: payload.token });
    },
    async sendPasswordResetEmail(payload) {
      resets.push({ to: payload.to, token: payload.token });
    },
    async sendNewLeadEmail(payload) {
      leads.push({
        to: payload.to,
        storeName: payload.storeName,
        message: payload.message,
        contactEmail: payload.contactEmail,
      });
    },
  };

  return { service, verifications, resets, leads };
}

function extractCookieHeader(setCookieHeader: string | string[] | undefined): string {
  const list = Array.isArray(setCookieHeader)
    ? setCookieHeader
    : setCookieHeader
      ? [setCookieHeader]
      : [];
  const sessionCookie = list.find((item) => item.startsWith('st_session='));
  if (!sessionCookie) {
    throw new Error('Missing st_session cookie');
  }
  return sessionCookie.split(';')[0] ?? '';
}

describe('auth, email verification, password reset, and LGPD export/delete', () => {
  it('registers with consents, verifies email, logs in with HttpOnly cookie, resets password revoking sessions, exports and deletes LGPD account', async () => {
    const emailSpy = createEmailSpy();
    const ctx = await buildAppWithContext({
      databasePath: ':memory:',
      logger: false,
      enableRealtime: false,
      emailService: emailSpy.service,
    });

    try {
      // 1. Register requires acceptedTerms & acceptedPrivacy
      const badReg = await ctx.app.inject({
        method: 'POST',
        url: '/api/auth/register',
        payload: {
          email: 'founder@example.com',
          password: 'password123',
          displayName: 'Maria Founder',
          acceptedTerms: false,
          acceptedPrivacy: true,
        },
      });
      expect(badReg.statusCode).toBe(400);

      const regRes = await ctx.app.inject({
        method: 'POST',
        url: '/api/auth/register',
        payload: {
          email: 'founder@example.com',
          password: 'password123',
          displayName: 'Maria Founder',
          acceptedTerms: true,
          acceptedPrivacy: true,
        },
      });
      expect(regRes.statusCode).toBe(201);
      const regCookieHeader = regRes.headers['set-cookie'];
      expect(String(regCookieHeader)).toContain('HttpOnly');
      const cookie1 = extractCookieHeader(regCookieHeader);
      const regBody = regRes.json<{ user: AuthUser; verificationRequired: boolean }>();
      expect(regBody.verificationRequired).toBe(true);
      expect(regBody.user.emailVerified).toBe(false);
      // Nunca vazar token no JSON
      expect(JSON.stringify(regBody)).not.toContain('token');

      expect(emailSpy.verifications).toHaveLength(1);
      const verifyToken = emailSpy.verifications[0]?.token ?? '';
      expect(verifyToken.length).toBeGreaterThanOrEqual(32);

      // 2. Verify email
      const verifyRes = await ctx.app.inject({
        method: 'POST',
        url: '/api/auth/verify-email',
        payload: { token: verifyToken },
      });
      expect(verifyRes.statusCode).toBe(200);
      expect(verifyRes.json<{ user: AuthUser }>().user.emailVerified).toBe(true);

      // 3. Create a store on free lot 1 so we verify LGPD deletion frees the lot
      const storeRes = await ctx.app.inject({
        method: 'POST',
        url: '/api/stores',
        headers: { cookie: cookie1 },
        payload: {
          name: 'AgendaPro',
          slug: 'agendapro',
          streetId: 'vendas-marketing',
          lotIndex: 1,
          category: 'Produtividade',
          accentColor: '#10b981',
          tagline: 'Agendamento rapido para times B2B.',
          description: 'Plataforma completa de agendamento inteligente para equipes comerciais.',
          websiteUrl: 'https://example.com/agendapro',
        },
      });
      expect(storeRes.statusCode).toBe(201);

      // 4. Forgot password (always 200 even for unknown email)
      const forgotUnknown = await ctx.app.inject({
        method: 'POST',
        url: '/api/auth/forgot-password',
        payload: { email: 'naoexiste@example.com' },
      });
      expect(forgotUnknown.statusCode).toBe(200);
      expect(emailSpy.resets).toHaveLength(0);

      const forgotRes = await ctx.app.inject({
        method: 'POST',
        url: '/api/auth/forgot-password',
        payload: { email: 'founder@example.com' },
      });
      expect(forgotRes.statusCode).toBe(200);
      expect(emailSpy.resets).toHaveLength(1);
      const resetToken = emailSpy.resets[0]?.token ?? '';

      // 5. Reset password revokes previous session cookie1
      const resetRes = await ctx.app.inject({
        method: 'POST',
        url: '/api/auth/reset-password',
        payload: { token: resetToken, newPassword: 'newpassword456' },
      });
      expect(resetRes.statusCode).toBe(200);

      const meAfterReset = await ctx.app.inject({
        method: 'GET',
        url: '/api/auth/me',
        headers: { cookie: cookie1 },
      });
      expect(meAfterReset.json<{ user: AuthUser | null }>().user).toBeNull();

      // Login with new password succeeds
      const loginRes = await ctx.app.inject({
        method: 'POST',
        url: '/api/auth/login',
        payload: { email: 'founder@example.com', password: 'newpassword456' },
      });
      expect(loginRes.statusCode).toBe(200);
      const cookie2 = extractCookieHeader(loginRes.headers['set-cookie']);

      // 6. LGPD export includes user, 2 consents, and owned store
      const exportRes = await ctx.app.inject({
        method: 'GET',
        url: '/api/auth/me/export',
        headers: { cookie: cookie2 },
      });
      expect(exportRes.statusCode).toBe(200);
      const exported = exportRes.json<UserDataExport>();
      expect(exported.user.email).toBe('founder@example.com');
      expect(exported.consents.map((c) => c.type).sort()).toEqual(['privacy', 'terms']);
      expect(exported.stores).toHaveLength(1);
      expect(exported.stores[0]?.slug).toBe('agendapro');

      // 7. LGPD delete revokes session and frees lot 1
      const delRes = await ctx.app.inject({
        method: 'DELETE',
        url: '/api/auth/me',
        headers: { cookie: cookie2 },
        payload: { confirm: true },
      });
      expect(delRes.statusCode).toBe(200);

      const meAfterDel = await ctx.app.inject({
        method: 'GET',
        url: '/api/auth/me',
        headers: { cookie: cookie2 },
      });
      expect(meAfterDel.json<{ user: AuthUser | null }>().user).toBeNull();

      const townRes = await ctx.app.inject({ method: 'GET', url: '/api/town/state' });
      const lot1 = townRes
        .json<{ lots: Array<{ lotIndex: number; status: string }> }>()
        .lots.find((l) => l.lotIndex === 1);
      expect(lot1?.status).toBe('free');
    } finally {
      await ctx.app.close();
    }
  });
});
