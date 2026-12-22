# SaaS Town

Cidade 2D em pixel art urbano 3/4 (tiles `16×16`) onde visitantes caminham em tempo real, conversam, entram em lojas de produtos SaaS e, com consentimento explícito, falam por voz.

## Status Atual — Fase 3 concluída (Social)

- Monorepo TypeScript (`strict: true`) com npm workspaces:
  - `packages/shared`: constantes, tipos, layouts/colisões da Rua 1 (`48×42` tiles com **Praça Central**) e interiores dinâmicos (`30×20` tiles), `SpatialGrid`, contratos Socket.IO/voz (`voiceTypes`, `plazaTypes`), tipos de autenticação/LGPD e tipos do painel founder/admin.
  - `apps/server`: servidor HTTP Fastify 5 + Socket.IO 4.8.4 + SQLite (Drizzle ORM) com auth autocontida (`scrypt` + cookie `HttpOnly` + e-mail `nodemailer`/console), upload seguro de logo PNG/WEBP via `sharp`, fila admin, `pending_changes`, perguntas/leads privados, cupons protegidos, métricas deduplicadas, LGPD, Open Graph escapado contra XSS, **`VoiceManager` autoritativo**, presença ***"De plantão"***, Mural *"Estou procurando..."* e Quadro de Eventos.
  - `apps/web`: Vite + React 19 + Tailwind CSS v4 + Phaser 4.3.0 (`pixelArt: true`, zoom inteiro, Y-sorting, multiplayer em tempo real, balões de chat, 6 skins de avatar chibi, Praça Central com 2 mesas de voz, Mural e Eventos, voz WebRTC consentida, interiores dinâmicos, painéis founder/admin, `/lojas`, `/loja/:slug`, `/privacidade` e `/termos`).

As fontes de verdade ficam em `docs/design-v2.pdf`, `docs/conceitos/` e `docs/decisoes.md`.

## Pré-requisitos

- Node.js `>= 22.11.0`
- npm `>= 10.x`

## Configuração

1. Copie `.env.example` para `.env` se desejar customizar porta ou caminho do banco SQLite (opcional em desenvolvimento):

```bash
cp .env.example .env
```

2. Instale as dependências na raiz do monorepo:

```bash
npm install
```

## Execução em Desenvolvimento

```bash
npm run dev
```

Isso compila `@saas-town/shared` e sobe simultaneamente:
- **Server:** `http://127.0.0.1:3001` (executa seed idempotente no SQLite ao iniciar)
- **Web:** `http://localhost:5173`

## Comandos de Verificação

```bash
npm run typecheck   # TypeScript strict em todos os workspaces
npm run lint        # Verificação Biome (lint + formatação)
npm test            # Testes Vitest em todos os workspaces
npm run build       # Build completo (shared -> server -> web)
```

## Servidor TURN Opcional (`coturn`)

Em desenvolvimento local, a voz usa STUN por padrão (`STUN_URLS=stun:stun.l.google.com:19302`). Para testar relay TURN (ou redes NAT restritivas):

```bash
docker compose -f docker-compose.coturn.yml up -d
```

Configure `TURN_URLS`, `TURN_USERNAME`, `TURN_CREDENTIAL` e (opcional) `VOICE_FORCE_TURN=true` no `.env` local. Sem `TURN_URLS`, `VOICE_FORCE_TURN` é ignorado automaticamente para não travar o dev local.

## Guia de Teste Manual — Fase 3 (Social)

1. Execute `npm run dev` e abra `http://localhost:5173`.
2. **Praça Central:** caminhe pela faixa de pedestres para o sul até a nova Praça Central (fonte, bancos, `Mesa de Voz 1`, `Mesa de Voz 2`, Mural `Estou procurando...` e `Eventos`).
3. **Mural *"Estou procurando..."*:** abra o mural (tecla `E` / clique / botão `Mural`), publique um pedido autenticado, filtre por categoria e responda em uma 2ª conta anexando uma loja aprovada própria (confirme link para `/loja/:slug`). Teste denunciar pedido/resposta e ocultar pelo Admin.
4. **Quadro de Eventos:** abra `Eventos` e confirme o **Happy Hour de Founders — Praça Central** semanal fixo e o **Demo Day**. Como `admin`, abra **Admin → Eventos** e crie/exclua um evento.
5. **Voz consentida em 2 abas (Regra 1):**
   - Com 2 contas logadas próximas à `Mesa de Voz 1` (ou na `Mesa do Escritório` dentro de uma loja), convide a 2ª aba para voz.
   - **Confirme que o navegador NÃO solicita microfone ao receber o convite nem ao clicar em Recusar**; o microfone só deve abrir após clicar explicitamente em **Aceitar** / **Entrar na conversa por voz**.
   - Teste **Silenciar meu mic**, **Silenciar local**, **Denunciar chamada** (registra apenas metadados, sem gravação), **Bloquear** (encerra a chamada imediatamente nos dois sentidos) e **auto-desconexão** ao se afastar `> 96 px` da mesa ou sair da loja.
6. **Presença *"De plantão"*:** com a conta dona de uma loja aprovada, entre na loja e caminhe até o escritório (`y <= 112`). Confirme o indicador verde **`● De plantão`** na fachada da loja em outra aba e o desaparecimento ao sair.

## Guia de Teste Manual — Fase 2 (Founders)

