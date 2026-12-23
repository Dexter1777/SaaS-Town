import { DEFAULT_FEATURE_FLAGS } from '@saas-town/shared';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildDemoFallbackStores } from '../../network/apiClient.js';
import { StorePublicPage } from '../../pages/StorePublicPage.js';
import { StoresListPage } from '../../pages/StoresListPage.js';
import { useSessionStore } from '../../store/useSessionStore.js';

afterEach(() => {
  cleanup();
  window.history.replaceState(null, '', '/');
  useSessionStore.getState().setFeatures(DEFAULT_FEATURE_FLAGS);
});

describe('Páginas públicas acessíveis (/lojas e /loja/:slug)', () => {
  describe('StoresListPage', () => {
    it('renderiza as lojas demo, filtra por busca e por rua e nunca expõe coupon_code', () => {
      const demoStores = buildDemoFallbackStores();
      const { container } = render(<StoresListPage initialStores={demoStores} />);

      expect(
        screen.getByRole('heading', { level: 1, name: /Diretório de Lojas SaaS/i }),
      ).toBeTruthy();
      expect(screen.getByText('FlowCRM')).toBeTruthy();
      expect(screen.getByText('MailSpark')).toBeTruthy();
      expect(screen.getByText('MetricPulse')).toBeTruthy();
      expect(screen.getByText('SyncAI')).toBeTruthy();

      // Nenhuma ocorrência de coupon_code / couponCode no HTML renderizado
      expect(container.textContent).not.toMatch(/coupon_code|couponCode/i);

      // Filtro por rua "IA & Dados"
      fireEvent.click(screen.getByRole('button', { name: 'IA & Dados' }));
      expect(screen.queryByText('FlowCRM')).toBeNull();
      expect(screen.getByText('MetricPulse')).toBeTruthy();
      expect(screen.getByText('SyncAI')).toBeTruthy();

      // Volta para "Todas" e filtra por busca
      fireEvent.click(screen.getByRole('button', { name: 'Todas' }));
      const searchInput = screen.getByLabelText(/Buscar loja por nome ou descrição/i);
      fireEvent.change(searchInput, { target: { value: 'FlowCRM' } });

      expect(screen.getByText('FlowCRM')).toBeTruthy();
      expect(screen.queryByText('MailSpark')).toBeNull();
      expect(screen.queryByText('MetricPulse')).toBeNull();
    });
  });

  describe('StorePublicPage', () => {
    it('exibe detalhes da FlowCRM, badge de demonstração, couponDescription sem código e navega para /?loja=flowcrm', () => {
      useSessionStore.getState().setFeatures({ coupons: true });
      const flowcrm = buildDemoFallbackStores().find((s) => s.slug === 'flowcrm');
      if (!flowcrm) {
        throw new Error('Seed FlowCRM não encontrada');
      }

      const pushStateSpy = vi.spyOn(window.history, 'pushState');
      const { container } = render(<StorePublicPage slug="flowcrm" initialStore={flowcrm} />);

      expect(screen.getByRole('heading', { level: 1, name: 'FlowCRM' })).toBeTruthy();
      expect(screen.getByText('Loja demonstração')).toBeTruthy();
      expect(
        screen.getByText('Benefício ilustrativo indisponível em loja demonstração.'),
      ).toBeTruthy();
      expect(container.textContent).not.toMatch(/coupon_code|couponCode/i);

      // Destaques ("O que agrega")
      for (const highlight of flowcrm.highlights) {
        expect(screen.getByText(highlight)).toBeTruthy();
      }

      // CTA principal navega para /?loja=flowcrm
      fireEvent.click(screen.getByRole('button', { name: /Entrar na loja na cidade/i }));
      expect(pushStateSpy).toHaveBeenCalledWith(null, '', '/?loja=flowcrm');
      pushStateSpy.mockRestore();
    });
  });
});
