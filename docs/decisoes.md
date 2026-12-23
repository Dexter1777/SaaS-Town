# Decisões de Arquitetura — SaaS Town

Este documento registra as decisões técnicas, fontes de verdade, validação do Phaser 4 e pendências de arte conforme o `prompt-inicial-saas-town.md` e `docs/design-v2.pdf`.

## Fontes de Verdade

- `docs/design-v2.pdf` — copiado de `/Users/joaopedrosoares/Downloads/SaaS-Town-Documento-de-Design-v2.pdf` para o repositório.
- `docs/conceitos/saas_town_exterior_street.jpg` — referência visual do exterior em pixel art urbano 3/4 (não define mapa final nem lista de lojas).
- `docs/conceitos/flowcrm_saas_store_interior.jpg` — referência visual do interior de loja SaaS.

> **Nota:** `docs/superpowers/specs/` mantém arquivos anteriores (v1) apenas como histórico; a especificação vigente para implementação é `docs/design-v2.pdf`.

## Justificativas de Stack (1 linha cada)

- **HTTP framework — Fastify 5 (`5.x`):** maior throughput JSON, validação por schema nativa e async/await estrito, integrando bem com Socket.IO no Node 22.
- **SQLite + ORM (Postgres-ready) — Drizzle ORM + `better-sqlite3` (`^11.8.1`):** SQL-first leve e tipado, migrável para Postgres via adaptador/repositório; fixado em `^11.8.1` para evitar crash conhecido da série `13.x` no Node `22.11.0`.
- **Estado React — Zustand (`5.x`):** boilerplate mínimo e ponte direta de eventos Phaser/Socket.IO para o HUD fora do ciclo de render do React.
- **Testes e lint — Vitest + Playwright + Biome:** Vitest integra nativamente ao Vite/TS, Playwright cobre E2E real (canvas/mobile/voz nas fases seguintes) e Biome unifica lint e formatação sem conflitos ESLint/Prettier.
- **Processamento de imagem (Fase 2) — `sharp`:** compatível com Node 22 via Node-API, permite validar PNG/WEBP por magic bytes (recusando SVG), remover metadados e limitar `limitInputPixels`.

## Decisões de Ambiente / Node `22.11.0`

- **`better-sqlite3@11.10.0` (fixado em `^11.8.1`):** validado no Node `22.11.0` para evitar o SIGSEGV conhecido da série `13.x` em Node `<= 22.12`.
- **`--experimental-require-module` condicional no `apps/server/vitest.config.ts`:** `light-my-request@6.8.4` (carregado de forma preguiçosa pelo Fastify apenas em `app.inject()`) faz `require()` do pacote ESM `cookie@2.0.2`, o que dispara `ERR_REQUIRE_ESM` no Node `22.11.0` (recurso só liberado sem flag no Node `22.12+`). Por isso, `vitest.config.ts` ativa `--experimental-require-module` via `poolOptions.forks.execArgv` apenas quando `major === 22 && minor < 12`, mantendo os testes `in-memory` funcionando sem alterar dependências na raiz. Em runtime (`npm run dev` / produção), o Fastify não carrega `light-my-request`.

## Decisão de Layout — Fase 0 (Rua 1: `Vendas & Marketing`)

- A Fase 0 já nasce na grade e nas dimensões definitivas do **Quarteirão 0 da Rua 1 (`vendas-marketing`, "Vendas & Marketing")**: `48 × 30` tiles de `16×16` px (`768 × 480 px`).
- São **6 lotes** (`lot_index` `0..5`) ao longo da calçada norte comercial:
  - Lote `0`: `FlowCRM` (loja demonstração)
  - Lote `1`: Lote Livre `+`
  - Lote `2`: `MailSpark` (loja demonstração)
  - Passagem/faixa de pedestres central (`x = 23..24`)
  - Lotes `3`, `4`, `5`: Lotes Livres `+`
- Os dados de layout, spawn e caixas de colisão vivem em `packages/shared/src/mapLayout.ts` como fonte única de verdade (reutilizável pelo servidor autoritativo na Fase 1+).
- Os 4 seeds de demonstração (`FlowCRM`, `MailSpark`, `MetricPulse`, `SyncAI`) estão marcados com `isDemo: true`, sem captura de leads e sem exposição de `coupon_code` em DTOs públicos.

## Decisões da Fase 1 (Cidade básica)

- **Bloqueio bidirecional por `guestId` (`actorKey`):** na Fase 1, bloqueios são persistidos na tabela SQLite `user_blocks(blocker_key, blocked_key)` (com chave composta), aplicando-se nos dois sentidos (nem A vê chat/balões de B nem B vê os de A) e notificando ambos via `safety:block_updated`. O modelo foi mantido simples para migrar/somar `userId` na Fase 2 quando entrarem contas autenticadas.
- **Servidor autoritativo com *swept sub-stepping* de 4 px:** `apps/server/src/realtime/socketServer.ts` valida limites, velocidade (`PLAYER_MAX_SPEED_PX_PER_SEC = 144`) e executa `resolveMovementCollision` (compartilhado em `packages/shared`) em subpassos de até `4 px`, impedindo tunelamento através da divisória de vidro de `16 px` da loja `FlowCRM` e emitindo `player:position_corrected` quando há divergência > `24 px` ou tentativa de sair dos limites.
- **Grade espacial (`SpatialGrid`) na rua:** consultas de proximidade na `street:main` usam `SpatialGrid` (célula `160 px`) com raio de `320 px` (`20 tiles`) para entrega de `chat:message` e `640 px` para broadcast de `player:moved`, mantendo tráfego controlado.
- **Roteador SPA leve + Open Graph escapado contra XSS:** `apps/web/src/router.ts` usa History API sem dependência pesada (`/`, `/lojas`, `/loja/:slug`, e `/?loja=<slug>`). No servidor, `GET /loja/:slug` (`apps/server/src/routes/openGraph.ts`) injeta meta tags `og:title`, `og:description`, `og:type`, `og:url` e `og:image` escapadas contra XSS (e injeta no `apps/web/dist/index.html` em produção quando disponível).
- **Fallback gracioso offline:** caso o servidor ou o proxy `/api`/`/socket.io` esteja indisponível, o cliente mantém a exploração local da Rua 1 e da loja demonstração `FlowCRM` sem crash, informando claramente o estado da conexão.

