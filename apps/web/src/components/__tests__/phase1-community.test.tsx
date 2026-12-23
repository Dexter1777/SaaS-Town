import type { OnlineHelperItem, PlazaRequestItem, PublicStoreDetail } from '@saas-town/shared';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { StorePublicPage } from '../../pages/StorePublicPage.js';
import { useChatStore } from '../../store/useChatStore.js';
import { useSessionStore } from '../../store/useSessionStore.js';
import { HelpFinderModal } from '../HelpFinderModal.js';
import { PlayerActionMenu } from '../PlayerActionMenu.js';
import { PlazaRequestsModal } from '../PlazaRequestsModal.js';

const MOCK_HELPERS: OnlineHelperItem[] = [
  {
    actorKey: 'user-bruno',
    userId: 'user-bruno',
    displayName: 'Bruno',
    skin: 'emerald',
    intentTag: 'Founder',
    roomId: 'street:main',
    districtId: 'vendas-marketing',
    x: 384,
    y: 208,
    offerTopics: ['marketing', 'vendas'],
    needTopics: ['seguranca'],
    helpfulRepliesCount: 3,
  },
];

const MOCK_HELP_REQUESTS: PlazaRequestItem[] = [
  {
    id: 'req-mkt-1',
    authorId: 'author-alice',
    authorName: 'Alice',
    title: 'Como validar canal de aquisição?',
    description: 'Preciso testar conteúdo orgânico para B2B.',
    category: null,
    kind: 'duvida',
    topic: 'marketing',
    status: 'open',
    helpfulReplyId: null,
    createdAt: new Date().toISOString(),
    replies: [
      {
        id: 'rep-self',
        requestId: 'req-mkt-1',
        authorId: 'author-alice',
        authorName: 'Alice',
        storeId: null,
        storeSlug: null,
        storeName: null,
        message: 'Atualização: já comecei a testar LinkedIn.',
        createdAt: new Date().toISOString(),
        isHelpful: false,
        markedHelpfulAt: null,
      },
      {
        id: 'rep-other',
        requestId: 'req-mkt-1',
        authorId: 'helper-bruno',
        authorName: 'Bruno',
        storeId: null,
        storeSlug: null,
        storeName: null,
        message: 'Converse com 10 clientes antes de escalar canal.',
        createdAt: new Date().toISOString(),
        isHelpful: false,
        markedHelpfulAt: null,
      },
    ],
  },
  {
    id: 'req-sec-unanswered',
    authorId: 'author-carla',
    authorName: 'Carla',
    title: 'Revisão de headers CSP',
    description: 'Alguém revisa nossa configuração?',
    category: null,
    kind: 'feedback',
    topic: 'seguranca',
    status: 'open',
    helpfulReplyId: null,
    createdAt: new Date().toISOString(),
    replies: [],
  },
];

const PRESENTATION_STORE: PublicStoreDetail = {
  id: 'store-pres-1',
  slug: 'piloto-saas',
  name: 'PilotoSaaS',
  tagline: 'Automação simples para pequenos times.',
  description: 'Feito por um solo founder.',
  highlights: ['Simples', 'Rápido'],
  streetId: 'dev-produto',
  streetName: 'Dev & Produto',
  lotIndex: 0,
  category: 'Produtividade',
  websiteUrl: 'https://piloto.example.com',
  demoUrl: null,
  accentColor: '#10b981',
  isDemo: false,
  couponDescription: null,
  hasInterior: true,
  productStage: 'beta',
  whatILearned: 'Onboarding curto aumenta retenção na primeira semana.',
  whereImStuck: 'Conversão do teste grátis para uso recorrente.',
  partnershipOffer: 'Integração via webhook e co-marketing.',
  partnershipSeek: 'Agências parceiras para testar com clientes reais.',
};

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  useSessionStore.getState().setAuthUser(null);
  useSessionStore.getState().setHighlightedActorKeys([]);
  useSessionStore.getState().closeModal();
  useChatStore.getState().closeTargetMenu();
});

