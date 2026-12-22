# SaaS Town — Documento de Design (v1)

**Data:** 2026-12-22
**Status:** Rascunho para revisão técnica (Builder Check) e aprovação do usuário

---

## 1. Visão Geral e Propósito (Intent & Why)

**SaaS Town** é uma comunidade viva e vitrine interativa de produtos SaaS em forma de cidadezinha 2D **pixel art urbano 3/4** (no estilo RPG moderno / *Modern Exteriors & Modern Interiors*).

Em vez de um diretório estático de links ou uma lista fria de produtos, visitantes, compradores e founders caminham em tempo real por ruas comerciais arborizadas, leem outdoors na calçada e nos telhados, conversam naturalmente por balões de fala na rua, entram nas lojas para entender o que cada SaaS agrega na prática (demos, diferenciais, cupons exclusivos e perguntas 24/7) e acessam o escritório nos fundos para conversas mais próximas — sempre com permissão explícita antes de abrir áudio.

**O problema que resolve:**
- Para **clientes e visitantes**: descobrir ferramentas úteis sem precisar preencher formulários frios ou agendar várias reuniões só para entender o que um produto faz — ainda com acesso a condições exclusivas ("Perks da Cidade").
- Para **criadores/founders de SaaS**: gerar aquisição de clientes, leads 24/7, feedback real, parcerias com ferramentas complementares e visibilidade orgânica mesmo para produtos pequenos e recém-lançados.

**Direção visual aprovada:**
- Referência de estilo enviada pelo usuário: `media_1797951566384_ada12976.jpg` (pixel art urbano 3/4 com prédios de tijolos, fachadas completas, toldos, letreiros, outdoors na calçada e telhados, asfalto com faixas de pedestre, carros estacionados, ponto de ônibus, postes e personagens chibi).
- Conceitos aprovados da cidade:
  - Rua principal exterior: `/Users/joaopedrosoares/.gemini/antigravity/brain/a5456645-089c-404d-ac8c-9f7ec3bf8164/saas_town_exterior_street_1797951832123.jpg`
  - Interior de loja + escritório (`FlowCRM`): `/Users/joaopedrosoares/.gemini/antigravity/brain/a5456645-089c-404d-ac8c-9f7ec3bf8164/flowcrm_saas_store_interior_1797951848255.jpg`

---

## 2. Público-Alvo e Jornadas Principais

### 2.1 Visitante / Cliente
1. Chega pela página inicial ou por um link direto `/loja/:slug`.
2. **Entra na cidade sem cadastro obrigatório:** escolhe nome, aparência do avatar chibi e uma tag opcional de intenção (ex: *"Procurando CRM"*, *"Visitante"*, *"Agência"*, *"Dev/Parceiro"*) em poucos segundos.
3. Anda pelas ruas e pela Praça Central, lê balões de conversa, usa filtros/rotas por perfil no minimapa ou clica em um outdoor para ir direto até a porta de um SaaS.
4. Entra na loja para explorar totens de demo (`E · Ver Demo`), mural *"O que agrega"*, recomendações e cupom exclusivo.
5. **Login sob demanda:** só precisa criar conta/entrar quando quiser resgatar cupom exclusivo, salvar favoritos, postar pergunta/lead/demanda nos murais, recomendar uma loja ou iniciar/aceitar conversa por voz.
6. Se quiser falar por voz com alguém (no escritório, na praça ou na rua), envia ou recebe um **convite explícito** com botões *Aceitar* e *Recusar* — o microfone nunca abre sozinho.

### 2.2 Criador / Founder de SaaS
1. Cria conta ou entra e clica em **`+ Cadastrar SaaS`**.
2. Preenche um fluxo rápido de onboarding (nome, logo/ícone, cor da marca, categoria/rua, frase de valor, diferenciais, links/demo, cupom opcional e texto de outdoor) e escolhe um **lote livre** no mapa.
3. A fachada, os outdoors em rodízio e o interior completo (**Loja + Escritório**) passam a existir imediatamente na cidade, já com selo **"Recém-inaugurado"** pelos primeiros 7 dias *(decisão proposta)*.
4. Acompanha visitas, cliques em outdoors/demos, resgates de cupom, recomendações e leads/perguntas no **Painel do Founder**.
5. Compartilha o link direto `/loja/:slug` nas redes e incorpora o **selo/badge ao vivo** (`/embed/badge/:slug`) no próprio site para trazer visitantes para a loja e exibir se o escritório está online.

