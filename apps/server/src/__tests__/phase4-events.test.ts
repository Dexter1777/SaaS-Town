import type {
  NotificationItem,
  NotificationPreferences,
  PlazaEventItem,
  UserDataExport,
} from '@saas-town/shared';
import { describe, expect, it } from 'vitest';
import { buildAppWithContext } from '../app.js';
import { hashPassword } from '../services/authService.js';
import type { CommunityNotificationEmailPayload, EmailService } from '../services/emailService.js';

function getSessionCookie(headers: Record<string, unknown>): string {
  const raw = headers['set-cookie'];
  const list = Array.isArray(raw) ? raw : typeof raw === 'string' ? [raw] : [];
  const found = list.find((item) => String(item).startsWith('st_session='));
  if (!found) {
    throw new Error('Missing st_session cookie');
  }
  return String(found).split(';')[0] ?? '';
}

function createEmailSpy() {
  const communityEmails: CommunityNotificationEmailPayload[] = [];
  const service: EmailService = {
    async sendVerificationEmail() {},
    async sendPasswordResetEmail() {},
    async sendNewLeadEmail() {},
    async sendStoreDecisionEmail() {},
    async sendCommunityNotificationEmail(payload) {
      communityEmails.push(payload);
    },
  };
  return { service, communityEmails };
}