## Decisões da Fase 2 (Founders)

- **Autenticação autocontida:** senhas protegidas com `scrypt` (`salt:hash`) + `timingSafeEqual`; sessão via cookie `HttpOnly` `st_session` (`SameSite=Lax`) armazenando apenas o hash SHA-256 do token opaco de 32 bytes na tabela `sessions`. Tokens de verificação de e-mail e recuperação de senha ficam em `email_tokens` (somente SHA-256, nunca expostos em respostas JSON) e são enviados via `nodemailer` quando `SMTP_HOST` está configurado (ou impressos de forma legível no console em desenvolvimento).
- **Upload de logo seguro (Regra 6):** `apps/server/src/services/logoService.ts` valida o limite de `512 KB` e inspeciona os *magic bytes* de PNG/WEBP **antes** de acionar o `sharp` (recusando SVG mesmo disfarçado com extensão `.png` ou `image/png` com erro `400`). As imagens válidas são reprocessadas com `sharp` (`limitInputPixels: 16_000_000`, rotação automática, redimensionamento dentro de `256×256` em WebP sem metadados EXIF) e servidas em `/uploads/logos/:filename` com `X-Content-Type-Options: nosniff` e `Content-Security-Policy: default-src 'none'`.
- **Governança de lojas e interiores dinâmicos:** toda loja real nasce como `pending` até aprovação administrativa (`approved`), respeita o limite de `2` lojas não inativas por conta e o índice único parcial `idx_saas_stores_active_lot` em `(street_id, lot_index)`. Alterações em `name`, `logoUrl`, `websiteUrl` ou `demoUrl` de lojas já aprovadas ficam em `pending_changes` mantendo a versão aprovada no ar até revisão. Qualquer loja aprovada com `has_interior = 1` ganha interior jogável via `createStoreInteriorLayout(slug)`.
- **Privacidade & LGPD:** consentimentos são gravados com versão em `consents` (`v1.0-2026-12`). Leads privados exigem consentimento explícito (`lead_email_share`) e **jamais** aparecem em rotas públicas; `coupon_code` só é retornado em `POST /api/stores/:id/coupon/claim` autenticado (e ao dono no painel). Eventos de analytics são deduplicados em janela de `10 min`. O usuário conta com exportação JSON (`GET /api/auth/me/export`) e exclusão de conta (`DELETE /api/auth/me`), que revoga sessões, remove dados pessoais, desativa suas lojas e libera os lotes automaticamente.
- **Admin bootstrap:** conta administrativa é criada/promovida no boot via `ADMIN_EMAIL` e `ADMIN_PASSWORD` no `.env` local (sem segredos versionados no repositório e sem logar a senha).

## Decisões da Fase 3 (Social)

- **Praça Central ao sul da Avenida Principal:** o mapa `BLOCK0_LAYOUT` foi expandido para `48×42` tiles (`768×672 px`) mantendo inalteradas as coordenadas e o spawn da Rua 1, adicionando a Praça Central (`plazaRect`, `y: 448..640`) com fonte, bancos, 2 mesas de voz (`voice:plaza:mesa-1`, `voice:plaza:mesa-2`), Mural *"Estou procurando..."* e Quadro de Eventos.
- **Voz consentida e autoritativa (`VoiceTransport` / `WebRTCVoiceTransport`):**
  - Abstração `VoiceTransport` pronta para troca futura por `LiveKitVoiceTransport`.
  - **Regra 1 inegociável:** `navigator.mediaDevices.getUserMedia({ audio: true })` só é invocado após aceite/confirmação explícita do usuário (`accept()`/`joinZone()`), nunca em convite, recusa ou proximidade.
  - Autenticação autoritativa via cookie `HttpOnly` `st_session` no handshake Socket.IO (`AUTH_REQUIRED` para anônimos); limite de `5` participantes por sala (`ROOM_FULL`); bloqueio bidirecional impedindo entrada/convite e encerrando chamadas compartilhadas ativas (`reason: 'blocked'`); auto-desconexão ao sair da loja, teleportar ou afastar `> 96 px` da mesa (`reason: 'moved_away'`); sinalização WebRTC restrita a pares na mesma sala sem bloqueio.
  - STUN/TURN configurável via `.env` (`docker-compose.coturn.yml` opcional para TURN próprio); `VOICE_FORCE_TURN=true` só ativa `forceRelay: true` quando `TURN_URLS` está configurado. Denúncias `voice_call` registram apenas metadados (sala, participantes, horário e motivo — sem gravação de áudio).
- **Presença *"De plantão"*:** `office:presence_changed` e `office:presence_snapshot` indicam em tempo real quando o dono autenticado está online na própria loja (`ownerOnline`) e se está na área do escritório (`inOfficeArea: y <= partitionY`), exibindo indicador verde na fachada e no interior.
- **Mural *"Estou procurando..."* e Quadro de Eventos:** pedidos e respostas (`plaza_requests`/`plaza_request_replies`) exigem login para escrita, validam vínculo opcional somente a loja **aprovada** do próprio autor e suportam denúncia/ocultação admin (`plaza_request`/`plaza_reply`). Eventos (`plaza_events`) têm escrita/exclusão restrita a `admin` e seed idempotente com *Happy Hour de Founders — Praça Central* semanal fixo + *Demo Day Rua 1*.

