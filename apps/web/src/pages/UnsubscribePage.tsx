import type { UnsubscribeScope } from '@saas-town/shared';
import { useEffect, useRef, useState } from 'react';
import { ApiError, unsubscribeNotifications } from '../network/apiClient.js';
import { navigate } from '../router.js';

const SCOPE_LABELS: Record<UnsubscribeScope, string> = {
  plaza_reply: 'respostas no Mural de Ajuda',
  store_question: 'perguntas na sua loja',
  store_question_answer: 'respostas às suas perguntas em lojas',
  topic_request: 'resumo diário de pedidos nos seus temas',
  event_reminder: 'lembretes de encontros',
  weekly_digest: 'resumo semanal da comunidade',
  all: 'todos os e-mails de notificação da comunidade',
};

export interface UnsubscribePageProps {
  token: string | null;
}

export function UnsubscribePage({ token }: UnsubscribePageProps) {
  const [status, setStatus] = useState<'loading' | 'success' | 'error'>(() =>
    token ? 'loading' : 'error',
  );
  const [scope, setScope] = useState<UnsubscribeScope | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(() =>
    token ? null : 'Link inválido ou sem token de cancelamento.',
  );
  const startedRef = useRef<string | null>(null);

  useEffect(() => {
    if (!token) {
      setStatus('error');
      setErrorMsg('Link inválido ou sem token de cancelamento.');
      return;
    }
    if (startedRef.current === token) {
      return;
    }
    startedRef.current = token;

    setStatus('loading');
    setErrorMsg(null);

    unsubscribeNotifications(token)
      .then((res) => {
        setScope(res.scope);
        setStatus('success');
      })
      .catch((err: unknown) => {
        setStatus('error');
        setErrorMsg(
          err instanceof ApiError ? err.message : 'Token de cancelamento inválido ou expirado.',
        );
      });
  }, [token]);

  return (
    <main className="flex min-h-screen w-full items-center justify-center bg-[#1e2430] p-4 text-slate-100">
      <div className="w-full max-w-md rounded-2xl border border-slate-700/80 bg-slate-900 p-6 text-center shadow-2xl">
        <h1 className="text-lg font-bold text-white">Preferências de e-mail</h1>

        {status === 'loading' ? (
          <p className="mt-3 text-sm text-slate-300">Processando seu cancelamento...</p>
        ) : null}

        {status === 'success' ? (
          <div className="mt-4 space-y-3">
            <p
              role="status"
              className="rounded-xl border border-emerald-500/40 bg-emerald-950/35 p-3 text-xs leading-relaxed text-emerald-100"
            >
              Pronto! Você não receberá mais e-mails de{' '}
              <strong>{scope ? SCOPE_LABELS[scope] : 'notificação'}</strong>. Você pode reativar
              quando quiser em Minha Conta.
            </p>
          </div>
        ) : null}

        {status === 'error' ? (
          <p
            role="alert"
            className="mt-4 rounded-xl border border-rose-500/40 bg-rose-950/35 p-3 text-xs leading-relaxed text-rose-200"
          >
            {errorMsg ?? 'Não foi possível cancelar o recebimento.'}
          </p>
        ) : null}

        <button
          type="button"
          onClick={() => navigate('/')}
          className="mt-5 w-full rounded-xl bg-sky-500 px-4 py-2.5 text-xs font-bold text-slate-950 hover:bg-sky-400 sm:w-auto"
        >
          Voltar à cidade
        </button>
      </div>
    </main>
  );
}