---

## 3. Objetivos, Não-Objetivos e Anti-Objetivos

### Objetivos (Escopo da v1)
- Cidade **multi-ruas** em pixel art urbano 3/4 com Avenida Principal, Praça Central e alas/ruas temáticas, com expansão orgânica automática de lotes conforme os quarteirões enchem.
- **Multiplayer em tempo real** com movimentação suave em 4 direções, avatares chibi com nome + tag de intenção, **balões de fala na cabeça** e **chat de proximidade** na rua e dentro das lojas.
- **Voz sempre consentida ("perguntado antes"):** convite explícito (*Aceitar* / *Recusar*) antes de abrir áudio, funcionando nos escritórios dos SaaS, nas mesas de voz da Praça Central e entre pessoas na rua.
- **Entrada completa dentro de cada loja de SaaS:** transição suave Rua ↔ Interior contendo **Loja/Showroom** na frente (totens `E · Ver Demo`, mural *"O que agrega"*, cupom exclusivo, botão Recomendar, mural de perguntas/leads 24/7) e **Escritório** nos fundos separado por divisória de vidro com status de presença do founder ("De plantão").
- **Outdoors clicáveis** espalhados pelas calçadas, esquinas e telhados com rodízio automático (peso maior para recém-inaugurados e lojas bem recomendadas), card resumo e botão **"Ir até a loja"**.
- **Cadastro self-service de SaaS** com escolha de lote livre + **Painel do Founder** com métricas (visitas na loja, cliques em outdoors, cliques em demo/CTA, resgates de cupom, recomendações) e caixa de leads/perguntas.
- **Mecânicas de aquisição e retenção da v1:**
  - Modo visitante sem cadastro na entrada.
  - Cupom/benefício exclusivo por loja ("Perks da Cidade").
  - **Mural "Estou procurando..."** na Praça Central (visitantes publicam necessidades reais; founders respondem e convidam para a loja).
  - **Quadro de Eventos** na Praça Central (divulgação de *Demo Days* e *Happy Hours* para concentrar movimento).
  - **Minimapa com densidade online** + **rotas/filtros por perfil** (*Para Agências*, *E-commerce*, *Solo Founders*, *Vendas*, *IA* — *(decisão proposta)*).
  - **Página pública `/loja/:slug`** (acessível fora do canvas para compartilhamento rápido) e **selo embeddable `/embed/badge/:slug`** mostrando status online do escritório.

### Não-Objetivos (Fase 2 / Fora da v1)
- Pagamentos, checkout ou compra de outdoors fixos patrocinados e lotes nobres.
- Editor livre de decoração/móveis dentro das lojas e escritórios pelo founder.
- Auditórios/palcos de voz para dezenas ou centenas de pessoas simultâneas.
- Aplicativo mobile nativo (iOS/Android) — a v1 é web responsiva com foco principal em desktop e navegação básica em telas menores *(decisão proposta)*.
- Gamificação avançada por pontos/rankings entre founders e SEO SSR complexo (SSG/Next.js).

### Anti-Objetivos (O que tornaria o projeto um fracasso mesmo funcionando tecnicamente)
- **Sensação de "cidade fantasma":** evitar espalhar poucas lojas em um mapa vazio demais. Mitigar concentrando os primeiros SaaS perto da Avenida Principal/Praça, mantendo lojas úteis 24/7 mesmo sem founder online e destacando onde há gente no minimapa.
- **Barreira de login antes de explorar:** obrigar cadastro antes de andar na rua derruba drasticamente a conversão de visitantes.
- **Áudio surpresa:** jamais abrir microfone ou reproduzir voz de outro usuário sem ação explícita de aceitação/opt-in.
- **Visual simplista/diagramático:** não substituir a estética pixel art urbana 3/4 aprovada por formas geométricas planas ou protótipos cinzas.

---

## 4. Restrições

