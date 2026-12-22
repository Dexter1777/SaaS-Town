import { CONSENT_POLICY_VERSION, MAX_STORES_PER_ACCOUNT } from '@saas-town/shared';
import { navigate } from '../router.js';

export function TermsPage() {
  return (
    <div className="min-h-screen w-full overflow-y-auto bg-[#1e2430] text-slate-100">
      <header className="border-b border-slate-800 bg-slate-950/80 backdrop-blur-sm">
        <div className="mx-auto flex max-w-3xl flex-wrap items-center justify-between gap-3 px-4 py-4">
          <div>
            <p className="text-xs font-semibold tracking-wider text-sky-400 uppercase">SaaS Town</p>
            <h1 className="text-xl font-bold tracking-tight text-white">Termos de Uso</h1>
          </div>
          <div className="flex items-center gap-2">
            <a
              href="/privacidade"
              onClick={(event) => {
                event.preventDefault();
                navigate('/privacidade');
              }}
              className="rounded-xl border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:border-sky-400 hover:text-white"
            >
              Privacidade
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
            Versão vigente dos termos:{' '}
            <strong className="font-mono text-sky-300">{CONSENT_POLICY_VERSION}</strong>
          </p>
          <p className="mt-2">
            Ao utilizar a SaaS Town como visitante ou founder cadastrado, você concorda com as
            regras de convivência, segurança e publicação descritas abaixo.
          </p>
        </div>

        <section className="rounded-2xl border border-slate-800 bg-slate-900/90 p-5 space-y-3">
          <h2 className="text-base font-bold text-white">1. Convivência e segurança</h2>
          <ul className="list-disc space-y-1.5 pl-5 text-slate-300">
            <li>
              É proibido spam, assédio, discurso de ódio, phishing ou links maliciosos no chat,
              perguntas públicas ou páginas de loja.
            </li>
            <li>
              Qualquer pessoa pode silenciar, bloquear nos dois sentidos ou denunciar mensagens,
              usuários e lojas diretamente na interface.
            </li>
          </ul>
        </section>

        <section className="rounded-2xl border border-slate-800 bg-slate-900/90 p-5 space-y-3">
          <h2 className="text-base font-bold text-white">2. Publicação de lojas por founders</h2>
          <ul className="list-disc space-y-1.5 pl-5 text-slate-300">
            <li>
              Cada conta com e-mail verificado pode cadastrar até{' '}
              <strong>{MAX_STORES_PER_ACCOUNT} lojas</strong> ativas.
            </li>
            <li>
              Novas lojas e alterações sensíveis (nome, logo, URL do site ou demo) passam por fila
              de aprovação administrativa (meta de 48 horas), mantendo a versão aprovada visível
              enquanto a revisão ocorre.
            </li>
            <li>
              Logos devem ser enviados em PNG ou WEBP (máx. 512 KB); arquivos SVG não são aceitos
              por segurança.
            </li>
            <li>
              Lojas marcadas como <strong>Loja demonstração</strong> são exemplos ilustrativos e não
              realizam captação de leads nem liberação de cupons reais.
            </li>
          </ul>
        </section>

        <section className="rounded-2xl border border-slate-800 bg-slate-900/90 p-5 space-y-3">
          <h2 className="text-base font-bold text-white">3. Privacidade e LGPD</h2>
          <p className="text-slate-300">
            O tratamento de dados pessoais, prazos de retenção (12 meses para analytics e 6 meses
            para denúncias) e seus direitos de exportação e exclusão de conta seguem nossa{' '}
            <a
              href="/privacidade"
              onClick={(event) => {
                event.preventDefault();
                navigate('/privacidade');
              }}
              className="font-semibold text-sky-300 underline hover:text-sky-200"
            >
              Política de Privacidade ({CONSENT_POLICY_VERSION})
            </a>
            .
          </p>
        </section>
      </main>
    </div>
  );
}
