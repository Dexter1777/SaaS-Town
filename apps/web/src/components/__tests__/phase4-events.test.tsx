import {
  DEFAULT_NOTIFICATION_PREFERENCES,
  type NotificationItem,
  type NotificationPreferences,
  type PlazaEventItem,
} from '@saas-town/shared';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { socketClient } from '../../network/socketClient.js';
import { useSessionStore } from '../../store/useSessionStore.js';
import { AccountPrivacyModal } from '../AccountPrivacyModal.js';
import { NotificationsModal } from '../NotificationsModal.js';
import { PlazaEventsModal } from '../PlazaEventsModal.js';

const HOST_USER = {
  id: 'host-1',
  email: 'host@saas.com',
  emailVerified: true,
  displayName: 'Marina',
  role: 'member' as const,
  status: 'active' as const,
  skin: 'emerald' as const,
  intentTag: 'Founder',
  isHost: true,
  createdAt: new Date().toISOString(),
};

const EVENTS_FIXTURE: PlazaEventItem[] = [
  {
    id: 'ev-roda-1',
    title: 'Roda de Aquisição Orgânica',
    description: 'Troca prática sobre canais sem mídia paga.',
    category: null,
    startsAt: '2026-12-25T21:00:00.000Z',
    recurrence: null,
    createdBy: 'host-1',
    createdAt: new Date().toISOString(),
    format: 'roda_tematica',
    topic: 'marketing',
    durationMinutes: 60,
    timezone: 'America/Sao_Paulo',
    venueKind: 'plaza_mesa_2',
    venueStoreSlug: null,
    venueLabel: 'Praça Central · Mesa 2',
    externalUrl: null,
    rsvpCount: 6,
    viewerRsvped: false,
    viewerReminderEnabled: false,
  },
  {
    id: 'ev-clinica-1',
    title: 'Clínica de Onboarding · FlowCRM',
    description: 'Feedback ao vivo no fluxo de ativação.',
    category: null,
    startsAt: '2026-12-26T18:00:00.000Z',
    recurrence: null,
    createdBy: 'admin-1',
    createdAt: new Date().toISOString(),
    format: 'clinica_produto',
    topic: 'produto',
    durationMinutes: 45,
    timezone: 'America/Sao_Paulo',
    venueKind: 'store_office',
    venueStoreSlug: 'flowcrm',
    venueLabel: 'Escritório · FlowCRM',
    externalUrl: 'https://meet.example.com/clinica',
    rsvpCount: 4,
    viewerRsvped: false,
    viewerReminderEnabled: false,
  },
];

const MOCK_PREFS: NotificationPreferences = {
  ...DEFAULT_NOTIFICATION_PREFERENCES,
  updatedAt: new Date().toISOString(),
};

const REMINDER_NOTIFICATION: NotificationItem = {
  id: 'n-ev-1',
  kind: 'event_reminder',
  title: 'Encontro começa em breve',
  body: 'Roda de Aquisição Orgânica começa em 1 hora.',
  referenceType: 'plaza_event',
  referenceId: 'ev-roda-1',
  storeSlug: null,
  topic: 'marketing',
  readAt: null,
  createdAt: new Date().toISOString(),
};

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  useSessionStore.getState().setAuthUser(null);
  useSessionStore.getState().clearNotifications();
  useSessionStore.getState().closeModal();
});