describe('Plano Comunidade — Fase 1: Ajuda mútua', () => {
  it('HelpFinderModal filtra por "Marketing", busca helpers online e destaca/ir até distrito', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ topic: 'marketing', helpers: MOCK_HELPERS }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    render(<HelpFinderModal standaloneOpen initialTopic="vendas" />);
    fireEvent.click(screen.getByRole('button', { name: 'Marketing' }));

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        '/api/community/helpers?topic=marketing',
        expect.objectContaining({ credentials: 'include' }),
      );
    });

    expect(await screen.findByText('Bruno')).toBeTruthy();
    expect(screen.getByText(/3 respostas marcadas como úteis/i)).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Destacar no mapa' }));
    expect(useSessionStore.getState().highlightedActorKeys).toEqual(['user-bruno']);
    expect(screen.getByRole('button', { name: 'Ir até o distrito' })).toBeTruthy();
  });

  it('PlayerActionMenu exibe temas "Posso ajudar", "Preciso de ajuda" e contagem de respostas úteis', () => {
    useChatStore.getState().openPlayerMenu({
      type: 'user',
      actorKey: 'user-bruno',
      displayName: 'Bruno',
      skin: 'emerald',
      offerTopics: ['marketing', 'codigo'],
      needTopics: ['juridico'],
      helpfulRepliesCount: 4,
    });

    render(<PlayerActionMenu />);

    expect(screen.getByText('Posso ajudar em:')).toBeTruthy();
    expect(screen.getByText('Marketing')).toBeTruthy();
    expect(screen.getByText('Código')).toBeTruthy();
    expect(screen.getByText('Preciso de ajuda em:')).toBeTruthy();
    expect(screen.getByText('Jurídico')).toBeTruthy();
    expect(screen.getByText('4 respostas marcadas como úteis')).toBeTruthy();
  });

  it('PlazaRequestsModal aplica filtros (tipo, tema, sem resposta) e só mostra "✓ Ajudou" em respostas de terceiros', () => {
    useSessionStore.getState().setAuthUser({
      id: 'author-alice',
      email: 'alice@saas.com',
      emailVerified: true,
      displayName: 'Alice',
      role: 'member',
      status: 'active',
      skin: 'indigo',
      intentTag: 'Founder',
      createdAt: new Date().toISOString(),
    });

    render(<PlazaRequestsModal standaloneOpen initialRequests={MOCK_HELP_REQUESTS} />);

    // Como há 2 respostas (1 própria de Alice + 1 de Bruno), apenas 1 botão "✓ Ajudou" deve existir
    const helpfulButtons = screen.getAllByRole('button', { name: /✓ Ajudou/i });
    expect(helpfulButtons).toHaveLength(1);

    // Filtro "Sem resposta" mostra apenas o pedido da Carla
    fireEvent.click(screen.getByRole('button', { name: 'Sem resposta' }));
    expect(screen.getByText('Revisão de headers CSP')).toBeTruthy();
    expect(screen.queryByText('Como validar canal de aquisição?')).toBeNull();

    // Limpa "Sem resposta" e filtra por Tipo "Dúvida" + Tema "Marketing"
    fireEvent.click(screen.getByRole('button', { name: 'Sem resposta' }));
    fireEvent.click(screen.getByRole('button', { name: 'Dúvida' }));
    fireEvent.change(screen.getByLabelText('Filtrar por tema'), { target: { value: 'marketing' } });
    expect(screen.getByText('Como validar canal de aquisição?')).toBeTruthy();
    expect(screen.queryByText('Revisão de headers CSP')).toBeNull();
  });

  it('StorePublicPage exibe os campos opcionais de apresentação da loja para a comunidade', () => {
    render(<StorePublicPage slug="piloto-saas" initialStore={PRESENTATION_STORE} />);

    expect(screen.getByText(/Apresentação para a Comunidade/i)).toBeTruthy();
    expect(screen.getByText('Beta')).toBeTruthy();
    expect(screen.getByText('Onboarding curto aumenta retenção na primeira semana.')).toBeTruthy();
    expect(screen.getByText('Conversão do teste grátis para uso recorrente.')).toBeTruthy();
    expect(screen.getByText('Integração via webhook e co-marketing.')).toBeTruthy();
    expect(screen.getByText('Agências parceiras para testar com clientes reais.')).toBeTruthy();
  });
});