- **Web leve e instantânea:** deve rodar direto no navegador sem instalação nem downloads pesados.
- **Stack autocontida na v1:** deve rodar localmente e em produção inicial sem exigir contas/chaves pagas ou serviços externos obrigatórios (banco SQLite local, servidor Node.js + Socket.IO, WebRTC P2P com servidores STUN públicos).
- **Tilesets modulares pixel art:** o motor 2D deve operar com `pixelArt: true`, escala/zoom inteiro e mapas baseados em camadas/tilesets modulares 16×16 ou 32×32, nascendo já com arte urbana pixel art própria detalhada no estilo da referência e permitindo plugar packs comerciais (como *Modern Exteriors* / *Modern Interiors*) futuramente sem reescrever o código de gameplay.
- **Voz desacoplada:** toda a lógica de áudio deve ficar atrás de uma interface/abstração (`VoiceTransport`) para permitir substituir WebRTC P2P por LiveKit no futuro (ex: grupos grandes ou redes corporativas restritas) sem reescrever UI, salas ou fluxo de convite.
- **Idioma padrão:** interface, labels, tooltips e textos seed em **Português do Brasil (pt-BR)**.

---

## 5. Abordagens Consideradas (Approaches)

> *Descartado previamente:* engines 3D ou compiladas pesadas (Unity WebGL / Godot 3D / Three.js realista), pois demoram para carregar no navegador, afastam visitantes casuais vindos de links e encarecem a criação de novas lojas e fachadas.

| Abordagem | Como funciona | Prós | Contras | Decisão |
|---|---|---|---|---|
| **Opção 1 — React + Phaser 3 + Node.js/Socket.IO + SQLite + WebRTC** | Frontend React (HUD, modais, cadastro, painel, páginas `/loja/:slug`) + **Phaser 3** (pixel art 3/4 nítida, tilemaps em camadas, Y-sorting, cenas Rua ↔ Interior) + backend Node.js com Socket.IO, SQLite e sinalização WebRTC P2P para voz sob convite. | 100% autocontida (zero contas externas na v1); motor ideal para pixel art urbana e transições de mapa; baixa latência; fácil de evoluir (`VoiceTransport` pronto para LiveKit e schema pronto para Postgres). | WebRTC P2P funciona bem para 1:1 e rodinhas de até ~5 pessoas; redes corporativas muito fechadas podem exigir TURN/LiveKit no futuro; requer servidor Node persistente (Railway/Render/Fly.io). | **ESCOLHIDA** |
| **Opção 2 — Base própria + LiveKit na voz desde o dia 1** | Mesma arquitetura da Opção 1, mas com LiveKit cuidando da mídia de áudio desde o início. | Áudio mais resiliente em firewalls corporativos e grupos maiores desde o lançamento. | Adiciona conta externa, chaves de API e configuração extra antes mesmo da v1 rodar. | Descartada p/ v1 (mantida como upgrade natural via `VoiceTransport`) |
| **Opção 3 — Phaser 3 + Supabase + LiveKit** | Engine Phaser 3 + Supabase (Auth, Postgres, Realtime) + LiveKit. | Auth e banco gerenciados prontos; escala fácil para recursos complexos. | Mais serviços externos para configurar desde o início e limites do Realtime gratuito para grande movimentação contínua de avatares. | Descartada p/ v1 |

---

## 6. Especificação Funcional Detalhada

### 6.1 Mapa Multi-Ruas e Expansão Orgânica
- **Centro da cidade:**
  - **Avenida Principal** horizontal conectando as entradas das alas, com calçadas largas, faixas de pedestre, postes, carros estacionados, ponto de ônibus, mesinhas na calçada e **outdoors** em ilhas da calçada e nos telhados dos prédios.
  - **Praça Central** logo ao sul/centro da Avenida Principal: fonte central, bancos, **2 mesas de voz** com demarcação visual suave, **Quadro de Eventos** clicável e **Mural "Estou procurando..."** clicável.
- **Ruas / alas temáticas iniciais *(decisão proposta)*:** 4 eixos conectados à Avenida Principal:
  1. *Rua Vendas & CRM*
  2. *Rua IA & Automação*
  3. *Rua Dev & Produto*
  4. *Rua Finanças & Ops*
- **Lotes iniciais e seed *(decisão proposta)*:**
  - Grade inicial com **16 lotes** (4 por rua temática), sendo **4 lojas seed pré-populadas** (ex: `FlowCRM`, `MetricPulse`, `MailSpark` e `SyncAI` — alinhadas às imagens de conceito) e **12 lotes livres** com placa *"Lote Livre +"* prontos para novos SaaS.
  - Os lotes livres mais próximos da Avenida Principal/Praça ficam em destaque na escolha de lote para manter o movimento concentrado no início.
