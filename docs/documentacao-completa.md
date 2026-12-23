# SaaS Town — Documentação Completa do Produto e Arquitetura

> **Versão documentada:** `main` (`314d2b9`) — **Fases 0, 1, 2, 3 e 4 concluídas (v2 completa)**  
> **Política de consentimento vigente:** `v1.0-2026-12`  
> **Idioma oficial:** Português do Brasil (pt-BR)

---

## Sumário

1. [Visão Geral e Proposta de Valor](#1-visão-geral-e-proposta-de-valor)
2. [Guia Completo de Funcionalidades (Como Funciona na Prática)](#2-guia-completo-de-funcionalidades-como-funciona-na-prática)
   - [2.1 Entrada sem Cadastro (Visitante Anônimo)](#21-entrada-sem-cadastro-visitante-anônimo)
   - [2.2 Metrópole Corporativa 2D em Pixel Art 3/4](#22-metrópole-corporativa-2d-em-pixel-art-34)
   - [2.3 Minimapa, Rotas por Perfil e Teleporte](#23-minimapa-rotas-por-perfil-e-teleporte)
   - [2.4 Outdoors Dinâmicos com Rodízio Ponderado](#24-outdoors-dinâmicos-com-rodízio-ponderado)
   - [2.5 Lojas e Escritórios (Interiores Dinâmicos)](#25-lojas-e-escritórios-interiores-dinâmicos)
   - [2.6 Chat por Proximidade e Voz Sempre Consentida](#26-chat-por-proximidade-e-voz-sempre-consentida)
   - [2.7 Praça Central: Mural "Estou procurando..." e Quadro de Eventos](#27-praça-central-mural-estou-procurando-e-quadro-de-eventos)
   - [2.8 Jornada do Founder, Distribuição e Expansão Automática](#28-jornada-do-founder-distribuição-e-expansão-automática)
3. [Segurança, Moderação e LGPD](#3-segurança-moderação-e-lgpd)
4. [Arquitetura Técnica e Referência Completa](#4-arquitetura-técnica-e-referência-completa)
   - [4.1 Monorepo e Stack (Versões Reais)](#41-monorepo-e-stack-versões-reais)
   - [4.2 Páginas da Aplicação Web (SPA)](#42-páginas-da-aplicação-web-spa)
   - [4.3 Referência Completa de Rotas HTTP / REST](#43-referência-completa-de-rotas-http--rest)
   - [4.4 Referência de Eventos Socket.IO](#44-referência-de-eventos-socketio)
   - [4.5 Banco de Dados SQLite (16 Tabelas, Pronto para PostgreSQL)](#45-banco-de-dados-sqlite-16-tabelas-pronto-para-postgresql)
   - [4.6 Pipeline de Arte Modular (Regra 8)](#46-pipeline-de-arte-modular-regra-8)
5. [Qualidade, Benchmark de Carga e Operação](#5-qualidade-benchmark-de-carga-e-operação)
   - [5.1 Suíte de Testes e Lint](#51-suíte-de-testes-e-lint)
   - [5.2 Benchmark Real de Carga (100 Usuários Simultâneos)](#52-benchmark-real-de-carga-100-usuários-simultâneos)
   - [5.3 Execução Local, Docker e TURN Opcional](#53-execução-local-docker-e-turn-opcional)
   - [5.4 Variáveis de Ambiente (`.env.example`)](#54-variáveis-de-ambiente-envexample)
6. [Evoluções Futuras (Roadmap Pós-v2)](#6-evoluções-futuras-roadmap-pós-v2)

---

## 1. Visão Geral e Proposta de Valor

O **SaaS Town** é uma **cidade 2D em pixel art urbano 3/4 (`16×16` px)** onde visitantes, compradores de software, agências e founders caminham em tempo real, conversam por texto e voz (sempre com consentimento explícito), descobrem produtos SaaS em lojas interativas e participam de encontros na Praça Central.

### O problema que resolve

- **Para quem busca software (clientes, agências, operadores):** diretórios tradicionais são listas frias e cheias de links estáticos. É difícil entender rapidamente *o que o produto agrega*, tirar uma dúvida real ou falar com alguém do time sem preencher formulários agressivos.
- **Para founders de SaaS:** conquistar distribuição orgânica, descoberta qualificada e feedback direto de compradores é caro e fragmentado. Lançamentos somem do feed em poucas horas.

### Como o SaaS Town diferencia a experiência

1. **Presença viva e descoberta espacial:** cada SaaS ocupa um endereço real em uma metrópole corporativa dividida por categoria, com fachada personalizável (tijolo urbano ou torre de vidro), interior visitável e escritório com indicador **"● De plantão"**.
2. **Descoberta sem atrito:** qualquer pessoa entra e explora em segundos sem cadastro obrigatório, ou acessa o diretório acessível **`/lojas`** e páginas públicas **`/loja/:slug`** com Open Graph.
3. **Interação humana consentida:** chat de proximidade em balões, voz WebRTC apenas após aceite explícito (nunca invasiva) e demandas reais no Mural *"Estou procurando..."*.
4. **Canal de aquisição transparente:** leads privados exigem consentimento explícito para compartilhar e-mail, cupons exclusivos revelam o código apenas no resgate autenticado e o Painel do Founder mede visitas, cliques, leads e taxa de conversão sem poluir o espaço público.

---

## 2. Guia Completo de Funcionalidades (Como Funciona na Prática)

### 2.1 Entrada sem Cadastro (Visitante Anônimo)

- Ao abrir a cidade (`/`), o modal rápido **`GuestEntryModal`** permite entrar **sem e-mail e sem senha**.
- O visitante escolhe:
  - **Apelido público** (máx. `20` caracteres, sanitizado contra caracteres de controle).
  - **Cor do avatar chibi** entre **6 skins** (`indigo`, `emerald`, `coral`, `amber`, `sky`, `plum`).
  - **Tag de intenção** (ex.: `Visitante`, `Procurando CRM`, `Agência`, `Dev/Parceiro`, `Founder`, máx. `32` caracteres).
- Uma identidade persistente (`actorKey` UUID v4) é salva em `localStorage` para manter perfil, lista de silenciados e acesso a bloqueios/denúncias mesmo sem conta.
- Visitantes podem editar apelido, cor e tag a qualquer momento clicando no perfil no topo direito.

### 2.2 Metrópole Corporativa 2D em Pixel Art 3/4

- **Dimensão total:** `108 × 84` tiles de `16×16` px (**`1728 × 1344 px`**).
- **Motor gráfico:** **Phaser 4.3.0** com `pixelArt: true`, `antialias: false`, `roundPixels: true`, `Phaser.Scale.NONE` + **zoom inteiro responsivo** (zero borrão ou fissuras entre tiles em displays Retina/HiDPI), `setVertexRoundMode('fullAuto')` e **60 FPS estáveis**.
- **Organização espacial (2×2 + Praça Central + Boulevard Corporativo):**
  - **Rua 1 — Vendas & Marketing** (`vendas-marketing`, quadrante noroeste): lojas demonstração `FlowCRM` (lote 0) e `MailSpark` (lote 2).
  - **Rua 2 — IA & Dados** (`ia-dados`, quadrante nordeste): lojas demonstração `MetricPulse` (lote 0) e `SyncAI` (lote 2), ambas com fachada de torre corporativa.
  - **Rua 3 — Dev & Produto** (`dev-produto`, quadrante sudoeste).
  - **Rua 4 — Finanças & Ops** (`financas-ops`, quadrante sudeste).
  - **Boulevard Corporativo vertical:** conecta os 4 distritos com **5 torres marco** (`corporate_tower_tall`), vagas de estacionamento (`P`), faixas de pedestres, postes, carros vermelhos, ponto de ônibus, árvores e mesinha de café.
  - **Praça Central** (`praca-central`, ao sul da Rua 1): piso de paralelepípedo, fonte central, bancos, 2 mesas de voz, Mural *"Estou procurando..."* e Quadro de Eventos.
- **Capacidade total:** **40 lotes** (`4 ruas × 10 lotes`: `24` lotes iniciais `[0..5]` + `16` lotes de expansão pré-alocados `[6..9]`, sem sobreposição).
- **Controles e câmera:**
  - **4 direções** via `WASD`, setas do teclado ou clique/toque no mapa (com retículo de destino e deslize suave em quinas/colisões).
  - **Interação contextual:** tecla `E`, clique direto no objeto/porta ou botão contextual tocável acima da barra de chat (funcional no celular sem teclado).
  - **Y-sorting dinâmico:** `depth = footY` com âncora `(0.5, 1)` atrás e à frente de postes, carros, bancos, mesas, torres e demais avatares; telhados e outdoors de topo ficam sempre em camada `overhead`.
  - **Layout mobile-first (`375px`):** telemetria `FPS / Zoom` oculta abaixo de `640px`, controles por toque e minimapa recolhido por padrão em telas pequenas.

### 2.3 Minimapa, Rotas por Perfil e Teleporte

- **`MinimapPanel`** flutuante no canto inferior esquerdo (aberto no desktop, recolhível pelo botão `Mapa` no mobile).
- Exibe em tempo real:
  - Os **4 distritos** + **Praça Central** + **Boulevard Corporativo**.
  - **Contagem online por distrito** (`districtOnlineCounts`, calculada no servidor via `getDistrictAtPoint`).
  - Pontos das lojas e marcador piscante da posição do avatar.
- **Ações rápidas:**
  - **Clique em qualquer distrito** → teleporte rápido autoritativo (`player:teleport_district`).
  - **Busca rápida** por nome, categoria ou tag.
  - **Rotas por perfil:** filtros rápidos `Agências`, `E-commerce`, `Solo Founders`, `Vendas` e `IA` com correspondência estrita por `profileTags`, distrito, categoria ou tagline (com word boundary), destacando as lojas compatíveis com botão **"Ir até a loja"** (`player:teleport_lot`).

### 2.4 Outdoors Dinâmicos com Rodízio Ponderado

- Existem slots distribuídos em **calçadas, telhados e topos de torre** (`billboard_street`, `billboard_roof`, `billboard_tower`).
- **Serviço autoritativo (`billboardService.ts`):**
  - Rotaciona automaticamente a cada **`30 s`** (`BILLBOARD_ROTATION_MS = 30_000`) emitindo `billboards:rotated` para todos os clientes conectados (timer com `.unref()` e `stop()` no shutdown).
  - **Elegibilidade:** somente lojas com `status = 'approved'` (lojas `pending`, `hidden` ou `inactive` nunca aparecem).
  - **Anti-repetição:** evita colocar a mesma loja em slots adjacentes quando há ≥ 2 lojas aprovadas.
  - **Regra de peso (`computeBillboardWeight`):**
    - Lojas **recém-inauguradas** (`approvedAt` dentro de `7 dias`): **peso `3`**.
    - Demais lojas: **`1 + min(recomendaçõesVerificadas / 10, 1)`** (de `1` a **`2`**).
    - **Proteção contra fraude:** entram na conta **exclusivamente recomendações de usuários com `email_verified_at IS NOT NULL`**.
- **Interação direta:**
  - Clicar em qualquer outdoor (ou pressionar `E` perto de outdoors de calçada/torre) abre o **`OutdoorCardModal`** sem disparar movimento no mapa (`stopPropagation`), registra o evento `outdoor_click` em analytics e oferece botão **"Ir até a loja"** e link para `/loja/:slug`.

### 2.5 Lojas e Escritórios (Interiores Dinâmicos)

- **Qualquer loja aprovada** (incluindo as 4 lojas demonstração `FlowCRM`, `MailSpark`, `MetricPulse` e `SyncAI`) possui interior jogável gerado dinamicamente via `createStoreInteriorLayout(slug)` (`30 × 20` tiles = **`480 × 320 px`**).
- **Showroom frontal (piso de madeira):**
  - **3 totens interativos:**
    1. **Ver Demo (`kiosk_demo`):** link seguro (`http:`/`https:` validado por `isSafeHttpUrl`) registrando `demo_click` / `website_click`.
    2. **Principais Recursos (`kiosk_value`):** frase de valor, diferenciais (`highlights`), **Q&A público respondido** e botões **Recomendar** (com contador) e **Favoritar**.
    3. **Benefício / Cupom (`kiosk_coupon`):** exibe apenas `couponDescription`; em lojas reais, o botão **Resgatar cupom** (exige login) chama `POST /api/stores/:id/coupon/claim` e **só então revela o `couponCode`** com botão copiar.
  - **Mural "O que agrega" (`feature_board`)** e área lounge com sofá.
  - **Balcão 24/7 (`reception`):** permite alternar entre **Pergunta pública** e **Lead privado** (exige login + checkbox obrigatório *"Compartilhar meu e-mail com o time deste SaaS para retorno"*).
- **Escritório ao fundo (carpete):**
  - Separado por **divisória de vidro (`glass_partition`)** com vão central aberto (`x: 208..272`), mesa de reunião (`office_table` → zona de voz `voice:office:<slug>`) e escrivaninha do founder.
- **Presença "● De plantão":**
  - Quando o dono autenticado entra na própria loja, o servidor emite `office:presence_changed` (`ownerOnline`, `inOfficeArea: y <= partitionY`, `ownerDisplayName`), acendendo o indicador verde na fachada e no interior (e no Selo ao Vivo SVG!).
- **Lojas demonstração (`isDemo: true`):**
  - Sinalizadas com selo **"Loja demonstração"**, aviso visível *"Loja demonstração — sem captação de leads reais"* e bloqueio no servidor (`403`) para envio de leads e resgate de cupons reais.
- **Analytics na entrada:** ao entrar em uma loja, o cliente registra `visit` deduplicado em janela de `10 min`.
- **Saída:** andar até o tapete de saída (`exitRect`) ou clicar em **`← Sair para a Rua`** devolve o avatar à calçada exata daquela loja (e encerra eventual chamada de voz do escritório).

### 2.6 Chat por Proximidade e Voz Sempre Consentida

#### Chat de texto
- Barra inferior discreta (`ChatBar`) com contador de caracteres e **Histórico recolhível** (mantém últimas `100` mensagens localmente, com atalhos rápidos *Silenciar / Bloquear / Denunciar* em cada mensagem de outro usuário).
- **Limites autoritativos no servidor (`ChatService`):**
  - Máximo de **`200` caracteres** por mensagem (`CHAT_MAX_LENGTH`).
  - **Rate limit:** `1` mensagem por segundo por `actorKey` (`CHAT_RATE_LIMIT_MS = 1000`, código `rate_limited`).
  - **Balão de fala (`SpeechBubble`):** truncado em **`80` caracteres**, exibido acima do avatar por **`6 s`** (`CHAT_BUBBLE_DURATION_MS = 6000`).
  - **Raio na rua (`street:main`):** entregue apenas ao remetente e a avatares dentro de **`320 px` (`20 tiles`)** via `SpatialGrid`. Dentro de lojas (`store:<slug>`), entrega para a sala inteira.
  - **Bloqueios/silenciamento:** mensagens e balões entre usuários bloqueados são ocultados nos dois sentidos no servidor e no cliente; usuários silenciados são ocultados localmente.

#### Voz sempre consentida (Regra 1 inegociável)
- Implementada atrás da interface **`VoiceTransport`** (`WebRTCVoiceTransport` pronto para futura troca por `LiveKitVoiceTransport`).
- **Abertura de microfone 100% consentida:** `navigator.mediaDevices.getUserMedia({ audio: true })` **nunca** é chamado ao receber convite, ao recusar ou ao aproximar-se de uma mesa/escritório — **somente** após clique explícito em **Aceitar** / **Entrar na conversa por voz** (garantido por teste automatizado em `phase3.test.tsx`).
- **3 tipos de sala suportados:**
  1. **Mesas da Praça Central:** `voice:plaza:mesa-1` e `voice:plaza:mesa-2` (exige estar dentro de **`96 px`** da mesa).
  2. **Escritórios de lojas:** `voice:office:<storeSlug>` (exige estar dentro de `store:<storeSlug>`).
  3. **Voz ad-hoc na rua:** `voice:street:<callId>` (iniciada via *Convidar para voz* no menu de outro avatar; **permanece ativa** ao caminhar pela rua).
- **Regras autoritativas (`VoiceManager`):**
  - Exige **conta autenticada** via cookie `HttpOnly` `st_session` resolvido no handshake Socket.IO (anônimos recebem `AUTH_REQUIRED`). O cliente chama `socketClient.reconnect()` após login/cadastro/logout/exclusão.
  - **Limite de `5` participantes** por sala (`ROOM_FULL`).
  - **Convite com prévia (`VoiceInviteToast`):** exibe quem convidou, local, **lista de participantes já presentes na sala**, aviso de privacidade de IP no P2P (ou indicação de TURN relay) e botões **Aceitar** / **Recusar**.
  - **Troca de chamada segura:** se já está em uma chamada, exibe aviso com opção *Trocar para esta chamada*, preservando o `localStream` no evento `reason: 'switched'`.
  - **Bloqueio bidirecional:** impede convite/entrada (`BLOCKED`) e **encerra imediatamente** chamadas compartilhadas ativas (`reason: 'blocked'`).
  - **Auto-desconexão de zona:** sair da loja, teleportar, desconectar ou afastar `> 96 px` da mesa da praça encerra a participação (`reason: 'moved_away'`) e para todas as tracks de áudio.
  - **Controles em chamada (`VoiceCallBar`):** silenciar meu microfone, silenciar localmente por participante, bloquear, **denunciar chamada** (apenas metadados: sala, participantes, horário e motivo — sem gravação) e sair.
  - **STUN/TURN:** `GET /api/voice/config` entrega `iceServers` (default `stun:stun.l.google.com:19302`) e só ativa `forceRelay: true` se `VOICE_FORCE_TURN=true` **e** `TURN_URLS` estiver configurado.

### 2.7 Praça Central: Mural "Estou procurando..." e Quadro de Eventos

- **Mural "Estou procurando..." (`PlazaRequestsModal`):**
  - Leitura pública com filtro por categoria (`GET /api/plaza/requests?category=`).
  - Publicar pedido exige login (`POST /api/plaza/requests`, título até `80` chars, descrição até `500` chars).
  - Responder pedido exige login (`POST /api/plaza/requests/:id/replies`, até `400` chars) e permite **vincular uma loja própria e aprovada** (validado no servidor: `ownerId === authorId` e `status === 'approved'`), exibindo link direto para `/loja/:slug`.
  - Denúncias suportam `plaza_request` e `plaza_reply` com ocultação pelo Admin.
- **Quadro de Eventos (`PlazaEventsModal`):**
  - Agenda de **Demo Days** e **Happy Hours** (`GET /api/plaza/events`).
  - Seed idempotente cria automaticamente:
    1. **Happy Hour de Founders — Praça Central** (`recurrence: 'Semanal · Quintas 18h'`, categoria `Networking`).
    2. **Demo Day Rua 1 — Vendas & Marketing** (`recurrence: 'Mensal'`, categoria `Demo Day`).
  - Criação e exclusão de eventos restritas a **`admin`** (`401`/`403` para não-admin).

### 2.8 Jornada do Founder, Distribuição e Expansão Automática

1. **Conta, verificação e recuperação de senha (`AuthModal`):**
   - Cadastro exige aceite obrigatório de **Termos de Uso** e **Política de Privacidade** (`CONSENT_POLICY_VERSION = 'v1.0-2026-12'`).
   - E-mail transacional via `nodemailer` quando `SMTP_HOST` está configurado (em dev imprime link/token legível no console `[email:dev]`). Tokens nunca são vazados em respostas JSON.
   - Recuperação de senha (`/redefinir-senha?token=`) sempre responde `200` no *forgot-password* (evita enumeração de contas) e **revoga todas as sessões antigas** ao concluir o reset.
2. **Cadastro de SaaS (`CreateStoreModal`, `+ Cadastrar SaaS`):**
   - Exige login **+ e-mail verificado** (`requireVerifiedAuth`).
   - Limite padrão de **`2` lojas não inativas por conta** (`MAX_STORES_PER_ACCOUNT = 2`, configurável por usuário no Admin).
   - Permite escolher qualquer uma das **4 ruas**, lote livre (`0..5` iniciais ou `6..9` se bloco de expansão destravado), slug (`^[a-z0-9]+(?:-[a-z0-9]+)*$`), **estilo de fachada** (`brick` ou `corporate_tower`), cor da marca (`#RRGGBB`), frase de valor (`80` chars), descrição, até `3` diferenciais, outdoor (`40` chars), tags de perfil, URL do site/demo, cupom exclusivo e logo opcional.
   - Toda loja nova nasce como `pending` (exibida como **"Lote Reservado"** sem vazar detalhes privados) até aprovação administrativa (`meta 48h`).
3. **Upload seguro de logo (Regra 6 — `logoService.ts`):**
   - Tamanho máximo **`512 KB`** (`LOGO_MAX_BYTES`).
   - **Inspeção de magic bytes ANTES do `sharp`:** aceita exclusivamente **PNG** (`89 50 4E 47 0D 0A 1A 0A`) ou **WEBP** (`RIFF....WEBP`). Rejeita SVG (mesmo disfarçado como `.png` ou `image/png`), XML, HTML, JPEG e GIF com erro `400`.
   - Reprocessado com `sharp` (`limitInputPixels: 16_000_000`, `.rotate()`, redimensionado dentro de **`256×256`**, `.webp({ quality: 90 })`, removendo EXIF/metadados).
   - Servido em `/uploads/logos/:filename` (regex UUID `.webp`) com `X-Content-Type-Options: nosniff` e `Content-Security-Policy: default-src 'none'`.
4. **Painel do Founder (`FounderDashboardModal`):**
   - Seletor para gerenciar até `2` lojas da conta.
   - **Aba Métricas:** períodos `7d`, `30d` e `Total` com visitas, cliques em outdoor/demo/site, cupons resgatados, recomendações, leads e **taxa visita → lead (%)**. Eventos deduplicados em janela de **`10 min`**.
   - **Aba Caixa de Entrada:** exibe `Pergunta pública` e `Lead privado` (com e-mail quando `shareEmail = true`, também disparado por e-mail ao founder). Permite responder, marcar atendido ou ocultar conteúdo abusivo.
   - **Aba Editar & Divulgar:** alterações de `tagline`, `description`, `highlights`, `accentColor`, `outdoorTagline`, `profileTags`, `facadeStyle` e cupom aplicam imediatamente (`store:updated`). Alterações em **`name`, `logoUrl`, `websiteUrl` ou `demoUrl`** de loja já aprovada vão para **`pending_changes`**, mantendo a versão aprovada no ar até revisão do Admin. Inclui botão copiar link `/loja/:slug`, **desativar loja e liberar lote** (com confirmação) e card **"Selo ao Vivo para seu Site"** com preview e snippet HTML escapado (`/embed/badge/:slug`).
5. **Páginas públicas, SEO e acessibilidade:**
   - **`/lojas` (`StoresListPage`):** diretório completo **100% acessível sem depender do canvas** (landmark `<main>`, `<header>`, `<label>` explícito, `focus-visible`, busca por texto e filtro por rua).
   - **`/loja/:slug` (`StorePublicPage` + `openGraph.ts`):** página pública com badge `Loja demonstração` ou `Recém-inaugurado`, diferenciais, `couponDescription` (sem código!), botão **Entrar na loja na cidade** (`/?loja=<slug>`) e **Denunciar loja**. No Fastify, `GET /loja/:slug` injeta `<title>`, `description`, `og:title`, `og:description`, `og:type`, `og:url` e `og:image` **escapados contra XSS**.
   - **`/embed/badge/:slug` (`badge.ts`):** selo SVG dinâmico escapado contra XSS (`Cache-Control: public, max-age=15`, `X-Content-Type-Options: nosniff`), alternando entre **"Escritório online"** (verde) e **"Loja aberta 24/7"** (azul).
6. **Expansão automática da cidade (`town_blocks`):**
   - Sempre que uma rua atinge **`<= 1` lote livre** (`EXPANSION_FREE_LOTS_THRESHOLD = 1`), `checkAndUnlockExpansionBlock(streetId)` grava `block_index = 1` em `town_blocks`, libera os lotes **`6..9`** e emite **`block:unlocked`**.
   - Os clientes removem imediatamente as barreiras visuais (`expansion_barrier`) e atualizam `PlayerAvatar.setSolidRects(getActiveColliders(unlockedBlocks))` sem precisar recarregar a página.

---

## 3. Segurança, Moderação e LGPD

| Mecanismo | Implementação Real |
|---|---|
| **Autenticação e sessões** | Senhas com `scrypt` (`salt:hash`, keylen `64`) + `timingSafeEqual`. Cookie `HttpOnly` `st_session` (`SameSite=Lax`, `Secure` em `production`, `30 dias`). Apenas hash SHA-256 salvo em `sessions` e `email_tokens`. |
| **Controle de acesso** | `requireAuth` (`401`/`403` se suspenso), `requireVerifiedAuth` (exige e-mail verificado para criar loja), `requireAdmin` (`401`/`403` em `/api/admin/*` e escrita/exclusão de eventos). Checagem estrita de `ownerId` em edição/desativação/logo/dashboard/respostas/vínculo de loja. |
| **Proteção de dados privados (Regra 3)** | `PUBLIC_STORE_COLUMNS` exclui estritamente `coupon_code`, `owner_id`, `pending_changes_json`, leads e e-mails. `GET /api/town/state` retorna `store: null` para lotes `pending`/`hidden`. `GET /api/stores/:id/questions` retorna apenas `kind='question' AND status='answered' AND is_hidden=0`. `couponCode` só sai em `POST /api/stores/:id/coupon/claim` autenticado (e para o dono). |
| **Servidor autoritativo (Regra 4)** | `socketServer.ts` valida limites (`1728×1344`), velocidade (`PLAYER_MAX_SPEED_PX_PER_SEC = 144`), colisores ativos (`getActiveColliders(unlockedBlocks)`) e executa ***swept sub-stepping* de `4 px`** (`resolveMovementCollision`), impedindo atravessar paredes finas (como a divisória de vidro de `16 px`), emitindo `player:position_corrected` ao divergir `> 24 px`. `SpatialGrid` (célula `160 px`) limita chat a `320 px` e broadcast de movimento a `640 px`. |
| **Segurança comunitária (Regra 5)** | **Silenciar** (local em `localStorage`), **Bloquear bidirecional** (`user_blocks(blocker_key, blocked_key)`, separa `blockedKeys` outgoing de `blockedRelatedKeys` bidirecional no front, corta chat/balões e derruba voz nos dois sentidos) e **Denunciar** (`reports`, inclusive por visitante anônimo, rate limit `5/60s`). Tipos aceitos: `chat_message`, `user`, `store`, `voice_call`, `question`, `plaza_request`, `plaza_reply`. |
| **Painel Admin (`AdminPanelModal`)** | Visível apenas para `role === 'admin'`. **4 abas:** *Lojas* (`approve`, `reject_pending_changes`, `hide`, `deactivate`), *Denúncias* (`hidden` oculta alvo `store`, `plaza_request`, `plaza_reply` ou `question` / `dismissed`), *Contas* (`active`/`suspended` revogando sessões, ajuste de `maxStoresLimit`) e *Eventos* (criar/excluir). |
| **Upload seguro (Regra 6)** | Magic bytes PNG/WEBP antes do `sharp`, limite `512 KB`, SVG recusado (`400`), reprocessado sem metadados em WebP `256×256`, path-traversal bloqueado por regex UUID, `nosniff` + CSP `default-src 'none'`. |
| **Prevenção XSS** | `escapeHtml` em `openGraph.ts`, `escapeXml` em `badge.ts`, escape completo (`&`, `<`, `>`, `"`) em `buildLiveBadgeSnippet`, validação `isSafeHttpUrl` (`http:`/`https:`) em links externos e path-traversal guard no serving estático SPA em produção. |
| **Rate limiting** | Chat: `1/s`. Auth (`register`/`login`/`reset`): `20/min` por IP. `forgot-password`: `10/min`. Denúncias: `5/min`. Perguntas/leads/cupons: `20/min`. Mural (`requests`/`replies`): `15/min`. |
| **LGPD** | Páginas `/privacidade` e `/termos` com versão `v1.0-2026-12` e retenção documentada (`12 meses` analytics, `6 meses` denúncias, uso de `guestId`). Tabela `consents` grava `terms`, `privacy` e `lead_email_share`. **Exportação JSON** (`GET /api/auth/me/export`) e **Exclusão de conta** (`DELETE /api/auth/me` exigindo `{ confirm: true }`, revogando sessões, apagando dados pessoais, desativando lojas e liberando lotes). |

---

## 4. Arquitetura Técnica e Referência Completa

### 4.1 Monorepo e Stack (Versões Reais)

Workspace npm TypeScript (`strict: true`, `noUncheckedIndexedAccess: true`), **Node.js `>= 22.11.0`**:

| Pacote | Função | Principais dependências (`package.json`) |
|---|---|---|
| `@saas-town/shared` | Fonte única de verdade (constantes, layouts, colisões, `SpatialGrid`, contratos REST/Socket/voz/auth/founder) | `typescript ^5.7.0`, `vitest ^3.0.0` |
| `@saas-town/server` | API Fastify, Socket.IO autoritativo, SQLite/Drizzle, auth, e-mail, `sharp`, outdoors, voz e selo SVG | `fastify ^5.2.0`, `socket.io ^4.8.1` (`4.8.4`), `drizzle-orm ^0.45.0`, `better-sqlite3 ^11.8.1` (`11.10.0`), `zod ^3.24.0`, `@fastify/cookie ^11.0.2`, `@fastify/cors ^11.0.0`, `@fastify/multipart ^9.0.3`, `nodemailer ^6.10.0`, `sharp ^0.33.5` |
| `@saas-town/web` | SPA React, motor Phaser 4, estado Zustand, cliente Socket.IO/WebRTC e páginas públicas | `react ^19.0.0`, `phaser ^4.3.0`, `zustand ^5.0.0`, `socket.io-client ^4.8.1` (`4.8.4`), `tailwindcss ^4.0.0`, `vite ^6.0.0`, `@testing-library/react ^16.2.0`, `jsdom ^26.0.0` |
| Raiz | Orquestração, lint/formatação e carga | `@biomejs/biome ^2.0.0`, `concurrently ^9.1.2` |

> **Notas técnicas de ambiente (`Node 22.11.0`):** `better-sqlite3` está fixado em `^11.8.1` para evitar crash da série `13.x` em `Node <= 22.12`. Em `apps/server/vitest.config.ts`, a flag `--experimental-require-module` é aplicada condicionalmente apenas em `Node 22.0–22.11` para compatibilidade entre `light-my-request` e `cookie@2.0.2` nos testes `app.inject()`.

### 4.2 Páginas da Aplicação Web (SPA)

Roteador leve via History API (`apps/web/src/router.ts`, sem dependência externa pesada):

| Rota | Componente / Comportamento |
|---|---|
| `/` (e `/?loja=<slug>`) | Cidade 2D Phaser 4 + HUD + minimapa + modais (suporta deep-link direto na porta da loja) |
| `/lojas` | `StoresListPage` — diretório acessível com busca e filtro por rua |
| `/loja/:slug` | `StorePublicPage` — vitrine pública (com meta tags Open Graph injetadas pelo Fastify) |
| `/privacidade` | `PrivacyPage` — Política de Privacidade LGPD (`v1.0-2026-12`) |
| `/termos` | `TermsPage` — Termos de Uso (`v1.0-2026-12`) |
| `/verificar-email?token=...` | Abre `AuthModal` em modo `verify_email` e verifica o token automaticamente |
| `/redefinir-senha?token=...` | Abre `AuthModal` em modo `reset_password` com o token pré-preenchido |

### 4.3 Referência Completa de Rotas HTTP / REST

Total de **47 rotas** registradas em `apps/server/src/`:

| Grupo | Método & Rota | Acesso | Função |
|---|---|---|---|
| **Sistema** | `GET /api/health` | Público | Status do servidor, rua e contagem de lojas demo |
| **Auth & LGPD** | `POST /api/auth/register` | Público (rate-limit) | Cria conta, grava consentimentos `terms`/`privacy`, envia token por e-mail e abre sessão `HttpOnly` |
| | `POST /api/auth/login` | Público (rate-limit) | Autentica (`scrypt` + `timingSafeEqual`) e cria sessão `HttpOnly` |
| | `POST /api/auth/logout` | Público/Auth | Revoga sessão e limpa cookie |
| | `POST /api/auth/verify-email` | Público | Confirma e-mail com token SHA-256 |
| | `POST /api/auth/forgot-password` | Público (rate-limit) | Sempre `200` (anti-enumeração); envia link de reset se conta existir |
| | `POST /api/auth/reset-password` | Público (rate-limit) | Atualiza senha, invalida token e revoga todas as sessões antigas |
| | `GET /api/auth/me` | Público/Auth | Retorna `{ user }` autenticado ou `{ user: null }` |
| | `GET /api/auth/me/export` | Auth | Exportação LGPD completa em JSON (`attachment`) |
| | `DELETE /api/auth/me` | Auth + `{ confirm: true }` | Exclui dados pessoais, revoga sessões, desativa lojas (`store:removed`) e libera lotes |
| **Cidade & Lojas** | `GET /api/town/state` | Público | 4 ruas, 40 lotes (`demo`/`approved`/`pending`/`free`/`locked`), `unlockedBlocks`, `billboards` e `districtOnlineCounts` |
| | `GET /api/stores` (`?q=&streetId=`) | Público | Lista lojas aprovadas sem campos privados |
| | `GET /api/stores/:slug` | Público | Detalhe público da loja aprovada (`404` se inexistente) |
| | `GET /loja/:slug` | Público | HTML com tags Open Graph escapadas contra XSS (ou injeta no SPA em produção) |
| | `GET /embed/badge/:slug` | Público | Selo SVG ao vivo (`max-age=15`, `nosniff`, escape XML) |
| **Founder & Upload** | `GET /api/founder/stores` | Auth | Lista lojas do usuário autenticado (DTO privado `FounderStoreRecord`) |
| | `POST /api/stores` | Auth + e-mail verificado | Cria loja `pending` em qualquer rua liberada (limite `2`), dispara `block:unlocked` se `<= 1` lote livre |
| | `PATCH /api/stores/:id` | Dono | Edita loja; `name`/`websiteUrl`/`demoUrl` de loja aprovada vão para `pending_changes` |
| | `DELETE /api/stores/:id` | Dono | Desativa loja (`inactive`), libera lote e emite `store:removed` |
| | `POST /api/stores/:id/logo` | Dono (multipart `file`) | Valida PNG/WEBP `<= 512 KB` via magic bytes + `sharp` (`256×256` WebP sem EXIF) |
| | `GET /uploads/logos/:filename` | Público | Serve WebP (UUID validado) com `nosniff` + CSP `default-src 'none'` |
| **Interações & Métricas** | `GET /api/stores/:id/questions` | Público | Apenas perguntas respondidas e não ocultas (zero leads/e-mails) |
| | `POST /api/stores/:id/questions` | Auth (rate-limit) | Cria pergunta pública ou lead privado (bloqueia lead em demo; exige `shareEmail: true`) |
| | `PATCH /api/questions/:id/answer` | Dono | Responde, marca `handled` ou oculta item |
| | `POST /api/stores/:id/coupon/claim` | Auth (rate-limit) | Bloqueia demo; única rota não-dono que revela `couponCode` |
| | `POST /api/stores/:id/recommend` | Auth | Alterna recomendação e retorna contagem |
| | `POST /api/stores/:id/favorite` | Auth | Alterna favorito |
| | `GET /api/stores/:id/interaction-state` | Público/Auth | Estado de recomendação, favorito e resgate de cupom |
| | `POST /api/stores/:id/analytics` | Público/Auth | Registra `visit`, `outdoor_click`, `demo_click`, `website_click`, `coupon_claim` (dedup `10 min`) |
| | `GET /api/stores/:id/dashboard` | Dono | Métricas `7d`/`30d`/`total` + `visitToLeadRate` + caixa de entrada |
| **Segurança** | `GET /api/blocks?actorKey=...` | Público/Auth | Lista bloqueios criados por `actorKey` (outgoing) |
| | `POST /api/blocks` | Público/Auth | Bloqueio bidirecional (proíbe auto-bloqueio), emite `safety:block_updated` e derruba voz compartilhada |
| | `DELETE /api/blocks` | Público/Auth | Remove bloqueio e notifica ambos os lados |
| | `POST /api/reports` | Público/Auth (rate-limit) | Registra denúncia (anônimos permitidos) |
| **Voz** | `GET /api/voice/config` | Público | `iceServers` (STUN/TURN), `forceRelay`, `turnConfigured` e `privacyNotice` |
| **Praça** | `GET /api/plaza/requests` (`?category=`) | Público | Lista pedidos não ocultos e suas respostas com loja vinculada aprovada |
| | `POST /api/plaza/requests` | Auth (rate-limit) | Publica pedido *"Estou procurando..."* |
| | `POST /api/plaza/requests/:id/replies` | Auth (rate-limit) | Responde pedido (valida `storeId` próprio e aprovado) |
| | `GET /api/plaza/events` | Público | Lista eventos da Praça Central |
| | `POST /api/plaza/events` | Admin | Cria evento oficial |
| | `DELETE /api/plaza/events/:id` | Admin | Exclui evento |
| **Admin** | `GET /api/admin/stores` | Admin | Lista todas as lojas com dono e `pendingChanges` |
| | `PATCH /api/admin/stores/:id` | Admin | `approve`, `reject_pending_changes`, `hide`, `deactivate` (+ eventos Socket.IO e outdoors) |
| | `GET /api/admin/reports` | Admin | Lista denúncias |
| | `PATCH /api/admin/reports/:id` | Admin | Marca `hidden` (ocultando alvo `store`/`plaza_request`/`plaza_reply`/`question`) ou `dismissed` |
| | `GET /api/admin/users` | Admin | Lista contas com contagem de lojas |
| | `PATCH /api/admin/users/:id` | Admin | Altera `status` (`suspended` revoga sessões) ou `maxStoresLimit` |

### 4.4 Referência de Eventos Socket.IO

| Direção | Evento | Finalidade |
|---|---|---|
| Cliente → Servidor | `player:join` | Entra em `street:main` ou `store:<slug>` (recebe snapshot, bloqueios e presenças) |
| | `player:move` | Movimento validado autoritativamente (velocidade, bounds, colisão *sub-step* `4 px`) |
| | `player:update_profile` | Atualiza `displayName`, `skin` e `intentTag` |
| | `player:enter_store` / `player:exit_store` | Transita entre `street:main` e `store:<slug>` |
| | `player:teleport_lot` | Teleporta para porta de loja (`{ storeSlug }` ou `{ streetId?, lotIndex }`) |
| | `player:teleport_district` | Teleporta para `fastTravelPoint` de um dos 4 distritos ou Praça Central |
| | `chat:send` | Envia mensagem (rate-limit `1/s`, máx. `200` chars, raio `320 px` na rua) |
| | `voice:invite`, `voice:accept`, `voice:decline`, `voice:leave`, `voice:mute_state` | Ciclo completo de voz consentida (praça, escritório ou rua ad-hoc) |
| | `voice:offer`, `voice:answer`, `voice:ice` | Sinalização WebRTC restrita à mesma sala e sem bloqueio |
| Servidor → Cliente | `player:snapshot`, `player:joined`, `player:moved`, `player:left`, `player:profile_updated` | Sincronização de presença e movimento (via `SpatialGrid` na rua) |
| | `player:position_corrected` | Corrige posição em colisão, velocidade, limites ou teleporte |
| | `room:online_count` | Contagem online da sala e total |
| | `chat:message`, `chat:error` | Mensagem filtrada por raio e bloqueio bidirecional / erros (`rate_limited` etc.) |
| | `safety:block_updated` | Lista bidirecional de `blockedActorKeys` |
| | `store:created`, `store:updated`, `store:removed` | Atualização de fachadas e lotes ao vivo |
| | `block:unlocked` | Desbloqueio automático de quarteirão de expansão (`lotes 6..9`) |
| | `billboards:rotated` | Atualização periódica (`30 s`) dos outdoors dinâmicos |
| | `office:presence_changed`, `office:presence_snapshot` | Presença *"● De plantão"* do dono na própria loja/escritório |
| | `voice:invite`, `voice:declined`, `voice:room_state`, `voice:participant_joined`, `voice:participant_left`, `voice:mute_state`, `voice:offer`, `voice:answer`, `voice:ice`, `voice:error` | Estado, eventos e erros (`AUTH_REQUIRED`, `ROOM_FULL`, `BLOCKED`, `INVALID_ZONE`, `NOT_IN_ZONE`, `TARGET_UNAVAILABLE`) |

### 4.5 Banco de Dados SQLite (16 Tabelas, Pronto para PostgreSQL)

Definidas em `apps/server/src/db/schema.ts` com Drizzle ORM, camada de repositórios assíncronos e migrações aditivas seguras via `PRAGMA table_info(saas_stores)`:

1. `saas_stores` — lojas (demo e reais), fachada, `pending_changes_json`, `coupon_code` (privado) e índice único parcial `idx_saas_stores_active_lot` em `(street_id, lot_index) WHERE status != 'inactive' AND lot_index IS NOT NULL`.
2. `users` — contas (`email` `UNIQUE COLLATE NOCASE`, `password_hash`, `role`, `status`, `max_stores_limit`).
3. `sessions` — sessões ativas (apenas SHA-256 do token).
4. `email_tokens` — tokens de verificação e recuperação de senha (apenas SHA-256).
5. `consents` — histórico versionado de consentimentos LGPD (`terms`, `privacy`, `lead_email_share`).
6. `store_questions_leads` — perguntas públicas e leads privados com flag `share_email` e `is_hidden`.
7. `store_recommendations` — recomendações únicas por `(store_id, user_id)`.
8. `store_favorites` — favoritos únicos por `(store_id, user_id)`.
9. `coupon_claims` — resgates únicos de cupom por `(store_id, user_id)`.
10. `store_analytics_events` — eventos de visita e cliques (dedup `10 min`).
11. `user_blocks` — bloqueios bidirecionais `(blocker_key, blocked_key)`.
12. `reports` — denúncias anônimas ou autenticadas.
13. `plaza_requests` — pedidos do mural *"Estou procurando..."*.
14. `plaza_request_replies` — respostas com vínculo opcional a loja aprovada.
15. `plaza_events` — eventos oficiais e recorrentes da Praça Central.
16. `town_blocks` — quarteirões de expansão desbloqueados por rua (`UNIQUE(street_id, block_index)`).

### 4.6 Pipeline de Arte Modular (Regra 8)

- Gerador autoral em Node ESM puro (`apps/web/scripts/generate-assets.mjs`, zero dependências externas), produzindo **36 PNGs** em `apps/web/public/assets/`:
  - `tileset-urban-16.png` (`4×5`, `72×90`, extrusão `1 px`, `margin: 1, spacing: 2`, índices `0..19`).
  - `tileset-interior-16.png` (`4×2`, `72×36`, extrusão `1 px`, `margin: 1, spacing: 2`, índices `0..7`).
  - Props exteriores, interiores, praça e metrópole corporativa em `props/` (todos múltiplos exatos de `16`).
  - `avatar_base.png` + **6 skins chibi** (`avatar_indigo`, `avatar_emerald`, `avatar_coral`, `avatar_amber`, `avatar_sky`, `avatar_plum`) em `sprites/` (`64×128`, 4×4 frames `16×32`).
- Todos os **35 IDs lógicos (`AssetLogicalId`) + 6 skins** estão registrados como `provisório` na tabela de pendências em [`docs/decisoes.md`](./decisoes.md), permitindo substituição futura por arte manual em Aseprite ou pack comercial licenciado sem alterar a lógica do jogo.

---

## 5. Qualidade, Benchmark de Carga e Operação

### 5.1 Suíte de Testes e Lint

Todos os checks automatizados passam com **exit 0**:

- **`npm run typecheck`:** TypeScript `strict: true` + `noUncheckedIndexedAccess: true` verde nos 3 workspaces.
- **`npm run lint` (`biome check .`):** **`112` arquivos verificados, `0` erros**.
- **`npm run build`:** compilação completa (`shared` → `server` → `web`).
- **`npm test`:** **`89/89` testes passando**:
  - `@saas-town/shared` (**46/46**): `mapLayout` (8), `interiorLayout` (7), `spatialGrid` (7), `founderHelpers` (10), `plazaAndVoice` (6), `metropolis` (8).
  - `@saas-town/server` (**20/20**): `health` (2), `safety-and-realtime` (4), `stores-and-og` (4), `auth-and-lgpd` (1), `founder-and-upload` (1), `interactions-and-metrics` (1), `plaza-and-events` (1), `voice-and-presence` (2), `expansion-and-billboards` (2), `badge-and-street-voice` (2).
  - `@saas-town/web` (**23/23**): `renderMath` (6), `assetManifest` (5), `pages` (2), `phase2` (4), `phase3` (3), `phase4` (3 — incluindo teste crítico da Regra 1 comprovando `0` chamadas a `getUserMedia` no convite/recusa).

### 5.2 Benchmark Real de Carga (100 Usuários Simultâneos)

Executado via `npm run test:load` (`apps/server/scripts/load-test.ts`, conectando 100 clientes `socket.io-client` simultâneos distribuídos nos 4 distritos, 10 ticks de movimento + 1 rodada de chat por cliente):

| Métrica | Resultado |
|---|---|
| Clientes simultâneos (`clients`) | **`100`** |
| Pacotes de movimento (`totalMovePackets`) | **`1000`** em **`221.8 ms`** |
| Latência de entrada (`joinLatency`) | **`p50: 125.8 ms` / `p95: 241.4 ms`** |
| Latência de chat (`chatLatency`) | **`p50: 151.3 ms` / `p95: 155.1 ms`** |
| Memória (`heapUsed` / `rss`) | **`41.2 MB` / `224.3 MB`** |
| Erros / quedas (`errors`) | **`0`** |

### 5.3 Execução Local, Docker e TURN Opcional

- **Desenvolvimento local:**
  ```bash
  cp .env.example .env
  npm install
  npm run dev
  ```
  Sobe servidor em `http://127.0.0.1:3001` (seed automático) e web em `http://localhost:5173` (proxy para `/api`, `/socket.io`, `/uploads` e `/embed`).
- **Docker em produção (`Dockerfile` multi-stage Node 22):**
  Compila `shared`, `server` e `web` e serve API + Socket.IO + assets SPA de `apps/web/dist` na porta `3001` (persistindo `/data/saas-town.sqlite` e `/data/uploads`).
  ```bash
  docker build -t saas-town .
  docker run -d --name saas-town -p 3001:3001 \
    -v saas_town_data:/data \
    -e COOKIE_SECRET="troque-por-um-segredo-forte" \
    -e WEB_URL="https://seu-dominio.com" \
    -e ADMIN_EMAIL="admin@seu-dominio.com" \
    -e ADMIN_PASSWORD="troque-por-uma-senha-forte" \
    saas-town
  ```
- **TURN opcional (`docker-compose.coturn.yml`):**
  Usa `coturn/coturn:4.6` (portas `3478/udp`, `3478/tcp`, relay `49152-49200/udp`):
  ```bash
  docker compose -f docker-compose.coturn.yml --env-file .env up -d
  ```

### 5.4 Variáveis de Ambiente (`.env.example`)

| Variável | Padrão / Exemplo | Uso |
|---|---|---|
| `PORT` / `HOST` | `3001` / `127.0.0.1` | Porta e host do Fastify |
| `WEB_URL` | `http://localhost:5173` | CORS, links de e-mail e URLs Open Graph |
| `DATABASE_PATH` | `./data/saas-town.sqlite` | Caminho do SQLite (`/data/saas-town.sqlite` no Docker) |
| `UPLOADS_DIR` | `./data/uploads` | Diretório das logos reprocessadas em WebP |
| `COOKIE_SECRET` | *(vazio em dev)* | Segredo de assinatura de cookies `HttpOnly` |
| `ADMIN_EMAIL` / `ADMIN_PASSWORD` | *(vazio no repo)* | Bootstrap opcional da conta admin no boot |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` | *(vazio = console em dev)* | Envio real de e-mails transacionais via `nodemailer` |
| `STUN_URLS` | `stun:stun.l.google.com:19302` | Servidores STUN WebRTC |
| `TURN_URLS`, `TURN_USERNAME`, `TURN_CREDENTIAL` | *(opcional)* | Relay TURN (`coturn`) |
| `VOICE_FORCE_TURN` | `false` | Força relay TURN (só ativa se `TURN_URLS` estiver preenchido) |

---

## 6. Evoluções Futuras (Roadmap Pós-v2)

1. **Deploy em produção:** subir o container Docker atrás de proxy TLS/HTTPS (WSS + cookies `Secure`), migrar SQLite para **PostgreSQL** reaproveitando a camada de repositórios assíncronos e configurar SMTP real + `coturn` em produção com `TURN_EXTERNAL_IP`.
2. **Upgrade final da arte (Regra 8):** substituir gradualmente os 35 IDs provisórios e 6 skins por sprites/tiles refinados em Aseprite/LibreSprite ou pack comercial licenciado, mantendo `assetManifest.ts` e toda a lógica do jogo intactas.
3. **Voz escalável com SFU (`LiveKitVoiceTransport`):** plugar um adaptador LiveKit atrás da interface `VoiceTransport` para salas maiores, voz por rua e qualidade superior em redes restritivas sem expor IP entre participantes.
4. **Equipes por loja:** múltiplos membros (vendas, suporte, produto) compartilhando a caixa de entrada, presença *"De plantão"* e atendimento dentro do escritório.
5. **Engajamento e comunidade:** notificações de respostas no Mural *"Estou procurando..."*, calendário sincronizado de *Demo Days* e *Happy Hours*, e novas missões/conquistas de exploração entre distritos.
6. **Monetização sustentável:** planos opcionais de destaque transparente em outdoors corporativos, personalização avançada de fachadas/interiores e salas de evento patrocinadas.