describe('Plano Comunidade — Fase 4: Encontros', () => {
  it('PlazaEventsModal aplica filtros, exibe horário BRT, RSVP + lembrete, .ics, link externo, aviso >5 pessoas, Ir ao local e criação rápida para Anfitrião', async () => {
    const teleportLotSpy = vi.spyOn(socketClient, 'teleportLot').mockResolvedValue({
      ok: false,
      error: 'offline',
    });

    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url === '/api/plaza/events/ev-roda-1/rsvp' && init?.method === 'POST') {
        const body = JSON.parse(String(init.body)) as {
          attending: boolean;
          reminderEnabled?: boolean;
        };
        return Promise.resolve(
          new Response(
            JSON.stringify({
              event: {
                ...EVENTS_FIXTURE[0],
                rsvpCount: body.attending ? 7 : 6,
                viewerRsvped: body.attending,
                viewerReminderEnabled: body.reminderEnabled ?? true,
              },
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          ),
        );
      }
      if (url === '/api/plaza/events' && init?.method === 'POST') {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              event: {
                ...EVENTS_FIXTURE[0],
                id: 'ev-novo',
                title: 'Roda de Segurança',
                rsvpCount: 0,
              },
            }),
            { status: 201, headers: { 'Content-Type': 'application/json' } },
          ),
        );
      }
      return Promise.resolve(new Response('{}', { status: 200 }));
    });

    useSessionStore.getState().setAuthUser(HOST_USER);
    render(<PlazaEventsModal standaloneOpen initialEvents={EVENTS_FIXTURE} />);

    // Horário em Brasília + aviso > 5 pessoas + link .ics + link externo seguro
    expect(screen.getAllByText(/\(Brasília\)/i).length).toBe(2);
    expect(screen.getByText(/Acima de 5 pessoas/i)).toBeTruthy();
    expect(screen.getAllByRole('link', { name: 'Baixar .ics' })[0]?.getAttribute('href')).toBe(
      '/api/plaza/events/ev-roda-1/ics',
    );
    expect(screen.getByRole('link', { name: /Abrir sala externa/i }).getAttribute('href')).toBe(
      'https://meet.example.com/clinica',
    );

    // Filtro por formato
    fireEvent.click(screen.getByRole('button', { name: 'Clínica de produto' }));
    expect(screen.getByText('Clínica de Onboarding · FlowCRM')).toBeTruthy();
    expect(screen.queryByText('Roda de Aquisição Orgânica')).toBeNull();

    // Ir ao local (escritório de loja)
    fireEvent.click(screen.getByRole('button', { name: 'Ir ao local' }));
    expect(teleportLotSpy).toHaveBeenCalledWith({ storeSlug: 'flowcrm' });

    // Volta para Todos e confirma RSVP + alterna lembrete
    fireEvent.click(screen.getByRole('button', { name: 'Todos' }));
    fireEvent.click(screen.getAllByRole('button', { name: 'Vou participar' })[0] as HTMLElement);
    expect(await screen.findByRole('button', { name: 'Confirmado ✓' })).toBeTruthy();
    const reminderCheckbox = screen.getByLabelText('Lembrar 1h antes') as HTMLInputElement;
    expect(reminderCheckbox.checked).toBe(true);
    fireEvent.click(reminderCheckbox);
    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        '/api/plaza/events/ev-roda-1/rsvp',
        expect.objectContaining({
          method: 'POST',
          body: JSON.stringify({ attending: true, reminderEnabled: false }),
        }),
      );
    });

    // Formulário rápido de Anfitrião
    fireEvent.click(screen.getByRole('button', { name: '+ Agendar encontro' }));
    fireEvent.change(screen.getByLabelText('Título do encontro'), {
      target: { value: 'Roda de Segurança' },
    });
    fireEvent.change(screen.getByLabelText('Data e hora (Brasília)'), {
      target: { value: '2026-12-28T19:00' },
    });
    fireEvent.change(screen.getByLabelText('Descrição do encontro'), {
      target: { value: 'Checklist rápido de segurança para SaaS.' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Publicar encontro' }));
    expect(await screen.findByText('Roda de Segurança')).toBeTruthy();
  });

  it('AccountPrivacyModal exibe toggle "Lembrete de encontros" ativo por padrão', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation((input) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url === '/api/profile/topics') {
        return Promise.resolve(
          new Response(JSON.stringify({ offer: [], need: [], helpfulRepliesCount: 0 }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          }),
        );
      }
      if (url === '/api/notifications/preferences') {
        return Promise.resolve(
          new Response(JSON.stringify({ preferences: MOCK_PREFS }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          }),
        );
      }
      return Promise.resolve(new Response('{}', { status: 200 }));
    });

    useSessionStore.getState().setAuthUser(HOST_USER);
    useSessionStore.getState().openModal('account');
    render(<AccountPrivacyModal />);

    const checkbox = (await screen.findByRole('checkbox', {
      name: /Lembrete de encontros/i,
    })) as HTMLInputElement;
    expect(checkbox.checked).toBe(true);
  });

  it('NotificationsModal abre plaza_events ao clicar em notificação event_reminder', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url === '/api/notifications') {
        return Promise.resolve(
          new Response(JSON.stringify({ notifications: [REMINDER_NOTIFICATION], unreadCount: 1 }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          }),
        );
      }
      if (url === '/api/notifications/n-ev-1/read' && init?.method === 'POST') {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              notification: { ...REMINDER_NOTIFICATION, readAt: new Date().toISOString() },
              unreadCount: 0,
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          ),
        );
      }
      return Promise.resolve(new Response('{}', { status: 200 }));
    });

    useSessionStore.getState().setAuthUser(HOST_USER);
    useSessionStore.getState().openModal('notifications');
    render(<NotificationsModal />);

    fireEvent.click(await screen.findByText('Encontro começa em breve'));
    await waitFor(() => {
      expect(useSessionStore.getState().activeModal).toBe('plaza_events');
    });
  });
});
