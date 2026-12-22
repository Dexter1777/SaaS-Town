# SaaS Town

Cidade 2D em pixel art urbano 3/4 (tiles `16×16`) onde visitantes caminham em tempo real, conversam, entram em lojas de produtos SaaS e, com consentimento explícito, falam por voz.

## Status Atual — Fase 0 (Protótipo)

- Monorepo TypeScript (`strict: true`) com npm workspaces:
  - `packages/shared`: constantes, tipos, layout e colisões do Quarteirão 0 (`Rua 1 — Vendas & Marketing`, 6 lotes) e seeds de demonstração em pt-BR.
  - `apps/server`: servidor HTTP Fastify + SQLite (Drizzle ORM) com seed idempotente automático no boot e rota de health check.
  - `apps/web`: Vite + React + Tailwind CSS + Phaser 4 (`pixelArt: true`, zoom inteiro, Y-sorting, colisão e câmera).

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

## Guia de Teste Manual — Fase 0

1. Execute `npm run dev` e abra `http://localhost:5173`.
2. Confirme no HUD mínimo que o status do servidor está conectado e o seed demo carregado (`isDemo: true`, sem dados sensíveis).
3. **Nitidez pixel art:** verifique que tiles e sprites `16×16` estão nítidos (sem borrão e sem fissuras) inclusive ao redimensionar a janela — o zoom deve permanecer sempre inteiro.
4. **Movimentação em 4 direções:** teste `WASD`, setas do teclado e clique/toque (incluindo viewport mobile no DevTools).
5. **Colisões:** tente atravessar fachadas, lotes cercados, base de postes, carros vermelhos, ponto de ônibus, outdoors de calçada, mesinha de café e bordas do quarteirão; o avatar deve deslizar nas quinas sem travar.
6. **Y-sorting:** caminhe atrás e na frente de postes, carros, ponto de ônibus, outdoors de calçada e beirais/toldos para confirmar oclusão correta.
7. **Câmera e desempenho:** observe o acompanhamento suave da câmera limitado ao quarteirão em ~60 FPS estáveis.

## Regras Inegociáveis

Consulte `docs/decisoes.md` para detalhes de stack, checklist do Phaser 4 e a tabela de **Pendências de Arte (Regra 8)**.
