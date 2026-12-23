import {
  CONSENT_POLICY_VERSION,
  DISPLAY_NAME_MAX_LENGTH,
  validateDisplayName,
} from '@saas-town/shared';
import { type FormEvent, useEffect, useState } from 'react';
import {
  ApiError,
  fetchAuthMe,
  fetchFounderStores,
  fetchNotifications,
  forgotPassword,
  loginAccount,
  registerAccount,
  resetPassword,
  verifyEmailToken,
} from '../network/apiClient.js';
import { socketClient } from '../network/socketClient.js';
import { navigate } from '../router.js';
import { type AuthModalMode, useSessionStore } from '../store/useSessionStore.js';

export interface AuthModalProps {
  standalone?: boolean;
  initialMode?: AuthModalMode;
  initialToken?: string | null;
}

export function AuthModal({ standalone = false, initialMode, initialToken }: AuthModalProps) {
  const activeModal = useSessionStore((state) => state.activeModal);
  const storeMode = useSessionStore((state) => state.authModalMode);
  const storeToken = useSessionStore((state) => state.authModalToken);
  const authUser = useSessionStore((state) => state.authUser);
  const features = useSessionStore((state) => state.features);
  const skin = useSessionStore((state) => state.skin);
  const intentTag = useSessionStore((state) => state.intentTag);
  const setAuthUser = useSessionStore((state) => state.setAuthUser);
  const setFounderStoresCount = useSessionStore((state) => state.setFounderStoresCount);
  const setNotificationsState = useSessionStore((state) => state.setNotificationsState);
  const closeModal = useSessionStore((state) => state.closeModal);

  const isVisible = standalone || activeModal === 'auth';
  const effectiveInitialMode = initialMode ?? storeMode;
  const effectiveInitialToken = initialToken ?? storeToken ?? '';

  const [mode, setMode] = useState<AuthModalMode>(effectiveInitialMode);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [acceptedPrivacy, setAcceptedPrivacy] = useState(false);
  const [tokenInput, setTokenInput] = useState(effectiveInitialToken);
  const [newPassword, setNewPassword] = useState('');

  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!isVisible) {
      return;
    }
    setMode(effectiveInitialMode);
    setTokenInput(effectiveInitialToken);
    setErrorMsg(null);
    setSuccessMsg(null);
  }, [isVisible, effectiveInitialMode, effectiveInitialToken]);

  // Verificação automática ao acessar /verificar-email?token=...
  useEffect(() => {
    if (!isVisible || effectiveInitialMode !== 'verify_email' || !effectiveInitialToken) {
      return;
    }
    let cancelled = false;
    setBusy(true);
    setErrorMsg(null);

    verifyEmailToken({ token: effectiveInitialToken })
      .then(async (res) => {
        if (cancelled) return;
        const user = res.user ?? (await fetchAuthMe().catch(() => null));
        if (user) {
          setAuthUser(user);
        }
        setSuccessMsg('E-mail verificado com sucesso! Você já pode cadastrar seu SaaS na cidade.');
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setErrorMsg(
          err instanceof ApiError ? err.message : 'Token de verificação inválido ou expirado.',
        );
      })
      .finally(() => {
        if (!cancelled) {
          setBusy(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [isVisible, effectiveInitialMode, effectiveInitialToken, setAuthUser]);

  if (!isVisible) {
    return null;
  }

  const syncAfterAuth = async (user: NonNullable<typeof authUser>) => {
    setAuthUser(user);
    socketClient.reconnect();
    try {
      const [stores, notif] = await Promise.all([
        fetchFounderStores().catch(() => null),
        fetchNotifications().catch(() => null),
      ]);
      if (stores) setFounderStoresCount(stores.length);
      if (notif) setNotificationsState(notif.notifications, notif.unreadCount);
    } catch {
      // Ignore if offline
    }
  };

  const handleClose = () => {
    if (standalone) {
      navigate('/');
    } else {
      closeModal();
    }
  };

  const handleLogin = async (event: FormEvent) => {
    event.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);
    setBusy(true);

    try {
      const { user } = await loginAccount({ email: email.trim(), password });
      await syncAfterAuth(user);
      if (!user.emailVerified) {
        setSuccessMsg('Login efetuado! Verifique seu e-mail para liberar o cadastro de lojas.');
        setMode('verify_email');
      } else {
        handleClose();
      }
    } catch (err: unknown) {
      setErrorMsg(err instanceof ApiError ? err.message : 'Não foi possível entrar.');
    } finally {
      setBusy(false);
    }
  };

  const handleRegister = async (event: FormEvent) => {
    event.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    if (!acceptedTerms || !acceptedPrivacy) {
      setErrorMsg(
        'Você precisa aceitar os Termos de Uso e a Política de Privacidade para criar conta.',
      );
      return;
    }

    const rawName = displayName.trim() || 'Founder';
    const nameCheck = validateDisplayName(rawName);
    if (!nameCheck.ok) {
      setErrorMsg(nameCheck.reason);
      return;
    }

    setBusy(true);
    try {
      const { user } = await registerAccount({
        email: email.trim(),
        password,
        displayName: nameCheck.value,
        skin,
        intentTag,
        acceptedTerms,
        acceptedPrivacy,
        policyVersion: CONSENT_POLICY_VERSION,
      });
      await syncAfterAuth(user);
      if (user.emailVerified) {
        handleClose();
      } else {
        setSuccessMsg(
          'Conta criada! Enviamos um link de verificação para o seu e-mail (em dev, o token aparece no console do servidor).',
        );
        setMode('verify_email');
      }
    } catch (err: unknown) {
      setErrorMsg(err instanceof ApiError ? err.message : 'Não foi possível criar a conta.');
    } finally {
      setBusy(false);
    }
  };

  const handleForgot = async (event: FormEvent) => {
    event.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);
    setBusy(true);

    try {
      await forgotPassword({ email: email.trim() });
      setSuccessMsg(
        'Se o e-mail existir, enviamos instruções de redefinição (em dev, confira o token no console do servidor).',
      );
      setMode('reset_password');
    } catch (err: unknown) {
      setErrorMsg(err instanceof ApiError ? err.message : 'Erro ao solicitar redefinição.');
    } finally {
      setBusy(false);
    }
  };

  const handleManualVerify = async (event: FormEvent) => {
    event.preventDefault();
    if (!tokenInput.trim()) {
      setErrorMsg('Informe o token de verificação.');
      return;
    }
    setErrorMsg(null);
    setSuccessMsg(null);
    setBusy(true);

    try {
      const res = await verifyEmailToken({ token: tokenInput.trim() });
      const user = res.user ?? (await fetchAuthMe().catch(() => null));
      if (user) {
        await syncAfterAuth(user);
      }
      setSuccessMsg('E-mail verificado com sucesso! Sua conta está pronta.');
      setTokenInput('');
    } catch (err: unknown) {
      setErrorMsg(err instanceof ApiError ? err.message : 'Token inválido ou expirado.');
    } finally {
      setBusy(false);
    }
  };

  const handleResetPassword = async (event: FormEvent) => {
    event.preventDefault();
    if (!tokenInput.trim() || newPassword.length < 8) {
      setErrorMsg('Informe o token e uma nova senha com ao menos 8 caracteres.');
      return;
    }
    setErrorMsg(null);
    setSuccessMsg(null);
    setBusy(true);

    try {
      await resetPassword({ token: tokenInput.trim(), newPassword });
      setSuccessMsg('Senha redefinida com sucesso! Agora você pode entrar com a nova senha.');
      setNewPassword('');
      setTokenInput('');
      setMode('login');
    } catch (err: unknown) {
      setErrorMsg(err instanceof ApiError ? err.message : 'Token inválido ou expirado.');
    } finally {
      setBusy(false);
    }
  };

  const card = (
    <div className="w-full max-w-md rounded-2xl border border-slate-700/80 bg-slate-900 p-5 text-slate-100 shadow-2xl">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 id="auth-modal-title" className="text-lg font-bold tracking-tight text-white">
            {mode === 'register'
              ? 'Criar conta na SaaS Town'
              : mode === 'forgot'
                ? 'Recuperar senha'
                : mode === 'verify_email'
                  ? 'Verificar e-mail'
                  : mode === 'reset_password'
                    ? 'Redefinir senha'
                    : 'Entrar na SaaS Town'}
          </h2>
          <p className="mt-1 text-xs text-slate-400">
            {features.coupons || features.privateLeads
              ? 'Crie conta ou entre para cadastrar seu SaaS, resgatar cupons, favoritar e enviar leads.'
              : 'Crie conta ou entre para cadastrar seu SaaS, recomendar, favoritar e participar da comunidade.'}
          </p>
        </div>
        <button
          type="button"
          onClick={handleClose}
          className="rounded-lg px-2 py-1 text-xs text-slate-400 hover:bg-slate-800 hover:text-white"
          aria-label="Fechar"
        >
          ✕
        </button>
      </div>

      {/* Abas principais */}
      <div className="mt-4 grid grid-cols-3 gap-1 rounded-xl border border-slate-800 bg-slate-950 p-1 text-xs">
        <button
          type="button"
          onClick={() => {
            setMode('login');
            setErrorMsg(null);
          }}
          className={`rounded-lg py-1.5 font-semibold transition ${
            mode === 'login' ? 'bg-sky-500 text-slate-950' : 'text-slate-300 hover:text-white'
          }`}
        >
          Entrar
        </button>
        <button
          type="button"
          onClick={() => {
            setMode('register');
            setErrorMsg(null);
          }}
          className={`rounded-lg py-1.5 font-semibold transition ${
            mode === 'register' ? 'bg-sky-500 text-slate-950' : 'text-slate-300 hover:text-white'
          }`}
        >
          Criar conta
        </button>
        <button
          type="button"
          onClick={() => {
            setMode('forgot');
            setErrorMsg(null);
          }}
          className={`rounded-lg py-1.5 font-semibold transition ${
            mode === 'forgot' || mode === 'reset_password'
              ? 'bg-sky-500 text-slate-950'
              : 'text-slate-300 hover:text-white'
          }`}
        >
          Esqueci a senha
        </button>
      </div>

      {authUser && !authUser.emailVerified && mode !== 'verify_email' ? (
        <div className="mt-3 rounded-xl border border-amber-500/40 bg-amber-950/30 p-3 text-xs text-amber-200">
          <p className="font-semibold">Seu e-mail ({authUser.email}) ainda não foi verificado.</p>
          <button
            type="button"
            onClick={() => setMode('verify_email')}
            className="mt-1.5 underline hover:text-amber-100"
          >
            Inserir token de verificação
          </button>
        </div>
      ) : null}

      {errorMsg ? (
        <p
          role="alert"
          className="mt-3 rounded-xl border border-rose-500/50 bg-rose-950/40 px-3 py-2 text-xs text-rose-200"
        >
          {errorMsg}
        </p>
      ) : null}

      {successMsg ? (
        <p
          role="status"
          className="mt-3 rounded-xl border border-emerald-500/50 bg-emerald-950/40 px-3 py-2 text-xs text-emerald-200"
        >
          {successMsg}
        </p>
      ) : null}

      {mode === 'login' ? (
        <form onSubmit={handleLogin} className="mt-4 space-y-3">
          <div>
            <label htmlFor="auth-login-email" className="block text-xs font-medium text-slate-200">
              E-mail
            </label>
            <input
              id="auth-login-email"
              type="email"
              required
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="voce@empresa.com"
              className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white placeholder-slate-500 focus:border-sky-400 focus:outline-none"
            />
          </div>
          <div>
            <label
              htmlFor="auth-login-password"
              className="block text-xs font-medium text-slate-200"
            >
              Senha
            </label>
            <input
              id="auth-login-password"
              type="password"
              required
              minLength={8}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              placeholder="••••••••"
              className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white placeholder-slate-500 focus:border-sky-400 focus:outline-none"
            />
          </div>
          <button
            type="submit"
            disabled={busy}
            className="w-full rounded-xl bg-sky-500 py-2.5 text-sm font-semibold text-slate-950 hover:bg-sky-400 disabled:opacity-50"
          >
            {busy ? 'Entrando...' : 'Entrar'}
          </button>
        </form>
      ) : null}

      {mode === 'register' ? (
        <form onSubmit={handleRegister} className="mt-4 space-y-3" noValidate>
          <div>
            <label htmlFor="auth-reg-name" className="block text-xs font-medium text-slate-200">
              Nome ou apelido
            </label>
            <input
              id="auth-reg-name"
              type="text"
              required
              maxLength={DISPLAY_NAME_MAX_LENGTH}
              value={displayName}
              onChange={(event) => setDisplayName(event.target.value)}
              placeholder="Ex.: Mariana Silva"
              className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white placeholder-slate-500 focus:border-sky-400 focus:outline-none"
            />
          </div>
          <div>
            <label htmlFor="auth-reg-email" className="block text-xs font-medium text-slate-200">
              E-mail
            </label>
            <input
              id="auth-reg-email"
              type="email"
              required
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="founder@meusaas.com"
              className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white placeholder-slate-500 focus:border-sky-400 focus:outline-none"
            />
          </div>
          <div>
            <label htmlFor="auth-reg-password" className="block text-xs font-medium text-slate-200">
              Senha (mínimo 8 caracteres)
            </label>
            <input
              id="auth-reg-password"
              type="password"
              required
              minLength={8}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              placeholder="Crie uma senha forte"
              className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white placeholder-slate-500 focus:border-sky-400 focus:outline-none"
            />
          </div>

          <div className="space-y-2 rounded-xl border border-slate-800 bg-slate-950/70 p-3 text-xs text-slate-300">
            <label className="flex items-start gap-2">
              <input
                type="checkbox"
                checked={acceptedTerms}
                onChange={(event) => setAcceptedTerms(event.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-slate-600"
              />
              <span>
                Li e aceito os{' '}
                <a
                  href="/termos"
                  onClick={(event) => {
                    event.preventDefault();
                    closeModal();
                    navigate('/termos');
                  }}
                  className="font-semibold text-sky-300 underline"
                >
                  Termos de Uso
                </a>{' '}
                ({CONSENT_POLICY_VERSION}).
              </span>
            </label>
            <label className="flex items-start gap-2">
              <input
                type="checkbox"
                checked={acceptedPrivacy}
                onChange={(event) => setAcceptedPrivacy(event.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-slate-600"
              />
              <span>
                Li e aceito a{' '}
                <a
                  href="/privacidade"
                  onClick={(event) => {
                    event.preventDefault();
                    closeModal();
                    navigate('/privacidade');
                  }}
                  className="font-semibold text-sky-300 underline"
                >
                  Política de Privacidade
                </a>{' '}
                (LGPD).
              </span>
            </label>
          </div>

          <button
            type="submit"
            disabled={busy}
            className="w-full rounded-xl bg-sky-500 py-2.5 text-sm font-semibold text-slate-950 hover:bg-sky-400 disabled:opacity-50"
          >
            {busy ? 'Criando conta...' : 'Criar conta'}
          </button>
        </form>
      ) : null}

      {mode === 'forgot' ? (
        <form onSubmit={handleForgot} className="mt-4 space-y-3">
          <div>
            <label htmlFor="auth-forgot-email" className="block text-xs font-medium text-slate-200">
              E-mail da conta
            </label>
            <input
              id="auth-forgot-email"
              type="email"
              required
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="voce@empresa.com"
              className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white placeholder-slate-500 focus:border-sky-400 focus:outline-none"
            />
          </div>
          <button
            type="submit"
            disabled={busy}
            className="w-full rounded-xl bg-sky-500 py-2.5 text-sm font-semibold text-slate-950 hover:bg-sky-400 disabled:opacity-50"
          >
            {busy ? 'Enviando...' : 'Enviar link de recuperação'}
          </button>
          <button
            type="button"
            onClick={() => setMode('reset_password')}
            className="w-full text-center text-xs text-slate-400 underline hover:text-slate-200"
          >
            Já tenho um token de redefinição
          </button>
        </form>
      ) : null}

      {mode === 'verify_email' ? (
        <form onSubmit={handleManualVerify} className="mt-4 space-y-3">
          <p className="text-xs text-slate-300">
            Cole abaixo o token recebido no seu e-mail (em desenvolvimento local, o token também é
            exibido no console do servidor).
          </p>
          <div>
            <label htmlFor="auth-verify-token" className="block text-xs font-medium text-slate-200">
              Token de verificação
            </label>
            <input
              id="auth-verify-token"
              type="text"
              value={tokenInput}
              onChange={(event) => setTokenInput(event.target.value)}
              placeholder="Cole o token aqui..."
              className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-xs text-white placeholder-slate-500 focus:border-sky-400 focus:outline-none"
            />
          </div>
          <button
            type="submit"
            disabled={busy}
            className="w-full rounded-xl bg-emerald-500 py-2.5 text-sm font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
          >
            {busy ? 'Verificando...' : 'Confirmar verificação de e-mail'}
          </button>
        </form>
      ) : null}

      {mode === 'reset_password' ? (
        <form onSubmit={handleResetPassword} className="mt-4 space-y-3">
          <div>
            <label htmlFor="auth-reset-token" className="block text-xs font-medium text-slate-200">
              Token de redefinição
            </label>
            <input
              id="auth-reset-token"
              type="text"
              required
              value={tokenInput}
              onChange={(event) => setTokenInput(event.target.value)}
              placeholder="Cole o token aqui..."
              className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-xs text-white placeholder-slate-500 focus:border-sky-400 focus:outline-none"
            />
          </div>
          <div>
            <label htmlFor="auth-reset-pass" className="block text-xs font-medium text-slate-200">
              Nova senha (mínimo 8 caracteres)
            </label>
            <input
              id="auth-reset-pass"
              type="password"
              required
              minLength={8}
              value={newPassword}
              onChange={(event) => setNewPassword(event.target.value)}
              placeholder="Nova senha segura"
              className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white placeholder-slate-500 focus:border-sky-400 focus:outline-none"
            />
          </div>
          <button
            type="submit"
            disabled={busy}
            className="w-full rounded-xl bg-sky-500 py-2.5 text-sm font-semibold text-slate-950 hover:bg-sky-400 disabled:opacity-50"
          >
            {busy ? 'Salvando...' : 'Redefinir senha'}
          </button>
        </form>
      ) : null}
    </div>
  );

  if (standalone) {
    return (
      <div className="flex min-h-screen w-full items-center justify-center bg-[#1e2430] p-4">
        {card}
      </div>
    );
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
    >
      {card}
    </div>
  );
}
