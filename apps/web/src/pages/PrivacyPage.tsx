import { CONSENT_POLICY_VERSION } from '@saas-town/shared';
import { navigate } from '../router.js';

export function PrivacyPage() {
  return (
    <div className="min-h-screen w-full overflow-y-auto bg-[#1e2430] text-slate-100">
      <header className="border-b border-slate-800 bg-slate-950/80 backdrop-blur-sm">
        <div className="mx-auto flex max-w-3xl flex-wrap items-center justify-between gap-3 px-4 py-4">
          <div>
            <p className="text-xs font-semibold tracking-wider text-sky-400 uppercase">
              SaaS Town · LGPD
            </p>
            <h1 className="text-xl font-bold tracking-tight text-white">Política de Privacidade</h1>
          </div>
          <div className="flex items-center gap-2">
            <a
              href="/termos"
              onClick={(event) => {
                event.preventDefault();
                navigate('/termos');
              }}
              className="rounded-xl border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:border-sky-400 hover:text-white"
            >
              Termos de Uso
            </a>
            <button
              type="button"
              onClick={() => navigate('/')}
              className="rounded-xl border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:border-sky-400 hover:text-white"
            >
              ← Voltar para a cidade
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-3xl space-y-6 px-4 py-8 text-sm leading-relaxed text-slate-200">
        <div className="rounded-2xl border border-slate-800 bg-slate-900/90 p-5">
          <p className="text-xs text-slate-400">
            Versão vigente da política:{' '}
            <strong className="font-mono text-sky-300">{CONSENT_POLICY_VERSION}</strong>
          </p>
          <p className="mt-2">
            A SaaS Town adota privacidade desde a concepção (LGPD — Lei nº 13.709/2018). Você pode
            explorar a cidade e conversar no chat sem criar conta; dados pessoais só são coletados
            quando você escolhe se cadastrar ou compartilhar seu e-mail voluntariamente.
          </p>
        </div>

        <section className="rounded-2xl border border-slate-800 bg-slate-900/90 p-5 space-y-3">
          <h2 className="text-base font-bold text-white">1. Dados coletados e uso de guestId</h2>
          <ul className="list-disc space-y-1.5 pl-5 text-slate-300">
            <li>
              <strong>Visitantes sem cadastro (`guestId` anônimo):</strong> geramos um identificador
              aleatório salvo apenas no seu navegador (`localStorage`) para manter seu apelido, cor
              de avatar, bloqueios e deduplicação anônima de visitas.
            </li>
            <li>
              <strong>Contas cadastradas:</strong> e-mail, senha criptografada (`scrypt`), apelido,
              cor do avatar, tag de intenção e registro de aceite dos termos e privacidade.
            </li>
            <li>
              <strong>Leads privados em lojas:</strong> seu e-mail só é compartilhado com o founder
              de um SaaS quando você marca explicitamente a caixa de consentimento ao enviar um lead
              (nunca em lojas de demonstração).
            </li>
          </ul>
        </section>

        <section className="rounded-2xl border border-slate-800 bg-slate-900/90 p-5 space-y-3">
          <h2 className="text-base font-bold text-white">2. Prazos de retenção</h2>
          <ul className="list-disc space-y-1.5 pl-5 text-slate-300">
            <li>
              <strong>Métricas de analytics:</strong> retidas por até <strong>12 meses</strong> com
              deduplicação em janela de 10 minutos, sem rastreamento publicitário de terceiros.
            </li>
            <li>
              <strong>Denúncias e registros de moderação:</strong> retidos por até{' '}
              <strong>6 meses</strong> para segurança da comunidade e prevenção de abusos.
            </li>
            <li>
              <strong>Dados de conta e lojas:</strong> mantidos enquanto sua conta estiver ativa ou
              até a solicitação de exclusão.
            </li>
          </ul>
        </section>

        <section className="rounded-2xl border border-slate-800 bg-slate-900/90 p-5 space-y-3">
          <h2 className="text-base font-bold text-white">3. Seus direitos pela LGPD</h2>
          <p className="text-slate-300">
            A qualquer momento, no menu <strong>Conta → Minha Conta &amp; Privacidade</strong>, você
            pode exercer seus direitos de:
          </p>
          <ul className="list-disc space-y-1.5 pl-5 text-slate-300">
            <li>
              <strong>Acesso e portabilidade (exportação):</strong> baixar todos os seus dados em
              formato JSON (`GET /api/auth/me/export`).
            </li>
            <li>
              <strong>Exclusão definitiva:</strong> apagar sua conta, revogar todas as sessões
              ativas, desativar suas lojas (liberando os lotes na rua) e remover seus dados pessoais
              (`DELETE /api/auth/me`).
            </li>
          </ul>
        </section>
      </main>
    </div>
  );
}