## Decisões da Fase 4 (Metrópole Corporativa & Escala)

- **Metrópole 2×2 (`108×84` tiles = `1728×1344 px`):** expandida mantendo as coordenadas da Rua 1 e da Praça Central intactas, com **4 distritos** (`Vendas & Marketing`, `IA & Dados`, `Dev & Produto`, `Finanças & Ops`), **Boulevard Corporativo** vertical com 5 torres marco (`corporate_tower_tall`) e **40 lotes** sem sobreposição (24 lotes iniciais + 16 lotes de expansão pré-alocados).
- **Expansão automática de quarteirões:** `town_blocks` (`UNIQUE(street_id, block_index)`) + `checkAndUnlockExpansionBlock` liberam automaticamente os lotes `6..9` (`blockIndex = 1`) ao restar `<= 1` lote livre em qualquer rua, emitindo `block:unlocked` para remover `expansion_barrier` e atualizar `getActiveColliders(unlockedBlocks)` em tempo real.
- **Fachadas corporativas, rodízio de outdoors e descoberta:** suporte a `facadeStyle` (`'brick' | 'corporate_tower'`); rodízio ponderado de outdoors (`billboardService.ts`, intervalo `30 s` com `.unref()` e `stop()` no shutdown) emitindo `billboards:rotated` com peso `3` para lojas recém-inauguradas (`<= 7 dias`) e `1..2` contando **apenas** recomendações de contas com `email_verified_at IS NOT NULL`; minimapa interativo (`MinimapPanel`) com densidade online por distrito, busca, rotas por perfil (`Agências`, `E-commerce`, `Solo Founders`, `Vendas`, `IA`) e teleporte rápido (`player:teleport_district`, `player:teleport_lot`).
- **Voz ad-hoc na rua & selo ao vivo:** `VoiceManager` suporta salas `voice:street:<callId>` que permanecem ativas ao caminhar na rua (mantendo `AUTH_REQUIRED`, limite `5` pessoas, bloqueio bidirecional e sinalização restrita à mesma sala). Selo embeddable `GET /embed/badge/:slug` retorna SVG escapado contra XSS (`Cache-Control: public, max-age=15`, `X-Content-Type-Options: nosniff`) alternando entre *"Escritório online"* e *"Loja aberta 24/7"*.
- **Operação & Teste de Carga (`Dockerfile` + `npm run test:load`):** `Dockerfile` multi-stage Node 22 servindo SPA de `apps/web/dist` no Fastify em produção (`DATABASE_PATH=/data/saas-town.sqlite`, `UPLOADS_DIR=/data/uploads`). Benchmark real com **100 clientes Socket.IO simultâneos** (`apps/server/scripts/load-test.ts`):
  - `clients`: `100`
  - `totalMovePackets`: `1000` em `221.8 ms`
  - `joinLatency`: `p50: 125.8 ms` / `p95: 241.4 ms`
  - `chatLatency`: `p50: 151.3 ms` / `p95: 155.1 ms`
  - `heapUsed`: `41.2 MB` / `rss`: `224.3 MB`
  - `errors`: **`0`**

## Plano Comunidade — Fase 0: Segurança e Limpeza (0.1–0.5)

Decisões aplicadas para endurecer segurança, moderação e operação antes do lançamento em modo comunidade sem monetização:

- **0.1 Identidade de visitante em cookie `HttpOnly` assinado (`st_guest`):** `GET /api/session/guest` emite cookie `st_guest` (`HttpOnly`, `SameSite=Lax`, `Secure` em produção) assinado com HMAC-SHA256 e validado com `timingSafeEqual` (`apps/server/src/services/guestIdentity.ts`). As rotas `GET/POST/DELETE /api/blocks`, `POST /api/reports`, `POST /api/stores/:id/analytics` e o evento `player:join` no Socket.IO derivam a identidade exclusivamente de `st_session` ou `st_guest` e **nunca confiam** em `actorKey`, `blockerKey` ou `reporterKey` enviados pelo cliente (`401` em `/api/blocks` sem cookie válido).
- **0.2 Moderação de pessoas (`moderation_sanctions`) e retenção de `ip_hash`:** nova tabela `moderation_sanctions` e colunas aditivas `target_actor_key` e `resolution_action` em `reports`. Admins podem aplicar `kick` (expulsão imediata via `moderation:kicked` + desconexão) ou `suspend` (suspensão temporária com motivo e `expiresAt`) tanto em contas quanto em visitantes, a partir de `PATCH /api/admin/reports/:id`, `POST /api/admin/moderate` ou `PATCH /api/admin/users/:id`. Para visitantes, a proteção contra retorno após limpar `localStorage` combina o cookie assinado `st_guest` com **`ip_hash` temporário** (HMAC-SHA256 truncado e salgado com `COOKIE_SECRET`, **nunca** IP em texto claro), com retenção padrão de **`24 h`** configurável via `IP_HASH_RETENTION_HOURS` e purga automática no boot e nas gravações/consultas (`purgeExpiredIpHashes`). **Limitação conhecida:** uso de VPN, proxy ou troca de IP pode contornar a verificação por `ip_hash`.
- **0.2 Buffer server-side de chat, apelidos reservados e `serverRole`:** `ChatService` mantém buffer circular em memória das últimas **`500` mensagens** (`CHAT_SERVER_BUFFER_MAX`). Em `POST /api/reports` com `targetType = 'chat_message'`, o servidor copia texto e `targetActorKey` autoritativos do buffer (ou grava `[mensagem não encontrada no buffer recente do servidor]`). Apelidos reservados (`"Admin"`, `"Moderador"`, `"Staff"`, `"Suporte"`, `"Equipe"`, `"SaaS Town"`, `"mod"` e variações leetspeak/acentuadas) são validados via `validateDisplayName` em `packages/shared`, bloqueados no cadastro (`400`) e na troca de perfil (preservando o nome anterior) e substituídos por `"Visitante"` no join. O campo `PlayerSnapshot.serverRole` (`'admin' | 'member' | null`) é atribuído exclusivamente pelo servidor.
- **0.3 Anti-abuso, revisão de lojas e e-mail transacional:** rate limits server-side adicionados em `voice:invite` (`5 s`), teleporte (`2 s`), troca de perfil (`3 s`) — emitindo `player:rate_limited` — e `POST /api/stores/:id/analytics` (`30/min`), além de `POST /api/reports` por `${reporterKey}:${ip}`. Chamadas de voz agora exigem `emailVerified: true` (`AUTH_REQUIRED` se não verificado) e a voz na rua fica desativada por padrão (`FEATURE_STREET_VOICE=false`). Em `PATCH /api/admin/stores/:id`, a ação `reject` exige `reason` (mín. 3 chars), marca a loja como `inactive`, limpa `lotIndex = null` liberando o lote e emite `store:removed`, além de disparar e-mail ao dono tanto em aprovação quanto em rejeição (`sendStoreDecisionEmail`). O painel Admin exibe aviso fixo de que o SaaS Town não verifica posse do domínio informado, e o upload de logo em loja já `approved` permanece roteado por `pending_changes` até aprovação.
- **0.4 Modo Comunidade via feature flags (sem remover tabelas):** `FEATURE_STREET_VOICE=false`, `FEATURE_COUPONS=false`, `FEATURE_PRIVATE_LEADS=false` e `FEATURE_CONVERSION_METRICS=false` por padrão (expostas em `GET /api/features` e em `GET /api/town/state`). Com as flags desligadas, a UI oculta voz na rua, cupons, leads privados e `visitToLeadRate`, e o backend responde `403` em `/api/stores/:id/coupon/claim` e `kind: 'lead'` (e `INVALID_ZONE` em `voice:street:*`). **Nenhuma tabela foi removida** do SQLite; perguntas públicas, recomendações e outdoors permanecem ativos.
- **0.5 Endurecimento de produção e backup/restauração:** em `NODE_ENV=production`, `assertProductionEnv()` falha rápido no boot caso `COOKIE_SECRET` tenha menos de 32 caracteres ou `SMTP_HOST` esteja ausente; `emailService` jamais imprime tokens ou URLs via `console.info` em produção; Fastify respeita `TRUST_PROXY` (`false`, `true`, número de hops ou IP/subnet). Os scripts `apps/server/scripts/backup.ts` (`npm run backup`) e `apps/server/scripts/restore.ts` (`npm run restore`) fazem backup online WAL-safe via `db.backup()`, copiam `uploads/`, geram e validam `manifest.json` com checksums SHA-256 e removem `-wal`/`-shm` obsoletos na restauração.

## Plano Comunidade — Fase 1: Ajuda mútua (1.1–1.3)

Decisões aplicadas para priorizar ajuda mútua e descoberta humana sem poluir o mapa nem criar rankings competitivos:

- **1.1 Perfil *"Posso ajudar / Preciso de ajuda"* (`user_topics`):** nova tabela SQLite `user_topics(user_id, topic, kind, created_at)` com `kind` em `('offer', 'need')`, `PRIMARY KEY (user_id, topic, kind)`, índice `idx_user_topics_kind_topic` e lista fechada de **10 temas** (`marketing`, `vendas`, `seguranca`, `produto`, `codigo`, `design`, `juridico`, `financas`, `parcerias`, `outros`). Os endpoints `GET/PUT /api/profile/topics` (`requireAuth`, rate-limit `20/min`) validam até **`3` temas por lista**, integram os tópicos ao `AuthUser` (`/api/auth/me`), incluem `topics` em `exportUserData` e apagam `user_topics` em `deleteUserAccount` (LGPD). O `PlayerSnapshot` carrega `offerTopics`, `needTopics` e `helpfulRepliesCount` do servidor e atualiza em tempo real via `player:profile_updated`.
- **1.1 Filtro *"Quem pode me ajudar"*:** `GET /api/community/helpers?topic=` (rate-limit `60/min`) retorna apenas usuários autenticados online que oferecem o tema (calculando `districtId` na rua ou `null` dentro de loja), exclui o próprio chamador e **exclui rigorosamente bloqueios bidirecionais (`isBlockedBetween`)**. Na UI, o nametag no mapa permanece limpo: o destaque acontece apenas por um halo esmeralda discreto nos pés quando ativado em `HelpFinderModal`.
- **1.2 Mural de Ajuda evoluído:** migração aditiva em `plaza_requests` (`kind`: `duvida`/`feedback`/`parceria`/`procurando`, `topic`, `status`: `open`/`resolved`, `helpful_reply_id`) e em `plaza_request_replies` (`is_helpful`, `marked_helpful_at`). `GET /api/plaza/requests` aceita filtros combináveis (`kind`, `topic`, `unanswered=true`, `category`). Apenas o autor do pedido pode marcar uma resposta como útil via `POST /api/plaza/requests/:id/helpful` (`403` para terceiros), sendo **proibida auto-marcação** (`400`, zero contagem de respostas a si mesmo). A marcação fecha o pedido como `resolved`, atualiza o contador discreto `helpfulRepliesCount` (sem ranking ou leaderboard por volume) e emite `player:profile_updated` ao ajudante. Autor ou admin podem alternar `open`/`resolved` via `PATCH /api/plaza/requests/:id/status`.
- **1.3 Loja como apresentação:** colunas aditivas opcionais em `saas_stores` (`product_stage`, `what_i_learned`, `where_im_stuck`, `partnership_offer`, `partnership_seek`), com validação Zod (`400` chars para aprendizados/travamento, `300` chars para parcerias) e **mesma moderação das lojas**: entram na fila `pending` na criação e vão para `pending_changes` quando editadas em loja já `approved` (mantendo a versão aprovada no ar até aprovação administrativa), sendo exibidas no `AdminPanelModal`, `StoreKioskModal` e `StorePublicPage`.