- **Expansão automática *(decisão proposta)*:** os mapas das ruas temáticas já nascem com quarteirões de expansão pré-alocados e fechados por barreiras visuais (*"Área de expansão"*). Quando uma rua atinge **80% de ocupação**, o servidor libera automaticamente o próximo quarteirão (+4 lotes livres), envia o evento `block:unlocked` em tempo real e transforma as barreiras em lotes disponíveis — sem redimensionar o mapa ou quebrar a câmera dos jogadores já conectados.
- **Minimapa e Rotas por Perfil:**
  - Minimapa compacto no canto da tela mostrando ruas, lojas ocupadas, pontos de calor/contagem de usuários online por rua e posição atual do avatar.
  - Botões de filtro/rota por perfil *(decisão proposta)*: *Para Agências*, *E-commerce*, *Solo Founders*, *Vendas* e *IA*. Ao selecionar um perfil, o minimapa destaca as lojas correspondentes (definidas por tags/categorias do SaaS) e oferece atalho **"Ir até a loja"** (teleporte para a porta da loja).
  - Barra de busca rápida de SaaS por nome ou categoria.

### 6.2 Fachadas e Interiores (Loja + Escritório)
- **Na rua (fachada):**
  - Cada loja renderiza prédio em pixel art 3/4 com cor da marca, toldo, letreiro com nome/logo e vitrine.
  - Lojas cadastradas nos últimos 7 dias exibem badge visual **"Recém-inaugurado"** na fachada *(decisão proposta)*.
  - Aproximar-se da vitrine/porta exibe um prompt discreto (`E · Entrar na loja` / ícone clicável) e um mini-card com frase de valor, tags e status do escritório (*Online agora* ou *Offline — deixe recado*).
  - Pressionar `E` ou clicar na porta faz a transição de cena para o **interior daquele SaaS** (com botão **`← Sair para a Rua`** sempre visível no topo esquerdo, devolvendo o avatar para a calçada daquela loja).
- **Interior — Área frontal: Loja / Showroom (~60% do espaço):**
  - **3 totens interativos (`E · Ver Demo`)** *(decisão proposta)*:
    1. *Demo / Produto* — abre vídeo/embed seguro (ou link externo + resumo visual) do SaaS.
    2. *Casos de uso / O que agrega* — apresenta os benefícios e até 3 diferenciais principais.
    3. *Cupom exclusivo ("Perk da Cidade")* — exibe a condição especial e botão *Resgatar cupom* (exige login se visitante anônimo).
  - **Mural "O que agrega"** na parede (clicável para abrir o resumo completo + botão **Recomendar esta loja** + botão **Salvar favorito**).
  - **Recepção / Balcão de Perguntas & Leads 24/7:** mesmo com o founder offline, visitantes logados podem deixar dúvidas públicas (`question`) ou marcar interesse privado (`lead`: *"Quero testar / Falar com o time"*).
    - **Privacidade *(decisão proposta)*:** `question` respondida aparece como Q&A público na loja; `lead` é **estritamente privado** (visível apenas no Painel do Founder daquela loja e nunca retornado na rota pública). No envio de um `lead`, o modal exibe confirmação explícita (*"Compartilhar meu e-mail com o time deste SaaS para retorno"*) para que o founder possa responder com consentimento.
- **Interior — Área dos fundos: Escritório (~40% do espaço, separado por divisória de vidro):**
  - Acessível pela passagem aberta no centro da divisória de vidro (todos os visitantes podem circular ou entrar para ver se o founder está presente).
  - Exibe status **"De plantão"** (ponto verde, refletido também no selo `/embed/badge/:slug`) sempre que o owner do SaaS estiver online dentro do interior da própria loja (`store:<saasId>`), com destaque visual extra quando está posicionado na área do escritório *(decisão proposta)*.
  - Mesa de reunião central com **zona de voz sob convite**: aproximar-se ou clicar em outro participante oferece **"Convidar para voz"** (não abre áudio automaticamente).
  - Se o founder estiver offline, o escritório segue acessível com aviso discreto e atalho para deixar recado/contato no balcão.

