import {
  type ActiveBillboardSlot,
  DEFAULT_NOTIFICATION_PREFERENCES,
  type NotificationItem,
  type NotificationPreferences,
} from '@saas-town/shared';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { UnsubscribePage } from '../../pages/UnsubscribePage.js';
import { parseLocation } from '../../router.js';
import { useSessionStore } from '../../store/useSessionStore.js';
import { AccountPrivacyModal } from '../AccountPrivacyModal.js';
import { NotificationsModal } from '../NotificationsModal.js';
import { OutdoorCardModal } from '../OutdoorCardModal.js';

const MOCK_USER = {
  id: 'user-notif-1',
  email: 'ana@saas.com',
  emailVerified: true,
  displayName: 'Ana',
  role: 'member' as const,
  status: 'active' as const,
  skin: 'indigo' as const,
  intentTag: 'Founder',
  createdAt: new Date().toISOString(),
};

const MOCK_NOTIFICATIONS: NotificationItem[] = [
  {
    id: 'n-1',
    kind: 'plaza_reply',
    title: 'Bruno respondeu seu pedido',
    body: 'Tente validar com 10 entrevistas antes de escalar.',
    referenceType: 'plaza_request',
    referenceId: 'req-42',
    storeSlug: null,
    topic: 'marketing',
    readAt: null,
    createdAt: new Date().toISOString(),
  },
  {
    id: 'n-2',
    kind: 'store_question_answer',
    title: 'FlowCRM respondeu sua pergunta',
    body: 'Sim, temos integração via webhook.',
    referenceType: 'store_question',
    referenceId: 'q-9',
    storeSlug: 'flowcrm',
    topic: null,
    readAt: new Date().toISOString(),
    createdAt: new Date().toISOString(),
  },
];

const MOCK_PREFS: NotificationPreferences = {
  ...DEFAULT_NOTIFICATION_PREFERENCES,
  updatedAt: new Date().toISOString(),
};

const UNANSWERED_OUTDOOR: ActiveBillboardSlot = {
  slotId: 'bb-tower-east-plaza',
  x: 1000,
  y: 668,
  kind: 'tower',
  defaultLabel: 'Anuncie Aqui',
  storeId: null,
  storeSlug: null,
  storeName: 'Sem resposta 48h+',
  accentColor: '#f59e0b',
  tagline: 'Alguém indica checklist de LGPD para MVP?',
  isNew: false,
  contentKind: 'unanswered_request',
  plazaRequestId: 'req-lgpd-48h',
  plazaRequestTopic: 'juridico',
  unansweredHours: 52,
};

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  useSessionStore.getState().setAuthUser(null);
  useSessionStore.getState().clearNotifications();
  useSessionStore.getState().setFocusedPlazaRequestId(null);
  useSessionStore.getState().setSelectedOutdoor(null);
  useSessionStore.getState().closeModal();
});

describe('Plano Comunidade — Fase 2: Ninguém fica sem resposta', () => {
  it('NotificationsModal exibe lista, contador de não lidas, marca todas como lidas e abre Mural focado ao clicar em plaza_reply', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url === '/api/notifications') {
        return Promise.resolve(
          new Response(JSON.stringify({ notifications: MOCK_NOTIFICATIONS, unreadCount: 1 }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          }),
        );
      }
      if (url === '/api/notifications/n-1/read' && init?.method === 'POST') {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              notification: { ...MOCK_NOTIFICATIONS[0], readAt: new Date().toISOString() },
              unreadCount: 0,
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          ),
        );
      }
      if (url === '/api/notifications/read-all' && init?.method === 'POST') {
        return Promise.resolve(
          new Response(JSON.stringify({ unreadCount: 0 }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          }),
        );
      }
      return Promise.resolve(new Response('{}', { status: 200 }));
    });

    useSessionStore.getState().setAuthUser(MOCK_USER);
    useSessionStore.getState().openModal('notifications');
    render(<NotificationsModal />);

    expect(await screen.findByText('Bruno respondeu seu pedido')).toBeTruthy();
    expect(screen.getByText('1 não lido')).toBeTruthy();

    // Marcar todas como lidas
    fireEvent.click(screen.getByRole('button', { name: 'Marcar todas como lidas' }));
    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        '/api/notifications/read-all',
        expect.objectContaining({ method: 'POST', credentials: 'include' }),
      );
      expect(useSessionStore.getState().unreadNotificationsCount).toBe(0);
    });

    // Clicar em plaza_reply abre Mural focado
    useSessionStore.getState().setNotificationsState(MOCK_NOTIFICATIONS, 1);
    fireEvent.click(screen.getByText('Bruno respondeu seu pedido'));
    await waitFor(() => {
      expect(useSessionStore.getState().focusedPlazaRequestId).toBe('req-42');
      expect(useSessionStore.getState().activeModal).toBe('plaza_requests');
    });
  });

  it('AccountPrivacyModal exibe preferências de e-mail com resumo semanal desligado por padrão e nota de agrupamento diário', async () => {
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

    useSessionStore.getState().setAuthUser(MOCK_USER);
    useSessionStore.getState().openModal('account');
    render(<AccountPrivacyModal />);

    expect(await screen.findByText('Notificações por e-mail')).toBeTruthy();
    expect(screen.getByText(/Agrupado em no máximo 1 e-mail por dia/i)).toBeTruthy();
    const weeklyCheckbox = screen.getByRole('checkbox', {
      name: /Resumo semanal/i,
    }) as HTMLInputElement;
    const topicCheckbox = screen.getByRole('checkbox', {
      name: /Novo pedido em tema que ofereço/i,
    }) as HTMLInputElement;
    expect(weeklyCheckbox.checked).toBe(false);
    expect(topicCheckbox.checked).toBe(true);
  });

  it('OutdoorCardModal exibe destaque "Sem resposta há 52h+" e botão "Responder no Mural"', () => {
    useSessionStore.getState().setSelectedOutdoor(UNANSWERED_OUTDOOR);
    render(<OutdoorCardModal />);

    expect(screen.getByText('Sem resposta há 52h+')).toBeTruthy();
    expect(screen.getByText('Jurídico')).toBeTruthy();
    expect(screen.getByText('Alguém indica checklist de LGPD para MVP?')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Responder no Mural' }));
    expect(useSessionStore.getState().focusedPlazaRequestId).toBe('req-lgpd-48h');
    expect(useSessionStore.getState().activeModal).toBe('plaza_requests');
    expect(useSessionStore.getState().selectedOutdoor).toBeNull();
  });

  it('UnsubscribePage confirma cancelamento, trata token ausente/inválido e rota parseLocation reconhece /cancelar-notificacoes', async () => {
    expect(parseLocation('/cancelar-notificacoes', '?token=abc123')).toEqual({
      kind: 'unsubscribe',
      token: 'abc123',
    });

    const { rerender } = render(<UnsubscribePage token={null} />);
    expect(screen.getByRole('alert').textContent).toMatch(/Link inválido/i);

    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          ok: true,
          scope: 'topic_request',
          preferences: { ...MOCK_PREFS, emailTopicDigest: false },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );
    rerender(<UnsubscribePage token="valid-hmac-token" />);
    expect(await screen.findByText(/resumo diário de pedidos nos seus temas/i)).toBeTruthy();
  });
});
