import {
  COMMUNITY_TOPIC_LABELS,
  COMMUNITY_TOPICS,
  CONSENT_POLICY_VERSION,
  type CommunityTopic,
  DEFAULT_NOTIFICATION_PREFERENCES,
  MAX_TOPICS_PER_KIND,
  type NotificationPreferences,
} from '@saas-town/shared';
import { useEffect, useState } from 'react';
import {
  ApiError,
  deleteMyAccount,
  exportMyData,
  fetchNotificationPreferences,
  fetchTownState,
  fetchUserTopics,
  logoutAccount,
  updateNotificationPreferences,
  updateUserTopics,
} from '../network/apiClient.js';
import { socketClient } from '../network/socketClient.js';
import { navigate } from '../router.js';
import { useSessionStore } from '../store/useSessionStore.js';

export function AccountPrivacyModal() {
  const activeModal = useSessionStore((state) => state.activeModal);
  const authUser = useSessionStore((state) => state.authUser);
  const setAuthUser = useSessionStore((state) => state.setAuthUser);
  const applyTownState = useSessionStore((state) => state.applyTownState);
  const openModal = useSessionStore((state) => state.openModal);
  const closeModal = useSessionStore((state) => state.closeModal);

  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [confirmWord, setConfirmWord] = useState('');
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [offerTopics, setOfferTopics] = useState<CommunityTopic[]>(authUser?.offerTopics ?? []);
  const [needTopics, setNeedTopics] = useState<CommunityTopic[]>(authUser?.needTopics ?? []);
  const [helpfulCount, setHelpfulCount] = useState<number>(authUser?.helpfulRepliesCount ?? 0);
  const [savingTopics, setSavingTopics] = useState(false);
  const [emailPrefs, setEmailPrefs] = useState<Omit<NotificationPreferences, 'updatedAt'>>({
    ...DEFAULT_NOTIFICATION_PREFERENCES,
  });
  const [savingPrefs, setSavingPrefs] = useState(false);

  useEffect(() => {
    if (activeModal !== 'account' || !authUser) {
      return;
    }
    const controller = new AbortController();
    setOfferTopics(authUser.offerTopics ?? []);
    setNeedTopics(authUser.needTopics ?? []);
    setHelpfulCount(authUser.helpfulRepliesCount ?? 0);

    fetchUserTopics(controller.signal)
      .then((res) => {
        setOfferTopics(res.offer);
        setNeedTopics(res.need);
        setHelpfulCount(res.helpfulRepliesCount);
      })
      .catch(() => {
        // Mantém estado local atual
      });

    fetchNotificationPreferences(controller.signal)
      .then((prefs) => {
        setEmailPrefs({
          emailPlazaReply: prefs.emailPlazaReply,
          emailStoreQuestion: prefs.emailStoreQuestion,
          emailStoreQuestionAnswer: prefs.emailStoreQuestionAnswer,
          emailTopicDigest: prefs.emailTopicDigest,
          emailWeeklyDigest: prefs.emailWeeklyDigest,
          emailEventReminder: prefs.emailEventReminder,
        });
      })
      .catch(() => {
        // Mantém defaults seguros
      });

    return () => {
      controller.abort();
    };
  }, [activeModal, authUser]);

  if (activeModal !== 'account' || !authUser) {
    return null;
  }

  const toggleTopic = (kind: 'offer' | 'need', topic: CommunityTopic) => {
    const current = kind === 'offer' ? offerTopics : needTopics;
    const setter = kind === 'offer' ? setOfferTopics : setNeedTopics;
    if (current.includes(topic)) {
      setter(current.filter((item) => item !== topic));
      return;
    }
    if (current.length >= MAX_TOPICS_PER_KIND) {
      setErrorMsg(`Você pode escolher no máximo ${MAX_TOPICS_PER_KIND} temas em cada lista.`);
      return;
    }
    setErrorMsg(null);
    setter([...current, topic]);
  };

  const handleSaveTopics = async () => {
    setSavingTopics(true);
    setErrorMsg(null);
    setFeedback(null);
    try {
      const saved = await updateUserTopics({ offer: offerTopics, need: needTopics });
      setOfferTopics(saved.offer);
      setNeedTopics(saved.need);
      setHelpfulCount(saved.helpfulRepliesCount);
      setAuthUser({
        ...authUser,
        offerTopics: saved.offer,
        needTopics: saved.need,
        helpfulRepliesCount: saved.helpfulRepliesCount,
      });
      setFeedback('Temas de ajuda mútua salvos com sucesso!');
    } catch (err: unknown) {
      setErrorMsg(err instanceof ApiError ? err.message : 'Não foi possível salvar seus temas.');
    } finally {
      setSavingTopics(false);
    }
  };

  const handleToggleEmailPref = async (key: keyof Omit<NotificationPreferences, 'updatedAt'>) => {
    const nextValue = !emailPrefs[key];
    setEmailPrefs((prev) => ({ ...prev, [key]: nextValue }));
    setSavingPrefs(true);
    setErrorMsg(null);
    setFeedback(null);
    try {
      const saved = await updateNotificationPreferences({ [key]: nextValue });
      setEmailPrefs({
        emailPlazaReply: saved.emailPlazaReply,
        emailStoreQuestion: saved.emailStoreQuestion,
        emailStoreQuestionAnswer: saved.emailStoreQuestionAnswer,
        emailTopicDigest: saved.emailTopicDigest,
        emailWeeklyDigest: saved.emailWeeklyDigest,
        emailEventReminder: saved.emailEventReminder,
      });
      setFeedback('Preferências de e-mail atualizadas.');
    } catch (err: unknown) {
      setEmailPrefs((prev) => ({ ...prev, [key]: !nextValue }));
      setErrorMsg(
        err instanceof ApiError ? err.message : 'Não foi possível salvar preferências de e-mail.',
      );
    } finally {
      setSavingPrefs(false);
    }
  };

  const handleExport = async () => {
    setBusy(true);
    setErrorMsg(null);
    setFeedback(null);
    try {
      const payload = await exportMyData();
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = `saas-town-dados-${authUser.id.slice(0, 8)}.json`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
      setFeedback('Exportação JSON gerada e baixada com sucesso.');
    } catch (err: unknown) {
      setErrorMsg(err instanceof ApiError ? err.message : 'Não foi possível exportar seus dados.');
    } finally {
      setBusy(false);
    }
  };

  const handleLogout = async () => {
    setBusy(true);
    try {
      await logoutAccount();
      setAuthUser(null);
      socketClient.reconnect();
      closeModal();
    } catch {
      setAuthUser(null);
      socketClient.reconnect();
      closeModal();
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteAccount = async () => {
    if (confirmWord.trim().toUpperCase() !== 'EXCLUIR') {
      setErrorMsg('Digite EXCLUIR para confirmar a remoção permanente da sua conta.');
      return;
    }
    setBusy(true);
    setErrorMsg(null);
    try {
      await deleteMyAccount();
      setAuthUser(null);
      socketClient.reconnect();
      const town = await fetchTownState().catch(() => null);
      if (town) {
        applyTownState(town);
      }
      setConfirmDelete(false);
      setConfirmWord('');
      closeModal();
    } catch (err: unknown) {
      setErrorMsg(err instanceof ApiError ? err.message : 'Não foi possível excluir a conta.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="account-modal-title"
    >
      <div className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-2xl border border-slate-700/80 bg-slate-900 p-5 text-slate-100 shadow-2xl">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 id="account-modal-title" className="text-lg font-bold text-white">
              Minha Conta &amp; Privacidade
            </h2>
            <p className="mt-0.5 text-xs text-slate-400">{authUser.email}</p>
          </div>
          <button
            type="button"
            onClick={closeModal}
            className="rounded-lg px-2 py-1 text-xs text-slate-400 hover:bg-slate-800 hover:text-white"
            aria-label="Fechar"
          >
            ✕
          </button>
        </div>

        <div className="mt-4 space-y-3">
          {/* Status de verificação */}
          <div className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-950/70 p-3 text-xs">
            <div>
              <span className="font-semibold text-slate-200">Status do e-mail</span>
              <p className="mt-0.5 text-slate-400">
                {authUser.emailVerified
                  ? 'Verificado — liberado para cadastrar lojas'
                  : 'Pendente de verificação'}
              </p>
            </div>
            {authUser.emailVerified ? (
              <span className="rounded-full border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-0.5 font-semibold text-emerald-300">
                Verificado
              </span>
            ) : (
              <button
                type="button"
                onClick={() => openModal('auth', { authMode: 'verify_email' })}
                className="rounded-lg bg-amber-500 px-2.5 py-1 font-semibold text-slate-950 hover:bg-amber-400"
              >
                Verificar agora
              </button>
            )}
          </div>

          {/* Seção 1.1: Posso ajudar / Preciso de ajuda */}
          <div className="space-y-3 rounded-xl border border-emerald-500/35 bg-slate-950/75 p-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold text-emerald-200">
                Posso ajudar / Preciso de ajuda
              </span>
              <span className="text-[11px] text-slate-400">
                {helpfulCount}{' '}
                {helpfulCount === 1
                  ? 'resposta marcada como útil'
                  : 'respostas marcadas como úteis'}
              </span>
            </div>

            <div>
              <p className="mb-1.5 text-[11px] font-medium text-slate-300">
                Posso ajudar ({offerTopics.length}/{MAX_TOPICS_PER_KIND})
              </p>
              <div className="flex flex-wrap gap-1.5">
                {COMMUNITY_TOPICS.map((topic) => {
                  const selected = offerTopics.includes(topic);
                  const disabled = !selected && offerTopics.length >= MAX_TOPICS_PER_KIND;
                  return (
                    <button
                      key={`offer-${topic}`}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => toggleTopic('offer', topic)}
                      className={`rounded-full border px-2.5 py-0.5 text-[11px] transition ${
                        selected
                          ? 'border-emerald-400 bg-emerald-500/20 text-emerald-100'
                          : disabled
                            ? 'border-slate-800 bg-slate-950 text-slate-500'
                            : 'border-slate-700 bg-slate-900 text-slate-300 hover:border-emerald-500/60'
                      }`}
                    >
                      {COMMUNITY_TOPIC_LABELS[topic]}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <p className="mb-1.5 text-[11px] font-medium text-slate-300">
                Preciso de ajuda ({needTopics.length}/{MAX_TOPICS_PER_KIND})
              </p>
              <div className="flex flex-wrap gap-1.5">
                {COMMUNITY_TOPICS.map((topic) => {
                  const selected = needTopics.includes(topic);
                  const disabled = !selected && needTopics.length >= MAX_TOPICS_PER_KIND;
                  return (
                    <button
                      key={`need-${topic}`}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => toggleTopic('need', topic)}
                      className={`rounded-full border px-2.5 py-0.5 text-[11px] transition ${
                        selected
                          ? 'border-sky-400 bg-sky-500/20 text-sky-100'
                          : disabled
                            ? 'border-slate-800 bg-slate-950 text-slate-500'
                            : 'border-slate-700 bg-slate-900 text-slate-300 hover:border-sky-500/60'
                      }`}
                    >
                      {COMMUNITY_TOPIC_LABELS[topic]}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                disabled={savingTopics}
                onClick={() => void handleSaveTopics()}
                className="rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
              >
                {savingTopics ? 'Salvando...' : 'Salvar temas'}
              </button>
            </div>
          </div>

          {/* Seção Fase 2: Notificações por e-mail */}
          <div className="space-y-2.5 rounded-xl border border-sky-500/35 bg-slate-950/75 p-3 text-xs">
            <p className="font-semibold text-sky-200">Notificações por e-mail</p>
            {(
              [
                {
                  key: 'emailPlazaReply',
                  label: 'Resposta no Mural',
                  hint: 'Aviso imediato quando responderem seu pedido.',
                },
                {
                  key: 'emailStoreQuestion',
                  label: 'Pergunta na minha loja',
                  hint: 'Aviso quando alguém perguntar na sua vitrine.',
                },
                {
                  key: 'emailStoreQuestionAnswer',
                  label: 'Resposta à minha pergunta',
                  hint: 'Aviso quando um founder responder sua dúvida.',
                },
                {
                  key: 'emailTopicDigest',
                  label: 'Novo pedido em tema que ofereço',
                  hint: 'Agrupado em no máximo 1 e-mail por dia.',
                },
                {
                  key: 'emailWeeklyDigest',
                  label: 'Resumo semanal',
                  hint: 'Opcional (desligado por padrão): pedidos abertos nos seus temas, lojas novas e próximo encontro.',
                },
                {
                  key: 'emailEventReminder',
                  label: 'Lembrete de encontros',
                  hint: 'Aviso 1h antes dos encontros em que você confirmou presença.',
                },
              ] as const
            ).map((item) => (
              <label
                key={item.key}
                className="flex cursor-pointer items-start justify-between gap-3 rounded-lg border border-slate-800/90 bg-slate-900/70 px-2.5 py-2"
              >
                <div className="min-w-0">
                  <span className="block font-medium text-slate-100">{item.label}</span>
                  <span className="block text-[10px] leading-snug text-slate-400">{item.hint}</span>
                </div>
                <input
                  type="checkbox"
                  checked={emailPrefs[item.key]}
                  disabled={savingPrefs}
                  onChange={() => void handleToggleEmailPref(item.key)}
                  className="mt-0.5 h-4 w-4 shrink-0 rounded border-slate-600 accent-sky-500"
                />
              </label>
            ))}
          </div>

          {/* Nota de retenção LGPD */}
          <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3 text-xs leading-relaxed text-slate-300">
            <p className="font-semibold text-slate-100">
              Retenção e transparência (LGPD · {CONSENT_POLICY_VERSION})
            </p>
            <p className="mt-1 text-slate-400">
              Métricas de analytics são retidas por 12 meses; denúncias por 6 meses; visitantes sem
              conta usam apenas um <code className="text-sky-300">guestId</code> anônimo no
              navegador.
            </p>
            <div className="mt-2 flex gap-3">
              <a
                href="/privacidade"
                onClick={(event) => {
                  event.preventDefault();
                  closeModal();
                  navigate('/privacidade');
                }}
                className="text-sky-300 underline hover:text-sky-200"
              >
                Política de Privacidade
              </a>
              <a
                href="/termos"
                onClick={(event) => {
                  event.preventDefault();
                  closeModal();
                  navigate('/termos');
                }}
                className="text-sky-300 underline hover:text-sky-200"
              >
                Termos de Uso
              </a>
            </div>
          </div>

          {feedback ? (
            <p
              role="status"
              className="rounded-xl border border-emerald-500/40 bg-emerald-950/40 px-3 py-2 text-xs text-emerald-200"
            >
              {feedback}
            </p>
          ) : null}

          {errorMsg ? (
            <p
              role="alert"
              className="rounded-xl border border-rose-500/40 bg-rose-950/40 px-3 py-2 text-xs text-rose-200"
            >
              {errorMsg}
            </p>
          ) : null}

          {/* Ações */}
          <div className="flex flex-col gap-2 pt-1">
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleExport()}
              className="rounded-xl border border-sky-500/50 bg-sky-500/15 px-3.5 py-2 text-xs font-semibold text-sky-200 hover:bg-sky-500/25 disabled:opacity-50"
            >
              Exportar meus dados (JSON)
            </button>

            <button
              type="button"
              disabled={busy}
              onClick={() => void handleLogout()}
              className="rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2 text-xs font-semibold text-slate-200 hover:border-slate-500 hover:text-white disabled:opacity-50"
            >
              Sair da conta
            </button>
          </div>

          {/* Exclusão LGPD com confirmação dupla */}
          <div className="border-t border-slate-800 pt-3">
            {!confirmDelete ? (
              <button
                type="button"
                onClick={() => setConfirmDelete(true)}
                className="w-full rounded-xl border border-rose-500/40 bg-rose-950/25 px-3.5 py-2 text-xs font-semibold text-rose-200 hover:border-rose-400"
              >
                Excluir minha conta
              </button>
            ) : (
              <div className="space-y-2 rounded-xl border border-rose-500/50 bg-rose-950/30 p-3 text-xs">
                <p className="font-semibold text-rose-200">
                  Atenção: ação permanente! Suas lojas serão desativadas (liberando os lotes) e seus
                  dados pessoais serão apagados.
                </p>
                <label htmlFor="delete-confirm-word" className="block text-rose-100">
                  Digite <strong>EXCLUIR</strong> para confirmar:
                </label>
                <input
                  id="delete-confirm-word"
                  type="text"
                  value={confirmWord}
                  onChange={(event) => setConfirmWord(event.target.value)}
                  placeholder="EXCLUIR"
                  className="w-full rounded-lg border border-rose-500/50 bg-slate-950 px-2.5 py-1.5 text-xs text-white focus:outline-none"
                />
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setConfirmDelete(false);
                      setConfirmWord('');
                    }}
                    className="rounded-lg border border-slate-700 px-3 py-1.5 text-xs text-slate-300"
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleDeleteAccount()}
                    className="rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-500 disabled:opacity-50"
                  >
                    Confirmar exclusão
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