### 6.3 Outdoors (Calçadas e Telhados)
- **Posicionamento:** outdoors de destaque nas ilhas da calçada da Avenida Principal, esquinas das ruas temáticas e telhados dos prédios principais.
- **Conteúdo exibido:** nome/logo da marca, cor de destaque e tagline curta (máx. 40 caracteres *(decisão proposta)*).
- **Rodízio automático *(decisão proposta)*:** o servidor sorteia e rotaciona os anúncios periodicamente (ex: a cada 30 segundos) entre os SaaS cadastrados, aplicando peso maior para:
  - SaaS com selo **Recém-inaugurado** (primeiros 7 dias): peso `3×`.
  - Demais SaaS: peso `1× + bônus proporcional às recomendações`.
- **Interação:** clicar em qualquer outdoor registra evento `outdoor_click`, abre um card compacto com resumo do SaaS e o botão **"Ir até a loja"** (que teleporta o avatar para a porta da loja e também registra métrica).

### 6.4 Comunicação: Texto na Rua e Voz Sempre Consentida
- **Chat de texto e balões:**
  - Barra discreta inferior (*"Digite para falar na rua..."* / dentro da loja).
  - Ao enviar mensagem, aparece um **balão branco arredondado** acima da cabeça do avatar (por ~6 segundos *(decisão proposta)*) e a mensagem entra em um histórico lateral recolhível.
  - **Proximidade *(decisão proposta)*:** na rua, apenas avatares dentro de um raio configurável (ex: 320px/20 tiles) recebem as mensagens; dentro de uma loja, todos na mesma sala (`store:<saasId>`) se leem.
- **Voz sempre consentida ("perguntado antes"):**
  - Regra inegociável: **nenhum áudio é iniciado ou capturado sem aceitação explícita.**
  - Gatilhos de convite: clicar em um avatar na rua, em uma mesa de voz da Praça Central ou dentro do Escritório → botão **"Convidar para voz"**.
  - Destinatário recebe toast discreto no canto inferior direito: *"[Nome] ([Local]) convidou para voz"* com botões **Aceitar** (verde) e **Recusar** (neutro).
  - Somente ao clicar em **Aceitar** o navegador solicita permissão do microfone (`getUserMedia`) e estabelece a sessão WebRTC. Controles durante a chamada: *Silenciar/Ativar mic*, *Indicador de quem está falando* e *Sair da voz*.
  - Visitantes anônimos que clicarem em convidar/aceitar voz veem um modal rápido para criar conta/entrar antes de prosseguir *(decisão proposta)*.
  - Limite da malha WebRTC P2P na v1: até **5 participantes simultâneos** por conversa/sala de voz *(decisão proposta)*; ao tentar adicionar um 6º, exibe aviso amigável.
  - **Regras de agrupamento e ciclo de vida da voz *(decisão proposta)*:**
    - *Convites na rua (ad-hoc):* criam uma sala lógica `voice:<callId>` que permanece ativa mesmo se os participantes andarem até decidirem sair/desconectar.
    - *Mesas de voz da Praça e Escritórios:* usam salas ligadas à zona (`voice:plaza:<tableId>` e `voice:office:<storeId>`). Aceitar um convite conecta quem aceitou ao grupo já ativo naquela zona (até 5 pessoas). Sair da loja, se afastar significativamente da mesa ou teleportar desconecta automaticamente do áudio com aviso discreto.
    - *Convite durante outra chamada:* se alguém receber um convite já estando em voz, o toast indica *"Você está em outra chamada"* com opções **Recusar** ou **Trocar para esta chamada**.

### 6.5 Contas, Autenticação e Permissões
- **Visitante anônimo:** sessão gerada no navegador (`guestId`, nome, paleta/skin do avatar chibi e tag opcional de intenção), mantida em `localStorage`. Pode andar, explorar lojas/demos, clicar em outdoors e usar chat de texto na rua/lojas *(decisão proposta)*.
- **Conta cadastrada *(decisão proposta)*:** autenticação própria autocontida com email + senha (hash `scrypt`/`bcrypt` no servidor) + token de sessão em cookie `HttpOnly` (sem depender de OAuth externo na v1). Necessária para:
  - Cadastrar e gerenciar SaaS (papel de owner da loja).
  - Resgatar cupom exclusivo.
  - Recomendar lojas e salvar favoritos.
  - Publicar perguntas/leads nas lojas e pedidos/respostas no Mural *"Estou procurando..."*.
  - Criar/aceitar convites de voz.
  - *(Nota: apenas usuários com flag `isAdmin` podem criar/remover eventos no Quadro de Eventos da Praça Central na v1, evitando spam — decisão proposta.)*

