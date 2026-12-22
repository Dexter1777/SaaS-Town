import type { ActiveBillboardSlot } from '@saas-town/shared';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { socketClient } from '../../network/socketClient.js';
import { useSessionStore } from '../../store/useSessionStore.js';
import { buildLiveBadgeSnippet } from '../FounderDashboardModal.js';
import { MinimapPanel } from '../MinimapPanel.js';
import { OutdoorCardModal } from '../OutdoorCardModal.js';

const SAMPLE_OUTDOOR: ActiveBillboardSlot = {
  slotId: 'billboard-tower-1',
  x: 864,
  y: 170,
  kind: 'tower',
  defaultLabel: 'Destaque',
  storeId: 'store-metric',
  storeSlug: 'metricpulse',
  storeName: 'MetricPulse',
  accentColor: '#10b981',
  tagline: 'Telemetria de receita recorrente em tempo real.',
  isNew: true,
};

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  useSessionStore.getState().setSelectedOutdoor(null);
  useSessionStore.getState().setMinimapOpen(true);
});

describe('Fase 4 — Metrópole Corporativa (Minimapa, Outdoor e Selo ao Vivo)', () => {
  it('MinimapPanel renderiza os 4 distritos + Praça Central com contagens online, filtra por busca/perfil e teleporta', () => {
    const districtSpy = vi.spyOn(socketClient, 'teleportToDistrict').mockImplementation(() => {});
    const lotSpy = vi.spyOn(socketClient, 'teleportLot').mockResolvedValue({
      ok: false,
      error: 'offline',
    });

    useSessionStore.getState().setMinimapOpen(true);
    useSessionStore.getState().setDistrictOnlineCounts({
      'vendas-marketing': 3,
      'ia-dados': 2,
      'praca-central': 4,
    });

    render(<MinimapPanel />);

    expect(screen.getByText('Vendas & Mkt')).toBeTruthy();
    expect(screen.getByText('IA & Dados')).toBeTruthy();
    expect(screen.getByText('Dev & Prod')).toBeTruthy();
    expect(screen.getByText('Finanças')).toBeTruthy();
    expect(screen.getByText('Praça Central')).toBeTruthy();
    expect(screen.getByText('3 online')).toBeTruthy();
    expect(screen.getByText('4 online')).toBeTruthy();

    // Teleporte por distrito
    fireEvent.click(screen.getByRole('button', { name: /IA & Dados/i }));
    expect(districtSpy).toHaveBeenCalledWith('ia-dados');

    // Filtro por perfil "IA" deve mostrar apenas MetricPulse e SyncAI (não FlowCRM/MailSpark)
    fireEvent.click(screen.getByRole('button', { name: 'IA' }));
    expect(screen.getByText('MetricPulse')).toBeTruthy();
    expect(screen.getByText('SyncAI')).toBeTruthy();
    expect(screen.queryByText('FlowCRM')).toBeNull();
    expect(screen.queryByText('MailSpark')).toBeNull();

    // Ir até a loja
    fireEvent.click(screen.getAllByRole('button', { name: 'Ir até a loja' })[0] as HTMLElement);
    expect(lotSpy).toHaveBeenCalled();
  });

  it('OutdoorCardModal exibe detalhes do outdoor e teleporta ao clicar em Ir até a loja', () => {
    const lotSpy = vi.spyOn(socketClient, 'teleportLot').mockResolvedValue({
      ok: false,
      error: 'offline',
    });

    useSessionStore.getState().setSelectedOutdoor(SAMPLE_OUTDOOR);
    render(<OutdoorCardModal />);

    expect(screen.getByText('MetricPulse')).toBeTruthy();
    expect(screen.getByText('Recém-inaugurado')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Ir até a loja' }));
    expect(lotSpy).toHaveBeenCalledWith({ storeSlug: 'metricpulse' });
  });

  it('buildLiveBadgeSnippet gera HTML seguro apontando para /embed/badge/:slug e /loja/:slug', () => {
    const html = buildLiveBadgeSnippet('https://saastown.com.br/', 'flowcrm', 'Flow "CRM"');
    expect(html).toContain('https://saastown.com.br/loja/flowcrm');
    expect(html).toContain('https://saastown.com.br/embed/badge/flowcrm');
    expect(html).toContain('alt="Flow &quot;CRM&quot; na SaaS Town"');
  });
});
