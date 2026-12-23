import type { AdminUserSummary, PlazaRequestItem, StoreGuestbookEntry } from '@saas-town/shared';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { socketClient } from '../../network/socketClient.js';
import { useChatStore } from '../../store/useChatStore.js';
import { useSessionStore } from '../../store/useSessionStore.js';
import { AdminPanelModal } from '../AdminPanelModal.js';
import { ChatBar } from '../ChatBar.js';
import { PlayerActionMenu } from '../PlayerActionMenu.js';
import { StoreGuestbookSection } from '../StoreGuestbookSection.js';
import { WelcomeMatchesModal } from '../WelcomeMatchesModal.js';

const MOCK_USER = {
  id: 'owner-1',
  email: 'owner@saas.com',
  emailVerified: true,
  displayName: 'Marina',
  role: 'member' as const,
  status: 'active' as const,
  skin: 'emerald' as const,
  intentTag: 'Founder',
  createdAt: new Date().toISOString(),
};

const MOCK_ENTRIES: StoreGuestbookEntry[] = [
  {
    id: 'gb-1',
    storeId: 'store-1',
    authorId: 'host-1',
    authorName: 'Lucas',
    authorIsHost: true,
    message: 'Parabéns pelo lançamento, curti muito o onboarding!',
    isHidden: false,
    createdAt: new Date().toISOString(),
  },
];

const MOCK_MATCHES: PlazaRequestItem[] = [
  {
    id: 'm-1',
    authorId: 'u-1',
    authorName: 'Carla',
    title: 'Dica de canal orgânico B2B',
    description: 'Quero atrair founders sem mídia paga.',
    category: null,
    kind: 'duvida',
    topic: 'marketing',
    status: 'open',
    helpfulReplyId: null,
    createdAt: new Date().toISOString(),
    replies: [],
  },
  {
    id: 'm-2',
    authorId: 'u-2',
    authorName: 'Pedro',
    title: 'Feedback na landing',
    description: 'Proposta de valor está clara?',
    category: null,
    kind: 'feedback',
    topic: 'produto',
    status: 'open',
    helpfulReplyId: null,
    createdAt: new Date().toISOString(),
    replies: [],
  },
  {
    id: 'm-3',
    authorId: 'u-3',
    authorName: 'Sofia',
    title: 'Parceria com agência',
    description: 'Busco parceiros para implantação.',
    category: null,
    kind: 'parceria',
    topic: 'parcerias',
    status: 'open',
    helpfulReplyId: null,
    createdAt: new Date().toISOString(),
    replies: [],
  },
  {
    id: 'm-4',
    authorId: 'u-4',
    authorName: 'Rafael',
    title: 'Quarto item não deve aparecer',
    description: 'Limite máximo de 3 cards.',
    category: null,
    kind: 'procurando',
    topic: 'outros',
    status: 'open',
    helpfulReplyId: null,
    createdAt: new Date().toISOString(),
    replies: [],
  },
];

const MOCK_ADMIN_USERS: AdminUserSummary[] = [
  {
    id: 'u-member',
    email: 'lucas@saas.com',
    displayName: 'Lucas',
    role: 'member',
    status: 'active',
    emailVerified: true,
    storeCount: 1,
    isHost: false,
    createdAt: new Date().toISOString(),
  },
];

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  useSessionStore.getState().setAuthUser(null);
  useSessionStore.getState().setActiveEmote(null);
  useSessionStore.getState().setFocusedPlazaRequestId(null);
  useSessionStore.getState().closeModal();
  useChatStore.getState().closeTargetMenu();
});