### 6.6 Cadastro de SaaS, Painel do Founder e Distribuição
- **Formulário `+ Cadastrar SaaS`:**
  - Campos obrigatórios: nome do SaaS, slug único (ex: `flowcrm`), rua/categoria temática, cor da marca (seletor hex), frase de valor (máx. 80 caracteres), URL do site e escolha de lote livre no seletor visual de ruas/lotes *(decisão proposta)*.
  - Campos opcionais: upload de logo/ícone pequeno (PNG/SVG/WEBP validado — *(decisão proposta)*), até 3 diferenciais (*"O que agrega"*), URL de vídeo/demo (YouTube/Loom/link direto), texto curto para outdoor (máx. 40 caracteres), código/descrição de **cupom exclusivo** ("Perk da Cidade") e tags de perfil-alvo (*Agências*, *E-commerce*, *Solo Founders*, *Vendas*, *IA*).
  - **Segurança de embeds:** links externos passam por validação `http://`/`https://`; iframes de demo só são embutidos para domínios seguros/permitidos (ex: YouTube/Loom/Vimeo), caso contrário abrem em nova aba como CTA seguro *(decisão proposta)*.
- **Painel do Founder** (acessível no HUD para quem possui loja cadastrada):
  - **Múltiplas lojas *(decisão proposta)*:** um mesmo usuário pode cadastrar e gerenciar mais de um SaaS (`1:N` via `owner_id`), com seletor de loja no topo do painel. Equipes/co-founders (`store_members`) ficam para a fase 2.
  - **Editar loja:** atualizar textos, logo, cor, demo, cupom e outdoor (reflete em tempo real no mapa).
  - **Métricas (filtro 7d / 30d / Total):** visitas na loja, cliques em outdoors, cliques em demo/CTA do site, resgates de cupom e total de recomendações.
  - **Caixa de Perguntas & Leads:** lista de mensagens/interesses recebidos no balcão 24/7, com opção de responder (publicando no Q&A da loja) e marcar como atendido.
  - **Divulgação & Crescimento:**
    - Link direto copiável: `/loja/:slug`.
    - Snippet HTML/SVG copiável do **selo ao vivo** (`/embed/badge/:slug`), que mostra *"Visite nossa loja no SaaS Town"* com indicador verde *"Escritório online"* ou neutro *"Loja aberta 24/7"*.

### 6.7 Praça Central: Mural "Estou procurando..." e Quadro de Eventos
- **Mural "Estou procurando..."** (objeto clicável na praça):
  - Visitantes logados publicam demandas reais (título curto, descrição, categoria/rua opcional).
  - Founders respondem diretamente no tópico (com atalho automático para a própria loja quando possuem SaaS cadastrado).
- **Quadro de Eventos** (objeto clicável na praça):
  - Lista próximos *Demo Days* e *Happy Hours* (título, data/hora, descrição, destaque da categoria), já vindo com 1–2 eventos de exemplo seed.
  - Na v1, criação/edição feita por contas `isAdmin` *(decisão proposta)*.

### 6.8 Moderação Básica, Admin e Limites *(decisão proposta)*
- Rate-limit em mensagens de chat (ex: máx. 1 mensagem a cada 1s) e em criação de perguntas/pedidos/cupons.
- Limite de caracteres no chat (200 chars), balões exibidos truncados em até 80 chars, nomes de avatar até 20 chars.
- Provisionamento inicial de admin via variáveis de ambiente (`ADMIN_EMAIL` / `ADMIN_PASSWORD`) no boot do servidor (além do seed local).
- Botão simples de **"Denunciar"** em mensagens/respostas, gravando em tabela `reports` leve; contas `role: admin` ganham uma aba compacta **Admin** no painel para criar/excluir eventos da Praça Central e ocultar/remover itens denunciados.
- Validação de MIME type e tamanho (máx. 512 KB) no upload de logo de SaaS.

---

## 7. Arquitetura Técnica e Modelo de Dados Conceitual