describe('Plano Comunidade — Fase 4: Encontros', () => {
  it('agendamento por admin/anfitrião (403 comum, 400 URL insegura), RSVP, download .ics, lembretes idempotentes e LGPD', async () => {
    const emailSpy = createEmailSpy();
    const ctx = await buildAppWithContext({
      databasePath: ':memory:',
      logger: false,
      enableRealtime: false,
      emailService: emailSpy.service,
      webUrl: 'https://saastown.local',
      cookieSecret: 'phase4-events-secret-with-at-least-32-chars',
    });

    try {
      await ctx.authRepo.createUser({
        email: 'admin@saas.local',
        passwordHash: hashPassword('password123'),
        displayName: 'Equipe',
        role: 'admin',
        emailVerifiedAt: new Date().toISOString(),
      });
      const host = await ctx.authRepo.createUser({
        email: 'host@saas.local',
        passwordHash: hashPassword('password123'),
        displayName: 'Anfitriã',
        emailVerifiedAt: new Date().toISOString(),
      });
      await ctx.authRepo.updateAdminUser(host.id, { isHost: true });

      const memberA = await ctx.authRepo.createUser({
        email: 'a@saas.local',
        passwordHash: hashPassword('password123'),
        displayName: 'Alice',
        emailVerifiedAt: new Date().toISOString(),
      });
      const memberB = await ctx.authRepo.createUser({
        email: 'b@saas.local',
        passwordHash: hashPassword('password123'),
        displayName: 'Bruno',
        emailVerifiedAt: new Date().toISOString(),
      });

      const login = async (email: string) =>
        getSessionCookie(
          (
            await ctx.app.inject({
              method: 'POST',
              url: '/api/auth/login',
              payload: { email, password: 'password123' },
            })
          ).headers,
        );

      const adminCookie = await login('admin@saas.local');
      const hostCookie = await login('host@saas.local');
      const cookieA = await login('a@saas.local');
      const cookieB = await login('b@saas.local');

      // Seed inicial cria Happy Hour + Demo Day + Roda Temática + Clínica de Produto
      const seededEvents = (
        await ctx.app.inject({ method: 'GET', url: '/api/plaza/events' })
      ).json<{ events: PlazaEventItem[] }>().events;
      expect(seededEvents.some((e) => e.format === 'roda_tematica')).toBe(true);
      expect(seededEvents.some((e) => e.format === 'clinica_produto')).toBe(true);
      expect(seededEvents.some((e) => e.format === 'encontro_comunidade')).toBe(true);

      const soonIso = new Date(Date.now() + 30 * 60_000).toISOString();

      // Membro comum não pode criar encontro (403)
      const forbiddenCreate = await ctx.app.inject({
        method: 'POST',
        url: '/api/plaza/events',
        headers: { cookie: cookieA },
        payload: {
          title: 'Encontro não autorizado',
          description: 'Membro comum tentando agendar.',
          startsAt: soonIso,
        },
      });
      expect(forbiddenCreate.statusCode).toBe(403);

      // URL insegura (javascript:) deve ser rejeitada (400)
      const badUrl = await ctx.app.inject({
        method: 'POST',
        url: '/api/plaza/events',
        headers: { cookie: hostCookie },
        payload: {
          title: 'Encontro inseguro',
          description: 'Testando rejeição de javascript URL.',
          startsAt: soonIso,
          venueKind: 'external',
          externalUrl: 'javascript:alert(1)',
        },
      });
      expect(badUrl.statusCode).toBe(400);

      // Anfitriã agenda Roda Temática em plaza_mesa_2 com link externo seguro
      const rodaRes = await ctx.app.inject({
        method: 'POST',
        url: '/api/plaza/events',
        headers: { cookie: hostCookie },
        payload: {
          title: 'Roda de Vendas B2B',
          description: 'Troca prática sobre prospecção outbound e qualificação.',
          format: 'roda_tematica',
          topic: 'vendas',
          startsAt: soonIso,
          durationMinutes: 60,
          venueKind: 'plaza_mesa_2',
          externalUrl: 'https://meet.example.com/vendas-b2b',
        },
      });
      expect(rodaRes.statusCode).toBe(201);
      const roda = rodaRes.json<{ event: PlazaEventItem }>().event;
      expect(roda.format).toBe('roda_tematica');
      expect(roda.venueKind).toBe('plaza_mesa_2');
      expect(roda.timezone).toBe('America/Sao_Paulo');
      expect(roda.externalUrl).toBe('https://meet.example.com/vendas-b2b');

      // Admin agenda Clínica de Produto no escritório da FlowCRM
      const clinicaRes = await ctx.app.inject({
        method: 'POST',
        url: '/api/plaza/events',
        headers: { cookie: adminCookie },
        payload: {
          title: 'Clínica de Produto — FlowCRM',
          description: 'Revisão coletiva de onboarding.',
          format: 'clinica_produto',
          topic: 'produto',
          startsAt: '2026-12-28T19:00',
          durationMinutes: 45,
          venueKind: 'store_office',
          venueStoreSlug: 'flowcrm',
        },
      });
      expect(clinicaRes.statusCode).toBe(201);
      const clinica = clinicaRes.json<{ event: PlazaEventItem }>().event;
      expect(clinica.startsAt).toBe('2026-12-28T22:00:00.000Z');
      expect(clinica.venueLabel).toContain('FlowCRM');

      // Download .ics válido (200) e 404 para inexistente
      const icsRes = await ctx.app.inject({
        method: 'GET',
        url: `/api/plaza/events/${roda.id}/ics`,
      });
      expect(icsRes.statusCode).toBe(200);
      expect(icsRes.headers['content-type']).toContain('text/calendar');
      expect(icsRes.headers['content-disposition']).toContain('.ics');
      expect(icsRes.body).toContain('BEGIN:VCALENDAR');
      expect(icsRes.body).toContain('BEGIN:VEVENT');
      expect(icsRes.body).toContain('DTSTART:');
      expect(icsRes.body).toContain('DTEND:');
      expect(icsRes.body).toContain('SUMMARY:Roda de Vendas B2B');
      expect(icsRes.body).toContain('LOCATION:');
      expect(icsRes.body).toContain('https://meet.example.com/vendas-b2b');

      const icsMissing = await ctx.app.inject({
        method: 'GET',
        url: '/api/plaza/events/nao-existe/ics',
      });
      expect(icsMissing.statusCode).toBe(404);

      // RSVP: Alice confirma COM lembrete; Bruno confirma SEM lembrete
      const rsvpA = await ctx.app.inject({
        method: 'POST',
        url: `/api/plaza/events/${roda.id}/rsvp`,
        headers: { cookie: cookieA },
        payload: { attending: true, reminderEnabled: true },
      });
      expect(rsvpA.statusCode).toBe(200);
      expect(rsvpA.json<{ event: PlazaEventItem }>().event).toMatchObject({
        rsvpCount: 1,
        viewerRsvped: true,
        viewerReminderEnabled: true,
      });

      const rsvpB = await ctx.app.inject({
        method: 'POST',
        url: `/api/plaza/events/${roda.id}/rsvp`,
        headers: { cookie: cookieB },
        payload: { attending: true, reminderEnabled: false },
      });
      expect(rsvpB.statusCode).toBe(200);
      expect(rsvpB.json<{ event: PlazaEventItem }>().event.rsvpCount).toBe(2);

      // Preferência emailEventReminder vem ligada por padrão
      const prefsA = (
        await ctx.app.inject({
          method: 'GET',
          url: '/api/notifications/preferences',
          headers: { cookie: cookieA },
        })
      ).json<NotificationPreferences>();
      expect(prefsA.emailEventReminder).toBe(true);

      // runEventReminders envia in-app + e-mail apenas para Alice e NÃO duplica
      const run1 = await ctx.notificationScheduler.runEventReminders(new Date());
      expect(run1.sentCount).toBe(1);
      expect(emailSpy.communityEmails).toHaveLength(1);
      expect(emailSpy.communityEmails[0]?.to).toBe('a@saas.local');
      expect(emailSpy.communityEmails[0]?.body).toContain('Horário de Brasília');
      expect(emailSpy.communityEmails[0]?.body).toContain('https://meet.example.com/vendas-b2b');

      const notifsA = await ctx.notificationRepo.listNotifications(memberA.id);
      expect(notifsA.some((n: NotificationItem) => n.kind === 'event_reminder')).toBe(true);
      const notifsB = await ctx.notificationRepo.listNotifications(memberB.id);
      expect(notifsB).toHaveLength(0);

      // Reexecução NÃO duplica
      const run2 = await ctx.notificationScheduler.runEventReminders(new Date());
      expect(run2.sentCount).toBe(0);
      expect(emailSpy.communityEmails).toHaveLength(1);

      // Cancelar RSVP reduz contagem
      const cancelB = await ctx.app.inject({
        method: 'POST',
        url: `/api/plaza/events/${roda.id}/rsvp`,
        headers: { cookie: cookieB },
        payload: { attending: false },
      });
      expect(cancelB.json<{ event: PlazaEventItem }>().event.rsvpCount).toBe(1);

      // LGPD export/delete inclui e remove eventRsvps
      const exportA = (
        await ctx.app.inject({
          method: 'GET',
          url: '/api/auth/me/export',
          headers: { cookie: cookieA },
        })
      ).json<UserDataExport>();
      expect(exportA.eventRsvps).toHaveLength(1);
      expect(exportA.eventRsvps?.[0]?.eventId).toBe(roda.id);

      await ctx.app.inject({
        method: 'DELETE',
        url: '/api/auth/me',
        headers: { cookie: cookieA },
        payload: { confirm: true },
      });
      const afterDelete = await ctx.plazaRepo.findEventById(roda.id);
      expect(afterDelete?.rsvpCount).toBe(0);

      // Membro comum não pode deletar evento de anfitriã (403); anfitriã pode (200)
      const badDel = await ctx.app.inject({
        method: 'DELETE',
        url: `/api/plaza/events/${roda.id}`,
        headers: { cookie: cookieB },
      });
      expect(badDel.statusCode).toBe(403);
      const okDel = await ctx.app.inject({
        method: 'DELETE',
        url: `/api/plaza/events/${roda.id}`,
        headers: { cookie: hostCookie },
      });
      expect(okDel.statusCode).toBe(200);
    } finally {
      await ctx.app.close();
    }
  });
});
