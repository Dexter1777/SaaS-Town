import {
  type AdminReportItem,
  type AdminStoreReviewItem,
  DEFAULT_FEATURE_FLAGS,
  type PublicStoreDetail,
  type StoreDashboardResponse,
} from '@saas-town/shared';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useChatStore } from '../../store/useChatStore.js';
import { useSessionStore } from '../../store/useSessionStore.js';
import { AdminPanelModal } from '../AdminPanelModal.js';
import { FounderDashboardModal } from '../FounderDashboardModal.js';
import { GuestEntryModal } from '../GuestEntryModal.js';
import { PlayerActionMenu } from '../PlayerActionMenu.js';
import { StoreKioskModal } from '../StoreKioskModal.js';

const REAL_STORE: PublicStoreDetail = {
  id: 'store-real-f0',
  slug: 'comunidade-saas',
  name: 'ComunidadeSaaS',
  tagline: 'Troca aberta entre founders.',
  description: 'Descrição de exemplo.',
  highlights: ['Aberto', 'Colaborativo', 'Sem venda fria'],
  streetId: 'vendas-marketing',
  streetName: 'Vendas & Marketing',
  lotIndex: 1,
  category: 'Comunidade',
  websiteUrl: 'https://comunidade.example.com',
  demoUrl: null,
  accentColor: '#0ea5e9',
  isDemo: false,
  couponDescription: '20% off',
  hasInterior: true,
};

const PENDING_STORE: AdminStoreReviewItem = {
  id: 'store-pending-1',
  ownerId: 'owner-1',
  ownerEmail: 'founder@saas.com',
  ownerDisplayName: 'Marina',
  slug: 'novosaas',
  name: 'NovoSaaS',
  tagline: 'Novo produto.',
  description: 'Descrição.',
  highlights: ['Rápido'],
  streetId: 'ia-dados',
  streetName: 'IA & Dados',
  lotIndex: 1,
  category: 'IA',
  websiteUrl: 'https://novosaas.example.com',
  demoUrl: null,
  accentColor: '#10b981',
  logoUrl: null,
  outdoorTagline: null,
  profileTags: ['IA'],
  couponCode: null,
  couponDescription: null,
  status: 'pending',
  isDemo: false,
  hasInterior: true,
  pendingChanges: null,
  approvedAt: null,
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
};

const CHAT_REPORT: AdminReportItem = {
  id: 'rep-chat-1',
  reporterKey: 'guest:r1',
  targetType: 'chat_message',
  targetId: 'msg-123',
  targetActorKey: 'guest:bad1',
  contextSnapshot: 'Mensagem autoritativa capturada no servidor',
  reason: 'Spam ou propaganda abusiva',
  status: 'open',
  createdAt: new Date().toISOString(),
};

const DASHBOARD_RESPONSE: StoreDashboardResponse = {
  store: {
    ...PENDING_STORE,
    id: 'store-real-f0',
    status: 'approved',
    approvedAt: new Date().toISOString(),
  },
  periods: {
    '7d': {
      visits: 12,
      outdoorClicks: 4,
      demoClicks: 3,
      websiteClicks: 2,
      couponClaims: 1,
      recommendations: 5,
      leads: 2,
      visitToLeadRate: 16.7,
    },
    '30d': {
      visits: 40,
      outdoorClicks: 9,
      demoClicks: 7,
      websiteClicks: 5,
      couponClaims: 3,
      recommendations: 11,
      leads: 4,
      visitToLeadRate: 10,
    },
    total: {
      visits: 50,
      outdoorClicks: 10,
      demoClicks: 8,
      websiteClicks: 6,
      couponClaims: 3,
      recommendations: 12,
      leads: 5,
      visitToLeadRate: 10,
    },
  },
  inbox: [
    {
      id: 'lead-legacy-1',
      storeId: 'store-real-f0',
      kind: 'lead',
      authorName: 'Cliente Antigo',
      message: 'Lead legado oculto no modo Comunidade.',
      shareEmail: true,
      contactEmail: 'legacy@saas.com',
      answer: null,
      status: 'open',
      isHidden: false,
      createdAt: new Date().toISOString(),
      answeredAt: null,
    },
    {
      id: 'q-public-1',
      storeId: 'store-real-f0',
      kind: 'question',
      authorName: 'Visitante',
      message: 'Tem integração por webhook?',
      shareEmail: false,
      contactEmail: null,
      answer: null,
      status: 'open',
      isHidden: false,
      createdAt: new Date().toISOString(),
      answeredAt: null,
    },
  ],
};

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  useSessionStore.getState().setFeatures(DEFAULT_FEATURE_FLAGS);
  useSessionStore.getState().setAuthUser(null);
  useSessionStore.getState().closeModal();
  useSessionStore.getState().closeProfileModal();
  useChatStore.getState().closeKiosk();
  useChatStore.getState().closeTargetMenu();
});