### 7.1 Estrutura de Projeto *(decisão proposta)*
Monorepo TypeScript com npm workspaces:
- `apps/web` — Vite + React + TypeScript + Tailwind CSS + **Phaser 3** (renderizador pixel art 3/4).
- `apps/server` — Node.js + TypeScript + HTTP API + **Socket.IO** + **SQLite** (local em arquivo, com camada de acesso pronta para migrar para Postgres).
- `packages/shared` — tipos compartilhados, constantes de ruas/categorias, contratos de eventos Socket.IO, schemas de validação e configuração de mapas/lotes.

### 7.2 Camadas do Cliente (`apps/web`)
- **Phaser 3 Scenes:**
  - `BootScene`: carrega tilesets modulares, spritesheets de avatares chibi (4 direções + idle/walk), props urbanos e efeitos de UI no canvas.
  - `StreetScene`: renderiza a cidade multi-ruas com camadas (`ground`, `road/sidewalk`, `props-below`, `entities` com Y-sorting, `buildings/roofs`, `billboards`, `foreground`), movimentação WASD/setas/click-to-walk, câmera suave, proximidade de fachadas/outdoors/praça e balões de fala.
  - `StoreInteriorScene`: renderiza o interior padrão de qualquer SaaS (com tema de cor/logo da marca aplicado dinamicamente), dividido em **Loja** (totens `E · Ver Demo`, mural *"O que agrega"*, balcão de perguntas, sofá/lounge) e **Escritório** (divisória de vidro, mesa de reunião, indicador online do founder).
- **React Overlay HUD & Rotas:**
  - Rotas fora/acima do canvas: `/` (cidade interativa), `/loja/:slug` (página pública compartilhável da loja com resumo, benefícios, cupom, Q&A e botão **"Entrar na loja na cidade"** que abre `/` já teleportado na porta daquela loja).
  - Modais e overlays: entrada rápida de visitante, auth modal, cadastro/edição de SaaS, card de outdoor, modal de demo/cupom/Q&A, Painel do Founder, Mural *"Estou procurando..."*, Quadro de Eventos, minimapa/rotas por perfil e toast de convite de voz.
- **Abstração de Voz (`VoiceTransport`):**
  - Interface limpa (`invite`, `accept`, `decline`, `join`, `leave`, `toggleMute`, `onParticipantSpeaking`, `onStateChange`) implementada na v1 com `WebRTCVoiceTransport` (P2P + sinalização Socket.IO + STUN público) para futura troca plug-and-play por `LiveKitVoiceTransport`.

### 7.3 Protocolo em Tempo Real (Socket.IO)
- **Salas:** `street:main` (cidade exterior) e `store:<saasId>` (interior de cada SaaS).
- **Eventos principais:**
  - Presença e cena: `player:join`, `player:move` (posição, direção, estado de animação — com throttling), `player:leave`, `player:enter_store`, `player:exit_store`, `player:snapshot`.
  - Chat: `chat:send`, `chat:message` (filtrado por raio na rua; broadcast na loja).
  - Atualizações em tempo real da cidade: `store:created`, `store:updated`, `block:unlocked`, `billboards:rotated`, `office:presence_changed` (também atualiza status do selo embeddable).
  - Sinalização de voz (sempre consentida): `voice:invite`, `voice:accept`, `voice:decline`, `voice:offer`, `voice:answer`, `voice:ice`, `voice:leave`, `voice:mute_state`.

### 7.4 Pipeline Modular de Tilesets Pixel Art 3/4
- Todos os sprites e mapas seguem grade modular **16×16 ou 32×32 px** (`pixelArt: true`, `antialias: false`, `roundPixels: true`).
- Um registro declarativo de assets (`assetManifest.ts`) mapeia IDs lógicos (`brick_wall`, `awning`, `glass_door`, `streetlamp`, `billboard_street`, `billboard_roof`, `car_red`, `bus_stop`, `desk_demo`, `office_table`, `avatar_base`) para frames/spritesheets.
- A v1 já entrega **spritesheets pixel art urbanos originais** coesos com a referência aprovada; no futuro, basta substituir/adicionar sheets compatíveis no manifesto para elevar ou expandir com pacotes como *Modern Exteriors* / *Modern Interiors* sem tocar na lógica das cenas.

### 7.5 Rotas Web e API Principais
- **Páginas/Embeds:**
  - `GET /` — app SPA (cidade)
  - `GET /loja/:slug` — página pública da loja (dados da loja + botão *"Entrar na loja na cidade"*)
  - `GET /embed/badge/:slug` — selo embeddable em SVG/HTML leve mostrando status ao vivo (*Escritório online* / *Loja aberta 24/7*) com link para `/loja/:slug`
