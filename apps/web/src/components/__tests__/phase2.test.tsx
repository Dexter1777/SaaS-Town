import {
  CONSENT_POLICY_VERSION,
  DEFAULT_FEATURE_FLAGS,
  type PublicStoreDetail,
} from '@saas-town/shared';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PrivacyPage } from '../../pages/PrivacyPage.js';
import { TermsPage } from '../../pages/TermsPage.js';
import { useChatStore } from '../../store/useChatStore.js';
import { useSessionStore } from '../../store/useSessionStore.js';
import { AuthModal } from '../AuthModal.js';
import { StoreKioskModal } from '../StoreKioskModal.js';

const REAL_STORE: PublicStoreDetail = {
  id: 'store-real-1',
  slug: 'leadsflow',
  name: 'LeadsFlow',
  tagline: 'Cadência comercial automática para equipes SaaS.',
  description: 'Aumente a conversão do seu funil B2B.',
  highlights: ['Cadências multicanal', 'Relatórios em tempo real', 'Integração nativa'],
  streetId: 'vendas-marketing',
  streetName: 'Vendas & Marketing',
  lotIndex: 1,
  category: 'Vendas',
  websiteUrl: 'https://leadsflow.example.com',
  demoUrl: 'https://leadsflow.example.com/demo',
  accentColor: '#10b981',
  isDemo: false,
  couponDescription: '20% off nos 3 primeiros meses',
  hasInterior: true,
};

const DEMO_STORE: PublicStoreDetail = {
  id: 'store-demo-1',
  slug: 'flowcrm',
  name: 'FlowCRM',
  tagline: 'Pipeline comercial simples para equipes SaaS.',
  description: 'Loja demonstração.',
  highlights: ['Kanban visual', 'WhatsApp', 'Alertas'],
  streetId: 'vendas-marketing',
  streetName: 'Vendas & Marketing',
  lotIndex: 0,
  category: 'CRM',
  websiteUrl: 'https://example.com/flowcrm-demo',
  demoUrl: 'https://example.com/flowcrm-demo/tour',
  accentColor: '#3b82f6',
  isDemo: true,
  couponDescription: 'Benefício ilustrativo indisponível em loja demonstração.',
  hasInterior: true,
};

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  useChatStore.getState().closeKiosk();
  useSessionStore.getState().closeModal();
  useSessionStore.getState().setAuthUser(null);
  useSessionStore.getState().setFeatures(DEFAULT_FEATURE_FLAGS);
});