## Plano Comunidade — Fase 2: Ninguém fica sem resposta

Decisões aplicadas para garantir retorno a quem pergunta e evitar spam de e-mail mesmo após reinícios:

- **Tabelas aditivas (`notifications`, `notification_preferences`, `email_dispatch_log`):**
  - `notifications(id, user_id, kind, title, body, reference_type, reference_id, store_slug, topic, read_at, created_at)` com índices `(user_id, created_at)` e `(user_id, read_at)`, cobrindo os 4 tipos `plaza_reply`, `store_question`, `store_question_answer` e `topic_request`. Persiste avisos para usuários offline e entrega em tempo real via `'notification:new'` quando online.
  - `notification_preferences(user_id PRIMARY KEY, email_plaza_reply DEFAULT 1, email_store_question DEFAULT 1, email_store_question_answer DEFAULT 1, email_topic_digest DEFAULT 1, email_weekly_digest DEFAULT 0, updated_at)` — o **resumo semanal inicia desligado por padrão** (opt-in explícito).
  - `email_dispatch_log(idempotency_key PRIMARY KEY, user_id, job_kind, period_key, sent_at)` com índice `(user_id, job_kind, period_key)` garante envio atômico via `INSERT OR IGNORE` (`changes === 1`), impedindo e-mails duplicados mesmo após reinício ou reexecução do agendador (com `releaseEmailDispatch` em caso de falha de envio para permitir nova tentativa).
- **Anti-spam, bloqueios e agrupamento em `America/Sao_Paulo`:**
  - Respostas no Mural (`plaza_reply`), perguntas públicas em lojas (`store_question`) e respostas às perguntas (`store_question_answer`) geram notificação in-app + e-mail imediato (se habilitado), respeitando bloqueios bidirecionais (`isBlockedBetween`) e **nunca** notificando o próprio autor.
  - Novos pedidos em temas oferecidos (`topic_request`) criam notificação in-app imediata, mas **não** disparam e-mail avulso: `runDailyTopicDigest()` agrupa os pedidos das últimas 24 h em **no máximo 1 e-mail por usuário por dia** (`topic_digest:<userId>:<YYYY-MM-DD>` em `America/Sao_Paulo`).
  - `runWeeklyDigest()` roda apenas às segundas-feiras em `America/Sao_Paulo` (`weekly_digest:<userId>:<YYYY-Www>`) exclusivamente para contas com `email_weekly_digest = 1`, trazendo pedidos abertos nos temas do usuário, lojas aprovadas não-demo dos últimos 7 dias e o próximo encontro em `plaza_events`. O agendador usa `setInterval(...).unref()` e fica desabilitado por padrão em `NODE_ENV === 'test'`.
- **Token HMAC de descadastro (30 dias):** links `/cancelar-notificacoes?token=...` usam token `base64url(payload).hmacHex` assinado com `COOKIE_SECRET` (`HMAC-SHA256` + `timingSafeEqual`, validade de 30 dias), aceito por `GET/POST /api/notifications/unsubscribe` (público, rate-limit `30/min` por IP) com escopos `plaza_reply`, `store_question`, `store_question_answer`, `topic_request`, `weekly_digest` e `all`. Tokens adulterados ou expirados são recusados com `400`, e nenhum token é impresso em logs em produção.
- **Outdoor da praça 48h+ (`bb-tower-east-plaza`):** `billboardService` consulta `plazaRepo.listUnansweredRequestsOlderThan(cutoffMs)` e, quando há pedido aberto sem resposta há `>= 48 h`, exibe no slot `bb-tower-east-plaza` (`contentKind: 'unanswered_request'`) com badge âmbar *"Sem resposta 48h+"*, tema e botão *"Responder no Mural"* (abrindo o pedido focado). Ao responder ou atualizar o status do pedido, o slot retorna imediatamente à rotação normal de lojas.
- **LGPD:** `exportUserData` inclui `notificationPreferences` e `notifications`, e `deleteUserAccount` apaga `notifications`, `notification_preferences` e `email_dispatch_log`.

## Plano Comunidade — Fase 3: Cidade viva

Decisões aplicadas para dar vida e acolhimento à cidade sem poluir o mapa nem comprometer segurança/moderação:

- **Livro de visitas das lojas (`store_guestbook_entries`):** nova tabela SQLite `store_guestbook_entries(id, store_id, author_id, message, is_hidden, created_at)` com índice `(store_id, created_at DESC)`. Permite recados curtos (`3..240` caracteres) em lojas aprovadas (`GET/POST /api/stores/:id/guestbook`, rate-limit `60/min` leitura e `10/min` escrita), respeitando bloqueios bidirecionais com o dono (`403`). Somente o dono da loja ou um Admin podem ocultar/reexibir recados (`PATCH /api/stores/:id/guestbook/:entryId`, `403` para terceiros) e visualizar entradas ocultas (`includeHidden=true`). Denúncias suportam `targetType: 'guestbook_entry'`, ocultando a entrada ao serem resolvidas com `action: 'hide'`.
- **Selo de Anfitrião (`users.is_host`) exclusivo do Admin:** coluna aditiva `is_host INTEGER NOT NULL DEFAULT 0` em `users` (`ensureUsersColumns`). Somente `admin` concede ou revoga o selo via `PATCH /api/admin/users/:id { isHost }` (`403` para membros comuns); o servidor **nunca** aceita `isHost` enviado pelo cliente no `player:join`. O selo reflete em `/api/auth/me`, `PlayerSnapshot.isHost` (atualizado ao vivo por `player:profile_updated`), nametag (`★`), `PlayerActionMenu` e recados do livro de visitas (`authorIsHost`).
- **Emotes autoritativos (`wave`, `clap`, `sit`):** evento Socket.IO `player:emote` validado por `isValidEmoteKind` com rate-limit autoritativo de **`6` emotes / `10 s`** por `actorKey` (emitindo `player:rate_limited { action: 'emote' }`). `wave` e `clap` exibem badge discreto por `2,5 s`; `sit` persiste em `PlayerSnapshot.activeEmote` e é limpo automaticamente ao ocorrer movimento real (`> 2 px`). O broadcast na sala respeita bloqueios bidirecionais (`isBlockedBetween`).
- **Primeira visita (até 3 pedidos compatíveis):** `GET /api/plaza/requests/matched?intent=&limit=3` (rate-limit `60/min`) retorna no máximo `3` pedidos abertos não ocultos (excluindo próprios e bloqueados bidirecionalmente), priorizando temas do perfil (`profile_topics`: `offer` > `need` > sem resposta), com fallback por intenção (`intent`) ou recentes sem resposta (`recent`). No cliente, exibido uma única vez após concluir o onboarding (`hasSeenWelcomeMatches` no `localStorage`).
- **LGPD:** `exportUserData` inclui `guestbookEntries`, e `deleteUserAccount` remove os registros do usuário em `store_guestbook_entries`.

## Plano Comunidade — Fase 4: Encontros

Decisões aplicadas para organizar encontros recorrentes, rodas temáticas e clínicas de produto aproveitando a Praça Central e os escritórios existentes:

- **Schema & migrações aditivas (`plaza_events`, `plaza_event_rsvps`, `email_event_reminder`):** `plaza_events` ganha `format` (`roda_tematica`, `clinica_produto`, `encontro_comunidade`), `topic`, `duration_minutes` (`15..480`, padrão `60`), `timezone` (`America/Sao_Paulo`), `venue_kind` (`plaza_mesa_1`, `plaza_mesa_2`, `store_office`, `external`), `venue_store_slug` e `external_url`. Nova tabela `plaza_event_rsvps(event_id, user_id, reminder_enabled, created_at)` com `PRIMARY KEY (event_id, user_id)` e índice em `(user_id)`. `notification_preferences` recebe `email_event_reminder INTEGER NOT NULL DEFAULT 1`.
- **Seed inicial:** mantém o Happy Hour semanal e o Demo Day; quando `plaza_events` está vazio, semeia também 1 **Roda Temática** (`plaza_mesa_2`, tema `marketing`) e 1 **Clínica de Produto** (`store_office`, `flowcrm`, tema `produto`).
- **Permissões, fuso horário e link externo seguro:** `POST /api/plaza/events` (rate-limit `10/min`) permite agendamento por **Admin ou Anfitrião (`isHost`)** (`403` para membro comum), e `DELETE /api/plaza/events/:id` por Admin ou criador (`403` para terceiros). Horários sem offset (`YYYY-MM-DDTHH:mm`) são normalizados em `America/Sao_Paulo` (`-03:00`) via `normalizeEventStartsAtIso` e exibidos com `formatDateTimeSaoPaulo`. Como a voz na cidade comporta até `5` pessoas por sala (`EVENT_VOICE_CAPACITY_MAX`), eventos aceitam `externalUrl` opcional validada por `isSafeHttpUrl` (`400` para esquemas inseguros como `javascript:`).
- **RSVP e calendário `.ics` (RFC 5545):** `POST /api/plaza/events/:id/rsvp` (`requireAuth`, `30/min`) confirma, atualiza `reminderEnabled` ou cancela presença, retornando `rsvpCount`, `viewerRsvped` e `viewerReminderEnabled`. `GET /api/plaza/events/:id/ics` (público, `60/min`) gera `.ics` válido (`VCALENDAR`, `VEVENT`, `DTSTART`, `DTEND`, `SUMMARY`, `LOCATION`, `URL`, `VALARM -PT30M`) com escaping RFC 5545 e `Content-Type: text/calendar; charset=utf-8`.
- **Lembretes idempotentes (`runEventReminders`):** o agendador verifica eventos entre `now` e `now + 60 min`, seleciona RSVPs com `reminder_enabled = 1` de contas ativas, faz claim atômico `event_reminder:<eventId>:<userId>:<startsAt>` em `email_dispatch_log`, cria notificação in-app `event_reminder` (`referenceType: 'plaza_event'`) + `'notification:new'` e envia e-mail (se `emailEventReminder` estiver ativo) com horário de Brasília, local/link externo e links HMAC de descadastro (`event_reminder` e `all`).
- **LGPD:** `exportUserData` inclui `eventRsvps`, e `deleteUserAccount` apaga os registros do usuário em `plaza_event_rsvps`.

## Validação do Phaser 4 (`4.3.0`)