- **API REST (JSON):**
  - Auth: `POST /api/auth/register`, `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me`
  - Cidade & Lojas: `GET /api/town/state` (ruas, lotes, lojas, outdoors ativos, contagem online), `GET /api/stores/:slug`, `POST /api/stores`, `PATCH /api/stores/:id`, `POST /api/stores/:id/logo`
  - Interações & Métricas: `POST /api/stores/:id/analytics` (eventos de visita/outdoor/demo/CTA), `GET /api/stores/:id/dashboard`, `POST /api/stores/:id/recommend`, `POST /api/stores/:id/favorite`, `POST /api/stores/:id/coupon/claim`, `GET/POST /api/stores/:id/questions`, `PATCH /api/questions/:id/answer`
  - Praça Central: `GET/POST /api/plaza/requests`, `POST /api/plaza/requests/:id/replies`, `GET/POST/DELETE /api/plaza/events` (escrita/exclusão apenas `admin`)
  - Moderação / Admin: `POST /api/reports`, `GET /api/admin/reports` (`admin`), `PATCH /api/admin/reports/:id` (`admin` — ocultar/ignorar)

### 7.6 Modelo de Dados Conceitual (SQLite v1 → pronto para Postgres)
- `users`: `id`, `email`, `password_hash`, `display_name`, `role` (`member` | `admin`), `avatar_config`, `intent_tag`, `created_at`
- `saas_stores`: `id`, `owner_id`, `slug`, `name`, `category` (rua temática), `profile_tags` (JSON), `brand_color`, `logo_url`, `tagline`, `highlights` (JSON até 3 itens), `website_url`, `demo_url`, `outdoor_tagline`, `coupon_code`, `coupon_description`, `street_id`, `lot_index`, `created_at`, `updated_at`
- `store_questions_leads`: `id`, `store_id`, `author_id`, `kind` (`question` | `lead`), `message`, `share_email` (boolean), `contact_email` (opcional, exposto ao owner apenas se `share_email = true`), `answer`, `status` (`open` | `answered` | `handled`), `is_hidden` (boolean), `created_at`, `answered_at`
- `store_recommendations`: `id`, `store_id`, `user_id`, `created_at` (unique `store_id, user_id`)
- `store_favorites`: `id`, `store_id`, `user_id`, `created_at` (unique `store_id, user_id`)
- `coupon_claims`: `id`, `store_id`, `user_id`, `claimed_at` (unique `store_id, user_id`)
- `store_analytics_events`: `id`, `store_id`, `actor_key` (userId ou guestId), `event_type` (`visit` | `outdoor_click` | `demo_click` | `website_click` | `coupon_claim`), `created_at`
- `plaza_requests`: `id`, `author_id`, `title`, `description`, `category`, `created_at`
- `plaza_request_replies`: `id`, `request_id`, `author_id`, `store_id` (opcional), `message`, `created_at`
- `plaza_events`: `id`, `title`, `description`, `category`, `starts_at`, `created_by`, `created_at`
- `reports`: `id`, `reporter_id`, `target_type` (`chat_message` | `question` | `plaza_request` | `plaza_reply`), `target_id`, `reason`, `status` (`open` | `hidden` | `dismissed`), `created_at`

---

## 8. O Que Fica a Cargo do Construtor (What's Left to the Builder)

- Escolha de framework HTTP no Node.js (Fastify ou Express), biblioteca SQLite/ORM (`better-sqlite3` + Drizzle ou similar) e biblioteca de estado no React (Zustand ou Context).
- Frequência exata de envio e interpolação suave de posição (`player:move`), detecção de colisão (arcade/tile grid) e ordenação de profundidade (Y-sorting) no Phaser 3.
- Detalhes exatos de pixel art dos tilesets iniciais e paleta de avatares chibi customizáveis, mantendo fidelidade ao estilo urbano 3/4 aprovado.
- Estilo visual exato dos modais React (coerente com a estética clean e legível das imagens de conceito).
- Estratégia de deduplicação temporal de eventos de visita/analytics e configuração de testes unitários/integração.
- Empacotamento/scripts de desenvolvimento local (ex: `npm run dev` subindo web + server + seed inicial automaticamente) e `Dockerfile`/instruções de deploy futuro.
