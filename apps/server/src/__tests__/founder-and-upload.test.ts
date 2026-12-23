import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { FounderStoreRecord, PublicStoreDetail } from '@saas-town/shared';
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { buildAppWithContext } from '../app.js';
import { hashPassword } from '../services/authService.js';
import type { EmailService } from '../services/emailService.js';

function createMultipartBody(filename: string, contentType: string, data: Buffer) {
  const boundary = '----SaaSTownBoundary12345';
  const head = Buffer.from(
    `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${filename}"\r\nContent-Type: ${contentType}\r\n\r\n`,
  );
  const tail = Buffer.from(`\r\n--${boundary}--\r\n`);
  return {
    payload: Buffer.concat([head, data, tail]),
    contentType: `multipart/form-data; boundary=${boundary}`,
  };
}

function getSessionCookie(headers: Record<string, unknown>): string {
  const raw = headers['set-cookie'];
  const list = Array.isArray(raw) ? raw : typeof raw === 'string' ? [raw] : [];
  const found = list.find((item) => String(item).startsWith('st_session='));
  if (!found) {
    throw new Error('Missing st_session cookie');
  }
  return String(found).split(';')[0] ?? '';
}

describe('founder stores, logo upload security (Rule 6), and admin approval', () => {
  it('blocks unverified email, enforces 2-store limit & lot reservation, rejects fake SVG/oversized uploads, accepts real PNG via sharp, handles pending_changes & admin approval', async () => {
    const tempUploadsDir = mkdtempSync(join(tmpdir(), 'saas-town-uploads-'));
    const verifyTokens: string[] = [];
    const emailSpy: EmailService = {
      async sendVerificationEmail(payload) {
        verifyTokens.push(payload.token);
      },
      async sendPasswordResetEmail() {},
      async sendNewLeadEmail() {},
      async sendStoreDecisionEmail() {},
      async sendCommunityNotificationEmail() {},
    };

    const ctx = await buildAppWithContext({
      databasePath: ':memory:',
      uploadsDir: tempUploadsDir,
      logger: false,
      enableRealtime: false,
      emailService: emailSpy,
    });

    try {
      // Seed admin account directly
      await ctx.authRepo.createUser({
        email: 'admin@saastown.local',
        passwordHash: hashPassword('adminpass123'),
        displayName: 'Admin',
        role: 'admin',
        emailVerifiedAt: new Date().toISOString(),
      });

      const adminLogin = await ctx.app.inject({
        method: 'POST',
        url: '/api/auth/login',
        payload: { email: 'admin@saastown.local', password: 'adminpass123' },
      });
      const adminCookie = getSessionCookie(adminLogin.headers);

      // Register founder A
      const founderReg = await ctx.app.inject({
        method: 'POST',
        url: '/api/auth/register',
        payload: {
          email: 'f1@example.com',
          password: 'password123',
          displayName: 'Founder Um',
          acceptedTerms: true,
          acceptedPrivacy: true,
        },
      });
      const f1Cookie = getSessionCookie(founderReg.headers);

      // 1. Blocked before email verification
      const unverifiedCreate = await ctx.app.inject({
        method: 'POST',
        url: '/api/stores',
        headers: { cookie: f1Cookie },
        payload: {
          name: 'BetaCRM',
          slug: 'betacrm',
          streetId: 'vendas-marketing',
          lotIndex: 1,
          category: 'CRM',
          accentColor: '#3b82f6',
          tagline: 'CRM feito para times enxutos.',
          description: 'Descricao completa da loja BetaCRM para teste.',
          websiteUrl: 'https://example.com/betacrm',
        },
      });
      expect(unverifiedCreate.statusCode).toBe(403);

      // Verify email
      await ctx.app.inject({
        method: 'POST',
        url: '/api/auth/verify-email',
        payload: { token: verifyTokens[0] },
      });

      // 2. Create store #1 on lot 1
      const create1 = await ctx.app.inject({
        method: 'POST',
        url: '/api/stores',
        headers: { cookie: f1Cookie },
        payload: {
          name: 'BetaCRM',
          slug: 'betacrm',
          streetId: 'vendas-marketing',
          lotIndex: 1,
          category: 'CRM',
          accentColor: '#3b82f6',
          tagline: 'CRM feito para times enxutos.',
          description: 'Descricao completa da loja BetaCRM para teste.',
          websiteUrl: 'https://example.com/betacrm',
        },
      });
      expect(create1.statusCode).toBe(201);
      const store1 = create1.json<{ store: FounderStoreRecord }>().store;
      expect(store1.status).toBe('pending');

      // Pending store must NOT leak details in /api/town/state or /api/stores
      const townPending = await ctx.app.inject({ method: 'GET', url: '/api/town/state' });
      const lot1State = townPending
        .json<{ lots: Array<{ lotIndex: number; status: string; store: unknown }> }>()
        .lots.find((l) => l.lotIndex === 1);
      expect(lot1State?.status).toBe('pending');
      expect(lot1State?.store).toBeNull();

      // Lot reservation blocks duplicate lot 1
      const dupLot = await ctx.app.inject({
        method: 'POST',
        url: '/api/stores',
        headers: { cookie: f1Cookie },
        payload: {
          name: 'DupLot',
          slug: 'duplot',
          streetId: 'vendas-marketing',
          lotIndex: 1,
          category: 'IA',
          accentColor: '#10b981',
          tagline: 'Tentativa de duplicar lote.',
          description: 'Nao deve conseguir reservar o mesmo lote.',
          websiteUrl: 'https://example.com/duplot',
        },
      });
      expect(dupLot.statusCode).toBe(409);

      // Create store #2 on lot 3
      const create2 = await ctx.app.inject({
        method: 'POST',
        url: '/api/stores',
        headers: { cookie: f1Cookie },
        payload: {
          name: 'DadosPlus',
          slug: 'dadosplus',
          streetId: 'vendas-marketing',
          lotIndex: 3,
          category: 'Dados',
          accentColor: '#8b5cf6',
          tagline: 'BI enxuto para startups.',
          description: 'Painel de metricas simples e rapido.',
          websiteUrl: 'https://example.com/dadosplus',
        },
      });
      expect(create2.statusCode).toBe(201);

      // 3rd active store blocked by limit (2)
      const create3 = await ctx.app.inject({
        method: 'POST',
        url: '/api/stores',
        headers: { cookie: f1Cookie },
        payload: {
          name: 'Terceira',
          slug: 'terceira',
          streetId: 'vendas-marketing',
          lotIndex: 4,
          category: 'Vendas',
          accentColor: '#f97316',
          tagline: 'Terceira loja deve falhar.',
          description: 'Limite de duas lojas por conta.',
          websiteUrl: 'https://example.com/terceira',
        },
      });
      expect(create3.statusCode).toBe(409);

      // 3. Logo upload security (Rule 6)
      // Reject SVG disguised with .png extension and image/png content-type
      const fakeSvg = createMultipartBody(
        'logo.png',
        'image/png',
        Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'),
      );
      const svgRes = await ctx.app.inject({
        method: 'POST',
        url: `/api/stores/${store1.id}/logo`,
        headers: { cookie: f1Cookie, 'content-type': fakeSvg.contentType },
        payload: fakeSvg.payload,
      });
      expect(svgRes.statusCode).toBe(400);

      // Reject > 512 KB file
      const hugePng = createMultipartBody('big.png', 'image/png', Buffer.alloc(513 * 1024, 1));
      const hugeRes = await ctx.app.inject({
        method: 'POST',
        url: `/api/stores/${store1.id}/logo`,
        headers: { cookie: f1Cookie, 'content-type': hugePng.contentType },
        payload: hugePng.payload,
      });
      expect(hugeRes.statusCode).toBe(400);

      // Accept real PNG, reprocess via sharp into .webp, serve with nosniff + CSP none
      const validPngBuffer = await sharp({
        create: {
          width: 320,
          height: 320,
          channels: 4,
          background: { r: 59, g: 130, b: 246, alpha: 1 },
        },
      })
        .png()
        .toBuffer();

      const validUpload = createMultipartBody('real.png', 'image/png', validPngBuffer);
      const okUpload = await ctx.app.inject({
        method: 'POST',
        url: `/api/stores/${store1.id}/logo`,
        headers: { cookie: f1Cookie, 'content-type': validUpload.contentType },
        payload: validUpload.payload,
      });
      expect(okUpload.statusCode).toBe(200);
      const uploadedLogoUrl = okUpload.json<{ logoUrl: string }>().logoUrl;
      expect(uploadedLogoUrl).toMatch(/^\/uploads\/logos\/[a-f0-9-]+\.webp$/i);

      const serveLogo = await ctx.app.inject({ method: 'GET', url: uploadedLogoUrl });
      expect(serveLogo.statusCode).toBe(200);
      expect(serveLogo.headers['content-type']).toBe('image/webp');
      expect(serveLogo.headers['x-content-type-options']).toBe('nosniff');
      expect(serveLogo.headers['content-security-policy']).toBe("default-src 'none'");

      // 4. Admin approval (non-admin rejected with 403)
      const nonAdminApprove = await ctx.app.inject({
        method: 'PATCH',
        url: `/api/admin/stores/${store1.id}`,
        headers: { cookie: f1Cookie },
        payload: { action: 'approve' },
      });
      expect(nonAdminApprove.statusCode).toBe(403);

      const adminApprove = await ctx.app.inject({
        method: 'PATCH',
        url: `/api/admin/stores/${store1.id}`,
        headers: { cookie: adminCookie },
        payload: { action: 'approve' },
      });
      expect(adminApprove.statusCode).toBe(200);
      expect(adminApprove.json<{ store: FounderStoreRecord }>().store.status).toBe('approved');

      // 5. pending_changes keeps live approved name intact until admin approves
      const editNameRes = await ctx.app.inject({
        method: 'PATCH',
        url: `/api/stores/${store1.id}`,
        headers: { cookie: f1Cookie },
        payload: {
          name: 'BetaCRM Pro',
          tagline: 'Nova tagline instantanea!',
        },
      });
      expect(editNameRes.statusCode).toBe(200);
      expect(editNameRes.json<{ pendingReview: boolean }>().pendingReview).toBe(true);

      const publicBeforeApprove = await ctx.app.inject({
        method: 'GET',
        url: '/api/stores/betacrm',
      });
      const detailBefore = publicBeforeApprove.json<PublicStoreDetail>();
      expect(detailBefore.name).toBe('BetaCRM');
      expect(detailBefore.tagline).toBe('Nova tagline instantanea!');

      // Admin approves pending_changes -> name updates publicly
      await ctx.app.inject({
        method: 'PATCH',
        url: `/api/admin/stores/${store1.id}`,
        headers: { cookie: adminCookie },
        payload: { action: 'approve' },
      });
      const publicAfterApprove = await ctx.app.inject({
        method: 'GET',
        url: '/api/stores/betacrm',
      });
      expect(publicAfterApprove.json<PublicStoreDetail>().name).toBe('BetaCRM Pro');

      // 6. Deactivating store frees lot 1
      const deactivateRes = await ctx.app.inject({
        method: 'DELETE',
        url: `/api/stores/${store1.id}`,
        headers: { cookie: f1Cookie },
      });
      expect(deactivateRes.statusCode).toBe(200);

      const townAfter = await ctx.app.inject({ method: 'GET', url: '/api/town/state' });
      const lot1After = townAfter
        .json<{ lots: Array<{ lotIndex: number; status: string }> }>()
        .lots.find((l) => l.lotIndex === 1);
      expect(lot1After?.status).toBe('free');
    } finally {
      await ctx.app.close();
      rmSync(tempUploadsDir, { recursive: true, force: true });
    }
  });
});