Descobertas confirmadas na implementação da Fase 0 (consultando `node_modules/phaser/skills/` e validando com `typecheck`, `test` e `build` em `@saas-town/web`):

- [x] `npm install` instala `phaser` `4.3.0` (`Phaser.VERSION === '4.3.0'`) sem `@types/phaser` (tipos nativos via `import Phaser from 'phaser'`).
- [x] `roundPixels` vem `false` por padrão no v4 (habilitado com `pixelArt: true` + `roundPixels: true`). Além disso, `cam.startFollow(target, true, ...)` **precisa** receber `roundPixels = true` como 2º argumento, senão reseta `cam.roundPixels` para `false`. O lerp de follow já é independente de framerate na `4.3.0`, e o zoom inteiro aplica floor na origem da câmera para evitar flicker em viewports ímpares.
- [x] `Phaser.Scale.NONE` é obrigatório para escala inteira nítida (`FIT`/`RESIZE` ignoram `scale.zoom`). Redimensionamentos usam `game.scale.resize(w, h)` e a Scene escuta `Phaser.Scale.Events.RESIZE` (removido em `Phaser.Scenes.Events.SHUTDOWN`, sem chamar `this.cameras.resize()`).
- [x] `setTintFill` foi removido no v4: o tinting usa `setTint(color).setTintMode(Phaser.TintModes.MULTIPLY)` atrás de guarda `this.renderer.type === Phaser.WEBGL` (pois `Phaser.AUTO` pode cair para Canvas se WebGL falhar).
- [x] Conversão ponteiro→mundo usa `this.cameras.main.getWorldPoint(pointer.x, pointer.y)` e `Phaser.Math.Vector2` (`Phaser.Geom.Point` foi removido no v4). Tiles e sprites aplicam `setVertexRoundMode('fullAuto')` para evitar fissuras/emendas durante movimento de câmera.
- [x] TypeScript `strict: true` + `noUncheckedIndexedAccess: true` compila sem supressões inseguras.
- [x] Validação visual ao vivo no navegador (Phaser 4.3.0 em `http://localhost:5173`): 60 FPS estáveis, Zoom 2x inteiro com pixel art nítida sem borrão ou fissuras, movimentação 4 direções (WASD + setas + clique/toque), colisões e Y-sorting atrás/na frente de props e sob toldo/telhado confirmados. *Observação de ambiente:* o proxy `/api/health` do Vite só retornou `EPERM` sob o sandbox restrito, enquanto o contrato real de `GET /api/health` + seed idempotente (4 lojas demo, sem `coupon_code`) foi validado nos testes do Fastify.

## Estratégia de Arte e Pendências de Arte (Regra 8)

Para destravar a Fase 0 sem custo e sem risco de licença ou redistribuição em repositório público, adotou-se arte **autoral 16×16** programática/modular (`apps/web/scripts/generate-assets.mjs`, PNGs em `apps/web/public/assets/`) atrás de `apps/web/src/game/assets/assetManifest.ts`, permitindo troca futura por pack comercial licenciado ou arte manual polida em Aseprite/LibreSprite sem alterar a lógica do jogo.

Conforme a **Regra 8** (*"Arte provisória é permitida só se estiver listada como pendência"*), todos os **35 IDs lógicos** de `AssetLogicalId` e as **6 skins de avatar chibi** iniciam como `provisório`:

| ID lógico / Skin | Dimensão base | Status | Origem (Fases 0–4) | Pendência para versão final |
|---|---|---|---|---|
| `brick_wall` | 112×112 (`image`) | `provisório` | Prop autoral `props/brick_wall.png` | Refinamento manual de textura/variações de tijolo ou pack comercial licenciado |
| `awning` | 96×16 (`image`) | `provisório` | Prop autoral `props/awning.png` (tintável) | Variantes de cor e sombra mais rica para fachadas comerciais |
| `glass_door` | 32×32 (`image`) | `provisório` | Prop autoral `props/glass_door.png` | Reflexos/quadros de abertura animada na entrada da loja (Fase 1) |
| `streetlamp` | 16×48 (`image`) | `provisório` | Prop autoral `props/streetlamp.png` | Detalhe de luminária e halo suave opcional (sem quebrar estética pixel) |
| `billboard_street` | 48×48 (`image`) | `provisório` | Prop autoral `props/billboard_street.png` | Moldura final e suporte dinâmico a criativos de rodízio (Fase 4) |
| `billboard_roof` | 64×32 (`image`) | `provisório` | Prop autoral `props/billboard_roof.png` (`overhead`) | Estrutura metálica refinada e encaixe por loja/outdoor |
| `car_red` | 64×32 (`image`) | `provisório` | Prop autoral `props/car_red.png` | Polimento de sombreamento 3/4 e cores adicionais para variedade |
| `bus_stop` | 64×48 (`image`) | `provisório` | Prop autoral `props/bus_stop.png` | Abrigo de vidro/placa detalhados coerentes com o conceito exterior |
| `avatar_base` | 16×32/frame (`spritesheet` 64×128) | `provisório` | Spritesheet autoral `sprites/avatar_base.png` (4 direções) | Acabamento de cabelo/roupas modulares e frames extras de caminhada |
| `sidewalk` | 16×16 (`tile`, idx 2) | `provisório` | `tileset-urban-16.png` (`margin: 1, spacing: 2`) | Variações sutis de ladrilho/desgaste urbano |
| `asphalt` | 16×16 (`tile`, idx 5) | `provisório` | `tileset-urban-16.png` (`margin: 1, spacing: 2`) | Textura de asfalto com granulação e faixas desgastadas |
| `crosswalk` | 16×16 (`tile`, idx 7) | `provisório` | `tileset-urban-16.png` (`margin: 1, spacing: 2`) | Variação de desgaste/borda da faixa de pedestres |
| `tree` | 32×48 (`image`) | `provisório` | Prop autoral `props/tree.png` | Variações de copa/espécie e leve balanço opcional |
| `cafe_table` | 32×32 (`image`) | `provisório` | Prop autoral `props/cafe_table.png` | Variantes com guarda-sol e assentos adicionais |
| `free_lot_sign` | 48×32 (`image`) | `provisório` | Prop autoral `props/free_lot_sign.png` | Placa final de disponibilidade/reserva para lotes livres |
| `interior_wood` | 16×16 (`tile`, idx 0/1) | `provisório` | `tileset-interior-16.png` (72×36, `margin: 1, spacing: 2`) | Variações de régua/brilho de piso de madeira para showroom |
| `interior_carpet` | 16×16 (`tile`, idx 2/3) | `provisório` | `tileset-interior-16.png` (72×36, `margin: 1, spacing: 2`) | Trama/sombra mais rica no carpete do escritório |
| `interior_wall` | 16×16 (`tile`, idx 4/5) | `provisório` | `tileset-interior-16.png` (72×36, `margin: 1, spacing: 2`) | Textura de parede bege, rodapé e opções de tema por loja |
| `glass_partition` | 32×32 (`image`) | `provisório` | Prop autoral `props/glass_partition.png` | Reflexos/transparência refinados da divisória showroom/escritório |
| `demo_kiosk` | 32×32 (`image`) | `provisório` | Prop autoral `props/demo_kiosk.png` | Variações de tela/dashboard e destaque visual interativo |
| `feature_board` | 80×32 (`image`) | `provisório` | Prop autoral `props/feature_board.png` | Mural de cortiça/post-its refinado conforme `flowcrm_saas_store_interior.jpg` |
| `reception_desk` | 80×32 (`image`) | `provisório` | Prop autoral `props/reception_desk.png` | Balcão 24/7 detalhado com monitor e planta |
| `lounge_sofa` | 48×64 (`image`) | `provisório` | Prop autoral `props/lounge_sofa.png` | Conjunto de sofá/tapete/mesinha com sombreamento 3/4 polido |
| `office_table` | 96×48 (`image`) | `provisório` | Prop autoral `props/office_table.png` | Mesa de reunião com cadeiras e notebook refinados |
| `office_desk` | 80×32 (`image`) | `provisório` | Prop autoral `props/office_desk.png` | Escrivaninha do founder com 2 monitores e acessórios |
| `avatar_indigo` | 16×32/frame (`spritesheet` 64×128) | `provisório` | Skin `indigo` (`sprites/avatar_indigo.png`) | Versão final polida / customização modular |
| `avatar_emerald` | 16×32/frame (`spritesheet` 64×128) | `provisório` | Skin `emerald` (`sprites/avatar_emerald.png`) | Versão final polida / customização modular |
| `avatar_coral` | 16×32/frame (`spritesheet` 64×128) | `provisório` | Skin `coral` (`sprites/avatar_coral.png`) | Versão final polida / customização modular |
| `avatar_amber` | 16×32/frame (`spritesheet` 64×128) | `provisório` | Skin `amber` (`sprites/avatar_amber.png`) | Versão final polida / customização modular |
| `avatar_sky` | 16×32/frame (`spritesheet` 64×128) | `provisório` | Skin `sky` (`sprites/avatar_sky.png`) | Versão final polida / customização modular |
| `avatar_plum` | 16×32/frame (`spritesheet` 64×128) | `provisório` | Skin `plum` (`sprites/avatar_plum.png`) | Versão final polida / customização modular |
| `plaza_cobble` | 16×16 (`tile`, idx 16–19) | `provisório` | `tileset-urban-16.png` (`4×5`, `72×90`, `margin: 1, spacing: 2`) | Variação/desgaste manual de paralelepípedo, borda e zona de voz |
| `fountain` | 64×48 (`image`) | `provisório` | Prop autoral `props/fountain.png` | Quadros opcionais de água cintilante animada |
| `park_bench` | 48×32 (`image`) | `provisório` | Prop autoral `props/park_bench.png` | Refinamento de sombreamento madeira/ferro |
| `voice_table` | 48×32 (`image`) | `provisório` | Prop autoral `props/voice_table.png` | Refinamento visual do ícone de microfone e variantes |
| `request_board` | 48×48 (`image`) | `provisório` | Prop autoral `props/request_board.png` | Detalhe manual de telhado e cartazes do mural |
| `events_board` | 48×48 (`image`) | `provisório` | Prop autoral `props/events_board.png` | Detalhe manual de calendário, relógio e moldura |
| `corporate_tower` | 112×128 (`image`) | `provisório` | Prop autoral `props/corporate_tower.png` | Variações de fachada de vidro espelhado e iluminação noturna |
| `corporate_tower_tall` | 128×160 (`image`) | `provisório` | Prop autoral `props/corporate_tower_tall.png` | Polimento de detalhes arquitetônicos do boulevard/heliponto |
| `expansion_barrier` | 48×32 (`image`) | `provisório` | Prop autoral `props/expansion_barrier.png` | Placa/textura definitiva de quarteirão em expansão |
| `billboard_tower` | 80×48 (`image`) | `provisório` | Prop autoral `props/billboard_tower.png` (`overhead`) | Estrutura metálica refinada e criativos dinâmicos por loja |

> **Nota de versionamento:** os arquivos de referência `docs/design-v2.pdf`, `docs/conceitos/saas_town_exterior_street.jpg` e `docs/conceitos/flowcrm_saas_store_interior.jpg` estão versionados em `docs/` no commit inicial da Fase 0.