describe('Plano Comunidade — Fase 0: Segurança e Limpeza', () => {
  it('GuestEntryModal bloqueia apelidos reservados ("Admin", "Moderador", "4dm1n") com feedback pt-BR', async () => {
    useSessionStore.getState().openProfileModal();
    render(<GuestEntryModal />);

    const input = screen.getByLabelText(/Nome ou apelido/i);
    const submitBtn = screen.getByRole('button', { name: /Entrar na cidade|Salvar perfil/i });

    for (const badName of ['Admin', 'Moderador', '4dm1n']) {
      fireEvent.change(input, { target: { value: badName } });
      fireEvent.click(submitBtn);
      expect(await screen.findByText(/Este apelido é reservado pela moderação/i)).toBeTruthy();
      expect(useSessionStore.getState().isProfileModalOpen).toBe(true);
    }

    fireEvent.change(input, { target: { value: 'Camila' } });
    fireEvent.click(submitBtn);
    expect(useSessionStore.getState().displayName).toBe('Camila');
    expect(useSessionStore.getState().isProfileModalOpen).toBe(false);
  });

  it('AdminPanelModal exibe aviso de posse de domínio, rejeita loja nova com motivo e oferece expulsar/suspender em denúncias de chat', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url === '/api/admin/stores' && (!init?.method || init.method === 'GET')) {
        return Promise.resolve(
          new Response(JSON.stringify({ stores: [PENDING_STORE] }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          }),
        );
      }
      if (url === `/api/admin/stores/${PENDING_STORE.id}` && init?.method === 'PATCH') {
        return Promise.resolve(
          new Response(JSON.stringify({ store: { ...PENDING_STORE, status: 'inactive' } }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          }),
        );
      }
      if (url === '/api/admin/reports') {
        return Promise.resolve(
          new Response(JSON.stringify({ reports: [CHAT_REPORT] }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          }),
        );
      }
      if (url === '/api/admin/users') {
        return Promise.resolve(
          new Response(JSON.stringify({ users: [] }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          }),
        );
      }
      if (url === '/api/plaza/events') {
        return Promise.resolve(
          new Response(JSON.stringify({ events: [] }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          }),
        );
      }
      if (url === '/api/town/state') {
        return Promise.resolve(
          new Response(JSON.stringify({ lots: [] }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          }),
        );
      }
      return Promise.resolve(new Response('{}', { status: 200 }));
    });

    useSessionStore.getState().setAuthUser({
      id: 'admin-1',
      email: 'admin@saastown.com',
      emailVerified: true,
      displayName: 'Admin Oficial',
      role: 'admin',
      status: 'active',
      skin: 'indigo',
      intentTag: 'Moderação',
      createdAt: new Date().toISOString(),
    });
    useSessionStore.getState().openModal('admin');

    render(<AdminPanelModal />);

    expect(await screen.findByText(/não verifica posse do domínio informado/i)).toBeTruthy();
    expect(screen.getByText('NovoSaaS')).toBeTruthy();

    // Rejeitar loja nova exige motivo
    fireEvent.click(screen.getByRole('button', { name: 'Rejeitar loja' }));
    fireEvent.change(screen.getByLabelText('Motivo da rejeição'), {
      target: { value: 'Site fora do ar no momento da análise.' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar rejeição' }));

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        `/api/admin/stores/${PENDING_STORE.id}`,
        expect.objectContaining({
          method: 'PATCH',
          body: JSON.stringify({
            action: 'reject',
            reason: 'Site fora do ar no momento da análise.',
          }),
        }),
      );
    });

    // Aba Denúncias -> chat_message mostra Expulsar e Suspender temporariamente
    fireEvent.click(screen.getByRole('button', { name: /Denúncias/i }));
    expect(await screen.findByRole('button', { name: 'Expulsar' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Suspender temporariamente' })).toBeTruthy();
  });

  it('Com DEFAULT_FEATURE_FLAGS (todos false): oculta voz na rua, lead privado, cupom e taxa de conversão mantendo pergunta pública', async () => {
    useSessionStore.getState().setFeatures(DEFAULT_FEATURE_FLAGS);
    useSessionStore.getState().setAuthUser({
      id: 'user-f0',
      email: 'member@saas.com',
      emailVerified: true,
      displayName: 'Lucas',
      role: 'member',
      status: 'active',
      skin: 'emerald',
      intentTag: 'Founder',
      createdAt: new Date().toISOString(),
    });

    // 1. PlayerActionMenu oculta convite de voz na rua
    useChatStore.getState().openPlayerMenu({
      type: 'user',
      actorKey: 'guest:other-1',
      displayName: 'João',
      skin: 'amber',
    });
    const { unmount: unmountMenu } = render(<PlayerActionMenu />);
    expect(screen.queryByRole('button', { name: /Convidar para voz/i })).toBeNull();
    unmountMenu();

    // 2. StoreKioskModal oculta lead privado e cupom, mantendo pergunta pública
    useChatStore.getState().openKiosk('reception', REAL_STORE.slug);
    const { rerender, unmount: unmountKiosk } = render(
      <StoreKioskModal initialStore={REAL_STORE} />,
    );
    expect(screen.queryByRole('button', { name: /Enviar lead privado/i })).toBeNull();
    expect(screen.getByRole('button', { name: /Enviar pergunta pública/i })).toBeTruthy();

    useChatStore.getState().openKiosk('kiosk_coupon', REAL_STORE.slug);
    rerender(<StoreKioskModal initialStore={REAL_STORE} />);
    expect(screen.queryByRole('button', { name: /Resgatar cupom/i })).toBeNull();
    expect(screen.getByText(/cupons estão desativados/i)).toBeTruthy();
    unmountKiosk();

    // 3. FounderDashboardModal oculta visitToLeadRate, cupons e leads privados
    vi.spyOn(globalThis, 'fetch').mockImplementation((input) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url === '/api/founder/stores') {
        return Promise.resolve(
          new Response(JSON.stringify({ stores: [DASHBOARD_RESPONSE.store] }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          }),
        );
      }
      if (url.includes('/dashboard')) {
        return Promise.resolve(
          new Response(JSON.stringify(DASHBOARD_RESPONSE), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          }),
        );
      }
      return Promise.resolve(new Response('{}', { status: 200 }));
    });

    useSessionStore.getState().openModal('founder_dashboard');
    render(<FounderDashboardModal />);

    expect(await screen.findByText('Visitas na loja')).toBeTruthy();
    expect(screen.getByText('Recomendações')).toBeTruthy();
    expect(screen.queryByText(/Taxa visita → lead/i)).toBeNull();
    expect(screen.queryByText(/Cupons resgatados/i)).toBeNull();
    expect(screen.queryByText(/Leads privados/i)).toBeNull();

    // Inbox filtra leads legados quando !features.privateLeads, mantendo perguntas públicas
    fireEvent.click(screen.getByRole('button', { name: /Caixa de Entrada \(1\)/i }));
    expect(screen.getByText('Tem integração por webhook?')).toBeTruthy();
    expect(screen.queryByText('Lead legado oculto no modo Comunidade.')).toBeNull();
    expect(screen.queryByText('legacy@saas.com')).toBeNull();
  });
});
