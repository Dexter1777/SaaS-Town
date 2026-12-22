# SaaS Town

Cidade 2D em pixel art urbano 3/4 (tiles `16×16`) onde visitantes caminham em tempo real, conversam, entram em lojas de produtos SaaS e, com consentimento explícito, falam por voz.

## Status Atual — Fase 1 (Cidade básica)

- Monorepo TypeScript (`strict: true`) com npm workspaces:
  - `packages/shared`: constantes, tipos, layouts/colisões da Rua 1 (`Vendas & Marketing`, 6 lotes) e do interior da loja `FlowCRM` (`30×20` tiles), `SpatialGrid`, contratos Socket.IO e seeds de demonstração em pt-BR.
  - `apps/server`: servidor HTTP Fastify 5 + Socket.IO 4.8.4 + SQLite (Drizzle ORM) com API pública de lojas, Open Graph escapado contra XSS em `GET /loja/:slug`, bloqueios bidirecionais (`user_blocks`), denúncias (`reports`) e servidor autoritativo de movimento/chat.
  - `apps/web`: Vite + React 19 + Tailwind CSS v4 + Phaser 4.3.0 (`pixelArt: true`, zoom inteiro, Y-sorting, multiplayer em tempo real, balões de chat, 6 skins de avatar chibi, interior jogável da `FlowCRM` e páginas acessíveis `/lojas` e `/loja/:slug`).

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
