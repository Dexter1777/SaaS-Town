import type { PlazaEventItem, PlazaRequestItem, VoiceInvitePayload } from '@saas-town/shared';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useSessionStore } from '../../store/useSessionStore.js';
import { useVoiceStore } from '../../store/useVoiceStore.js';
import { voiceTransport } from '../../voice/WebRTCVoiceTransport.js';
import { PlazaEventsModal } from '../PlazaEventsModal.js';
import { PlazaRequestsModal } from '../PlazaRequestsModal.js';
import { VoiceInviteToast } from '../VoiceInviteToast.js';

const MOCK_INVITE: VoiceInvitePayload = {
  inviteId: 'inv-1',
  voiceRoomId: 'voice:plaza:mesa-1',
  roomLabel: 'Mesa de Voz 1',
  fromActorKey: 'actor-alice',
  fromDisplayName: 'Alice',
  participants: [
    {
      actorKey: 'actor-alice',
      displayName: 'Alice',
      skin: 'coral',
      muted: false,
      joinedAt: new Date().toISOString(),
    },
    {
      actorKey: 'actor-bruno',
      displayName: 'Bruno',
      skin: 'emerald',
      muted: false,
      joinedAt: new Date().toISOString(),
    },
  ],
  createdAt: new Date().toISOString(),
};

const MOCK_REQUESTS: PlazaRequestItem[] = [
  {
    id: 'req-1',
    authorId: 'user-a',
    authorName: 'Carlos',
    title: 'Procuro CRM leve com WhatsApp',
    description: 'Equipe comercial de 4 pessoas precisa de funil simples.',
    category: 'CRM',
    kind: 'procurando',
    topic: 'vendas',
    status: 'open',
    helpfulReplyId: null,
    createdAt: new Date().toISOString(),
    replies: [
      {
        id: 'rep-1',
        requestId: 'req-1',
        authorId: 'user-b',
        authorName: 'Marina',
        storeId: 'store-flow',
        storeSlug: 'flowcrm',
        storeName: 'FlowCRM',
        message: 'Vale testar o FlowCRM para funil Kanban.',
        createdAt: new Date().toISOString(),
        isHelpful: false,
        markedHelpfulAt: null,
      },
    ],
  },
];

const MOCK_EVENTS: PlazaEventItem[] = [
  {
    id: 'ev-hh',
    title: 'Happy Hour de Founders — Praça Central',
    description: 'Encontro semanal aberto para trocar aprendizados.',
    category: 'Networking',
    startsAt: new Date().toISOString(),
    recurrence: 'Semanal · Quintas 18h',
    createdBy: 'admin',
    createdAt: new Date().toISOString(),
    format: 'encontro_comunidade',
    topic: null,
    durationMinutes: 60,
    timezone: 'America/Sao_Paulo',
    venueKind: 'plaza_mesa_1',
    venueStoreSlug: null,
    venueLabel: 'Praça Central · Mesa 1',
    externalUrl: null,
    rsvpCount: 0,
  },
];

let getUserMediaMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
  getUserMediaMock = vi.fn().mockResolvedValue({
    getTracks: () => [],
    getAudioTracks: () => [],
  });
  Object.defineProperty(navigator, 'mediaDevices', {
    configurable: true,
    value: {
      getUserMedia: getUserMediaMock,
    },
  });
  voiceTransport.bindSender({
    emitInvite: vi.fn(),
    emitAccept: vi.fn(),
    emitDecline: vi.fn(),
    emitLeave: vi.fn(),
    emitMuteState: vi.fn(),
    emitOffer: vi.fn(),
    emitAnswer: vi.fn(),
    emitIce: vi.fn(),
  });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  voiceTransport.stopAll();
  useVoiceStore.getState().setPendingInvite(null);
  useVoiceStore.getState().resetActiveCall();
  useSessionStore.getState().setAuthUser(null);
  useSessionStore.getState().closeModal();
});

describe('Fase 3 — Voz consentida (Regra 1), Praça Central e Eventos', () => {
  it('REGRA 1: receber convite de voz e clicar em Recusar faz 0 chamadas a getUserMedia; Aceitar chama getUserMedia apenas após confirmação', async () => {
    useSessionStore.getState().setAuthUser({
      id: 'user-1',
      email: 'visitor@saas.com',
      emailVerified: true,
      displayName: 'Visitante',
      role: 'member',
      status: 'active',
      skin: 'indigo',
      intentTag: 'Founder',
      createdAt: new Date().toISOString(),
    });

    useVoiceStore.getState().setPendingInvite(MOCK_INVITE);
    const { rerender } = render(<VoiceInviteToast />);

    // Prévia de participantes + aviso de privacidade de IP
    expect(screen.getAllByText(/Alice/i).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText(/Bruno/i)).toBeTruthy();
    expect(screen.getByText(/endereço IP/i)).toBeTruthy();
    expect(getUserMediaMock).not.toHaveBeenCalled();

    // Recusar -> ZERO chamadas a getUserMedia
    fireEvent.click(screen.getByRole('button', { name: 'Recusar' }));
    expect(getUserMediaMock).not.toHaveBeenCalled();

    // Novo convite estando em outra chamada -> exibe botão "Trocar para esta chamada"
    useVoiceStore.getState().setActiveRoom({
      voiceRoomId: 'voice:office:flowcrm',
      roomLabel: 'Escritório FlowCRM',
      participants: [],
    });
    useVoiceStore.getState().setPendingInvite(MOCK_INVITE);
    rerender(<VoiceInviteToast />);

    const switchBtn = screen.getByRole('button', { name: /Trocar para esta chamada/i });
    expect(switchBtn).toBeTruthy();
    expect(getUserMediaMock).not.toHaveBeenCalled();

    // Somente ao confirmar explicitamente o Aceite/Troca é que o microfone é solicitado
    fireEvent.click(switchBtn);
    await waitFor(() => {
      expect(getUserMediaMock).toHaveBeenCalledTimes(1);
    });
    expect(getUserMediaMock).toHaveBeenCalledWith({ audio: true });
  });

  it('PlazaRequestsModal exibe pedidos, respostas com link de loja e exige login para publicar', () => {
    render(<PlazaRequestsModal standaloneOpen initialRequests={MOCK_REQUESTS} />);

    expect(screen.getByText('Procuro CRM leve com WhatsApp')).toBeTruthy();
    expect(screen.getByText('Vale testar o FlowCRM para funil Kanban.')).toBeTruthy();
    expect(screen.getByRole('link', { name: /FlowCRM/i }).getAttribute('href')).toBe(
      '/loja/flowcrm',
    );
    expect(screen.getByRole('button', { name: /Entrar para publicar/i })).toBeTruthy();
  });

  it('PlazaEventsModal exibe o Happy Hour semanal fixo da Praça Central', () => {
    render(<PlazaEventsModal standaloneOpen initialEvents={MOCK_EVENTS} />);

    expect(screen.getByText('Happy Hour de Founders — Praça Central')).toBeTruthy();
    expect(screen.getByText('Semanal · Quintas 18h')).toBeTruthy();
  });
});