describe('Fase 2 — Privacidade, Termos, Auth e Interações em Loja', () => {
  it('PrivacyPage e TermsPage exibem versão v1.0-2026-12, retenção 12m/6m e direitos LGPD', () => {
    const { unmount } = render(<PrivacyPage />);
    expect(
      screen.getByRole('heading', { level: 1, name: /Política de Privacidade/i }),
    ).toBeTruthy();
    expect(screen.getByText(CONSENT_POLICY_VERSION)).toBeTruthy();
    expect(screen.getByText(/12 meses/i)).toBeTruthy();
    expect(screen.getByText(/6 meses/i)).toBeTruthy();
    expect(screen.getAllByText(/guestId/i).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText(/Exclusão definitiva/i)).toBeTruthy();
    unmount();

    render(<TermsPage />);
    expect(screen.getByRole('heading', { level: 1, name: /Termos de Uso/i })).toBeTruthy();
    expect(screen.getByText(CONSENT_POLICY_VERSION)).toBeTruthy();
    expect(screen.getByText(/12 meses para analytics e 6 meses/i)).toBeTruthy();
  });

  it('AuthModal exige aceite obrigatório dos Termos e Privacidade no cadastro', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    useSessionStore.getState().openModal('auth', { authMode: 'register' });

    render(<AuthModal />);

    fireEvent.change(screen.getByLabelText(/Nome ou apelido/i), { target: { value: 'Ana' } });
    fireEvent.change(screen.getByLabelText(/^E-mail$/i), { target: { value: 'ana@saas.com' } });
    fireEvent.change(screen.getByLabelText(/Senha/i), { target: { value: 'senhaSegura123' } });

    const submitButtons = screen.getAllByRole('button', { name: 'Criar conta' });
    const submitBtn = submitButtons.find((btn) => btn.getAttribute('type') === 'submit');
    if (!submitBtn) {
      throw new Error('Botão submit Criar conta não encontrado');
    }
    fireEvent.click(submitBtn);

    // Exige os dois checkboxes antes de disparar requisição
    expect(
      await screen.findByText(/aceitar os Termos de Uso e a Política de Privacidade/i),
    ).toBeTruthy();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('StoreKioskModal em loja real alterna Pergunta vs Lead (exigindo checkbox de e-mail para Lead) e só revela cupom após resgate', async () => {
    useSessionStore.getState().setFeatures({
      streetVoice: false,
      coupons: true,
      privateLeads: true,
      conversionMetrics: true,
    });
    useSessionStore.getState().setAuthUser({
      id: 'user-1',
      email: 'visitante@saas.com',
      emailVerified: true,
      displayName: 'Visitante Logado',
      role: 'member',
      status: 'active',
      skin: 'emerald',
      intentTag: 'Procurando CRM',
      createdAt: new Date().toISOString(),
    });

    // 1. Balcão 24/7 em loja real: exige consentimento de e-mail para Lead
    useChatStore.getState().openKiosk('reception', REAL_STORE.slug);
    const { rerender } = render(<StoreKioskModal initialStore={REAL_STORE} />);

    fireEvent.click(screen.getByRole('button', { name: /Enviar lead privado/i }));
    const checkbox = screen.getByLabelText(
      /Compartilhar meu e-mail com o time deste SaaS para retorno/i,
    );
    expect(checkbox).toBeTruthy();

    fireEvent.change(screen.getByLabelText(/mensagem privada/i), {
      target: { value: 'Quero agendar uma demonstração.' },
    });
    const leadSubmit = screen
      .getAllByRole('button', { name: /^Enviar lead privado$/i })
      .find((btn) => btn.getAttribute('type') === 'submit');
    if (!leadSubmit) {
      throw new Error('Botão submit de lead não encontrado');
    }
    fireEvent.click(leadSubmit);
    expect(
      await screen.findByText(/Marque o consentimento de compartilhamento de e-mail/i),
    ).toBeTruthy();

    // 2. Cupom em loja real: código nunca aparece antes do resgate; aparece após clicar em Resgatar cupom
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          storeId: REAL_STORE.id,
          couponCode: 'SAASTOWN20',
          couponDescription: REAL_STORE.couponDescription,
          claimedAt: new Date().toISOString(),
          alreadyClaimed: false,
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    useChatStore.getState().openKiosk('kiosk_coupon', REAL_STORE.slug);
    rerender(<StoreKioskModal initialStore={REAL_STORE} />);

    expect(screen.queryByText('SAASTOWN20')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Resgatar cupom/i }));

    await waitFor(() => {
      expect(screen.getByText('SAASTOWN20')).toBeTruthy();
    });
    expect(fetchMock).toHaveBeenCalledWith(
      `/api/stores/${REAL_STORE.id}/coupon/claim`,
      expect.objectContaining({ method: 'POST', credentials: 'include' }),
    );
  });

  it('StoreKioskModal em loja demo bloqueia lead e exibe selo Loja demonstração', () => {
    useChatStore.getState().openKiosk('reception', DEMO_STORE.slug);
    render(<StoreKioskModal initialStore={DEMO_STORE} />);

    expect(screen.getByText('Loja demonstração')).toBeTruthy();
    expect(screen.getByText(/Loja demonstração — sem captação de leads reais/i)).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Enviar lead privado/i })).toBeNull();
  });
});