1. Configure `ADMIN_EMAIL` e `ADMIN_PASSWORD` (mín. 8 chars) no seu `.env` local (nunca commite `.env`).
2. Execute `npm run dev` e abra `http://localhost:5173`.
3. **Conta + verificação de e-mail:** clique em **Entrar** → **Criar conta**, aceite os Termos e Privacidade (`v1.0-2026-12`) e copie o link/token de verificação impresso no terminal do servidor (`[email:dev]`). Abra o link `/verificar-email?token=...` (ou cole o token no modal).
4. **Cadastrar SaaS + segurança de upload (Regra 6):** clique em **+ Cadastrar SaaS** (ou num lote livre `Lote Livre +`), preencha os dados, informe um cupom exclusivo e tente primeiro enviar um arquivo `.svg` (mesmo renomeado para `.png`) para confirmar a rejeição (`400`). Em seguida envie um PNG ou WEBP válido (`<= 512 KB`), que será reprocessado para WebP `256×256` sem metadados EXIF.
5. **Aprovação administrativa:** entre com `ADMIN_EMAIL`/`ADMIN_PASSWORD`, abra **Admin** no HUD e aprove a loja pendente. Confirme que ela aparece em tempo real na Rua 1 com o selo **Recém-inaugurado** e interior próprio acessível pela porta. Teste também editar o **nome** da loja aprovada para verificar que vai para `pending_changes` mantendo o nome antigo no ar até nova aprovação.
6. **Lead privado, Q&A, cupom e métricas (2ª aba):** abra uma segunda aba com outra conta, entre na loja real recém-aprovada e teste:
   - Enviar **pergunta pública** → responder no **Painel do Founder** → confirmar exibição pública.
   - Enviar **lead privado** (checkbox obrigatório de compartilhamento de e-mail) → confirmar recebimento no painel/console sem aparecer em `GET /api/stores/:id/questions`.
   - Clicar em **Resgatar cupom** (confirme que o código só é revelado após o clique autenticado) e **Recomendar** / **Favoritar**.
   - Conferir aba **Métricas** (`7d` / `30d` / `Total`) e **taxa visita → lead (%)** com deduplicação de `10 min`.
7. **Privacidade e LGPD:** visite `/privacidade` e `/termos`, abra **Conta** → **Exportar meus dados (JSON)** e, em uma conta de teste, **Excluir minha conta** confirmando revogação de sessão e liberação automática do lote na Rua 1.

## Guia de Teste Manual — Fase 1

1. Execute `npm run dev` e abra `http://localhost:5173`.
2. **Entrada rápida sem cadastro:** no modal inicial, escolha um nome (até 20 caracteres), uma das 6 cores de avatar chibi e uma tag de intenção (ou feche/edite depois clicando no perfil no topo direito).
3. **Multiplayer em 2 abas:** abra uma segunda aba/janela em `http://localhost:5173` com outro nome e cor. Confirme que os avatares se enxergam, se movimentam suavemente (`WASD`, setas ou clique/toque), respeitam colisões e mantêm o contador online atualizado.
4. **Chat de proximidade e balões (raio 320 px):**
   - Com os dois avatares próximos na calçada, envie uma mensagem na barra inferior (máx. 200 caracteres; balão truncado em 80 caracteres e some após 6s).
   - Afaste um avatar para o outro extremo da rua (> `320 px` / 20 tiles) e confirme que ele deixa de receber a mensagem.
   - Tente enviar duas mensagens seguidas em menos de `1s` e confirme o aviso amigável de rate-limit.
5. **Silenciar, Bloquear e Denunciar:**
   - Clique em outro avatar (ou nos botões rápidos no histórico de chat) para abrir o menu de segurança.
   - Teste **Silenciar** (local), **Bloquear** (bidirecional: nenhum dos dois recebe chat/balões do outro; desbloqueie para restaurar) e **Denunciar** (persiste em `reports` no SQLite, mesmo para visitante anônimo).
6. **Interior jogável da `FlowCRM`:**
   - Caminhe até a porta da `FlowCRM` e pressione `E` (ou clique na porta / botão contextual no HUD).
   - Teste os **3 totens** (`Ver Demo`, `Principais Recursos`, `Benefício / Cupom` — apenas descrição, sem código de cupom), o mural **`O que agrega`**, o **`Balcão 24/7`** (aviso de loja demonstração sem captação de leads reais), e atravesse a passagem central da divisória de vidro até a **Mesa do Escritório** (tente atravessar a parede lateral de vidro para confirmar a colisão).
   - Volte para a rua pelo tapete de saída ou pelo botão **`← Sair para a Rua`**.
7. **Modo lista e página pública (`/lojas` e `/loja/flowcrm`):**
   - Abra `http://localhost:5173/lojas`, teste busca por texto (`?q=` / campo de busca), filtro por rua (`Vendas & Marketing`, `IA & Dados`) e navegação por teclado.
   - Clique em `FlowCRM` para abrir `/loja/flowcrm` (badge `Loja demonstração`, diferenciais, sem código de cupom, botão **Denunciar loja**) e clique em **Entrar na loja na cidade** (`/?loja=flowcrm`).
   - Para conferir as meta tags Open Graph servidas pelo Fastify, abra `http://127.0.0.1:3001/loja/flowcrm`.
8. **Uso no celular (`375px`):** no DevTools em modo mobile, confirme que `FPS / Zoom` fica oculto abaixo de `640px`, o toque move o avatar e os botões contextuais (`Entrar na FlowCRM`, `Ver Demo`, `← Sair para a Rua`) funcionam sem teclado.

## Regras Inegociáveis

Consulte `docs/decisoes.md` para detalhes de stack, checklist do Phaser 4 e a tabela de **Pendências de Arte (Regra 8)**.