describe('Plano Comunidade — Fase 3: Cidade viva', () => {
  it('StoreGuestbookSection envia recado curto, exibe selo Anfitrião, permite ocultar pelo dono e denunciar guestbook_entry', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url === '/api/stores/store-1/guestbook' && init?.method === 'POST') {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              entry: {
                id: 'gb-2',
                storeId: 'store-1',
                authorId: 'owner-1',
                authorName: 'Marina',
                authorIsHost: false,
                message: 'Obrigada pela visita!',
                isHidden: false,
                createdAt: new Date().toISOString(),
              },
            }),
            { status: 201, headers: { 'Content-Type': 'application/json' } },
          ),
        );
      }
      if (url === '/api/stores/store-1/guestbook/gb-1' && init?.method === 'PATCH') {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              entry: { ...MOCK_ENTRIES[0], isHidden: true },
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          ),
        );
      }
      if (url === '/api/reports' && init?.method === 'POST') {
        return Promise.resolve(
          new Response(JSON.stringify({ id: 'rep-gb-1', createdAt: new Date().toISOString() }), {
            status: 201,
            headers: { 'Content-Type': 'application/json' },
          }),
        );
      }
      return Promise.resolve(new Response('{}', { status: 200 }));
    });

    useSessionStore.getState().setAuthUser(MOCK_USER);
    render(
      <StoreGuestbookSection storeId="store-1" initialEntries={MOCK_ENTRIES} initialCanModerate />,
    );

    expect(screen.getByText('★ Anfitrião')).toBeTruthy();

    // Envio curto
    fireEvent.change(screen.getByLabelText(/Deixar recado no livro de visitas/i), {
      target: { value: 'Obrigada pela visita!' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Assinar livro' }));
    expect(await screen.findByText('Obrigada pela visita!')).toBeTruthy();

    // Ocultar pelo dono
    fireEvent.click(screen.getAllByRole('button', { name: 'Ocultar' })[1] as HTMLElement);
    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        '/api/stores/store-1/guestbook/gb-1',
        expect.objectContaining({
          method: 'PATCH',
          body: JSON.stringify({ isHidden: true }),
        }),
      );
    });

    // Denunciar guestbook_entry
    fireEvent.click(screen.getAllByRole('button', { name: 'Denunciar' })[1] as HTMLElement);
    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        '/api/reports',
        expect.objectContaining({
          method: 'POST',
          body: expect.stringContaining('"targetType":"guestbook_entry"'),
        }),
      );
    });
  });

  it('ChatBar exibe botões de emote (Acenar, Aplaudir, Sentar) e dispara socketClient.sendEmote', () => {
    const emoteSpy = vi.spyOn(socketClient, 'sendEmote').mockImplementation(() => {});
    const { rerender } = render(<ChatBar />);

    fireEvent.click(screen.getByRole('button', { name: /Acenar/i }));
    expect(emoteSpy).toHaveBeenCalledWith('wave', undefined);

    fireEvent.click(screen.getByRole('button', { name: /Aplaudir/i }));
    expect(emoteSpy).toHaveBeenCalledWith('clap', undefined);

    fireEvent.click(screen.getByRole('button', { name: /Sentar/i }));
    expect(emoteSpy).toHaveBeenCalledWith('sit', undefined);

    useSessionStore.getState().setActiveEmote('sit');
    rerender(<ChatBar />);
    fireEvent.click(screen.getByRole('button', { name: /Levantar/i }));
    expect(emoteSpy).toHaveBeenCalledWith('sit', true);
  });

  it('WelcomeMatchesModal limita a 3 pedidos compatíveis e abre o Mural focado', () => {
    render(<WelcomeMatchesModal standaloneOpen requests={MOCK_MATCHES} />);

    expect(screen.getByText('Dica de canal orgânico B2B')).toBeTruthy();
    expect(screen.getByText('Feedback na landing')).toBeTruthy();
    expect(screen.getByText('Parceria com agência')).toBeTruthy();
    expect(screen.queryByText('Quarto item não deve aparecer')).toBeNull();

    fireEvent.click(screen.getAllByRole('button', { name: 'Abrir no Mural' })[0] as HTMLElement);
    expect(useSessionStore.getState().focusedPlazaRequestId).toBe('m-1');
    expect(useSessionStore.getState().activeModal).toBe('plaza_requests');
  });

  it('PlayerActionMenu exibe badge ★ Anfitrião e AdminPanelModal permite conceder/remover Anfitrião', async () => {
    useChatStore.getState().openPlayerMenu({
      type: 'user',
      actorKey: 'u-member',
      displayName: 'Lucas',
      skin: 'emerald',
      isHost: true,
    });
    const { unmount } = render(<PlayerActionMenu />);
    expect(screen.getByText('★ Anfitrião')).toBeTruthy();
    unmount();

    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url === '/api/admin/stores') {
        return Promise.resolve(new Response(JSON.stringify({ stores: [] }), { status: 200 }));
      }
      if (url === '/api/admin/reports') {
        return Promise.resolve(new Response(JSON.stringify({ reports: [] }), { status: 200 }));
      }
      if (url === '/api/admin/users') {
        return Promise.resolve(
          new Response(JSON.stringify({ users: MOCK_ADMIN_USERS }), { status: 200 }),
        );
      }
      if (url === '/api/plaza/events') {
        return Promise.resolve(new Response(JSON.stringify({ events: [] }), { status: 200 }));
      }
      if (url === '/api/admin/users/u-member' && init?.method === 'PATCH') {
        return Promise.resolve(new Response(JSON.stringify({ ok: true }), { status: 200 }));
      }
      return Promise.resolve(new Response('{}', { status: 200 }));
    });

    useSessionStore.getState().setAuthUser({
      ...MOCK_USER,
      id: 'admin-1',
      role: 'admin',
      displayName: 'Admin Oficial',
    });
    useSessionStore.getState().openModal('admin');

    render(<AdminPanelModal />);
    fireEvent.click(screen.getByRole('button', { name: /Contas/i }));

    const grantBtn = await screen.findByRole('button', { name: 'Conceder Anfitrião' });
    fireEvent.click(grantBtn);

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        '/api/admin/users/u-member',
        expect.objectContaining({
          method: 'PATCH',
          body: JSON.stringify({ isHost: true }),
        }),
      );
    });
  });
});
