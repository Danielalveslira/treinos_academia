# AGENTS.md — Contexto do projeto Evolutus

> Leia este arquivo antes de mexer em qualquer coisa no repositório. Ele existe para que qualquer IA (ou pessoa) entenda rapidamente a arquitetura, as convenções e os pontos sensíveis do projeto sem precisar reconstruir esse entendimento do zero a cada sessão. Mantenha-o atualizado quando decisões arquiteturais importantes mudarem.

## 1. O que é o projeto

**Evolutus** (`evolutus.com.br`) é um app de treino/fitness com: diário de treinos e fichas, catálogo de exercícios, comunidades sociais (posts, enquetes, comentários), uma economia interna de moedas (EvoCoins/EvoCash, com compra paga via InfinitePay), anúncios/patrocínios comerciais, vitrines de profissionais e produtos (storefronts), e é instalável como PWA com suporte offline-first real (não só cache decorativo).

Repositório único (`treinos_academia`), monorepo simples: frontend React + backend Supabase (Postgres/Auth/Storage/Edge Functions) + serverless functions na Vercel para SEO de páginas dinâmicas.

## 2. Stack técnico

- **Frontend**: React 18 + React Router 7 (`createBrowserRouter`), Primer React (`@primer/react`, Octicons) como design system, `styled-components`, `recharts` para gráficos, `react-markdown`.
- **Backend**: Supabase (Postgres + Auth/GoTrue + Storage + Realtime + Edge Functions em Deno) + `pg_cron` para workers agendados.
- **Pagamentos**: InfinitePay (checkout de EvoCash).
- **Build**: Vite 7, com plugins próprios (`scripts/pwa-plugin.js`, `scripts/public-preview-plugin.js`, `scripts/release/build-identity-plugin.mjs`).
- **Deploy**: Vercel (hosting + serverless `api/` + CSP/headers via `vercel.json`).
- **Testes**: runner **nativo do Node** (`node:test`), sem Jest/Vitest. pgTAP para SQL. Playwright (`playwright-core`) para smoke de navegador.
- **CAPTCHA**: hCaptcha, obrigatório em qualquer ambiente hospedado (`docs/HCAPTCHA_AUTH.md`).
- **Push**: Web Push via VAPID, outbox processado por worker agendado.

## 3. Arquitetura geral — modelo híbrido

Este é o ponto mais importante para não se confundir: **existem dois "mundos" de páginas, servidos de formas diferentes.**

### 3.1 SPA autenticada (`src/App.jsx`)

Tudo que exige login (`/app`, `/exercicios`, `/fichas/*`, `/comunidades`, `/admin/*`, `/perfil`, `/evocash`, etc.) é uma SPA React Router clássica, com todas as páginas lazy-loaded (`lazy(() => import(...))` ou via `src/routeLoaders.js`). Protegida por `ProtectedRoute` (autenticação) e `SuperAdminRoute` (role). Shell comum em `src/components/Layout.jsx`. Em produção, a Vercel reescreve (`vercel.json` → `rewrites`) todas essas rotas para `/app-shell.html` (o `index.html` original renomeado no build), permitindo deep-link direto sem 404.

### 3.2 Páginas públicas estáticas + Turbo + "ilhas" React

Home, listagens de profissionais/locais, vitrines, institucional (`/como-funciona`, `/para-empresas`, `/demo`, etc.) **não passam pelo React Router**. São HTML gerado em build time:

- `scripts/build-public-pages.mjs` lê as entradas de `scripts/public-pages-template.mjs` e escreve `dist/<página>.html` (+ `robots.txt` + `sitemap.xml`) diretamente, depois do `vite build`.
- `public-pages-template.mjs` monta HTML manuscrito com helpers Primer (`scripts/public-primer.mjs`: `primerBox`, `primerHeading`, `primerLink`...) e usa `renderToStaticMarkup` só para fragmentos pontuais — **não é SSR de página inteira**.
- Navegação entre páginas públicas conhecidas usa **Turbo Drive** (`@hotwired/turbo`, `src/publicTurbo.js`, `data-turbo="true"`) — troca de página sem reload completo, sem ser uma SPA.
- Partes interativas (catálogo de produtos, listagem de profissionais) são **ilhas React independentes**, cada uma com entrada própria no Vite (`vite.config.js` → `rollupOptions.input`) montando em um `id` específico do HTML estático: ver `src/features/publicListings/`, `src/features/publicProducts/`, `src/features/publicCommercial/` (padrão `mountX.jsx` + `XIsland.jsx`).
- Estado de autenticação nessas páginas é refletido via atributo `data-public-auth` no `<html>` + CSS (`public-header-auth.js`), sem esperar JS carregar.
- Vitrines/listagens individuais (`/profissionais/:id`, `/locais/:id`, `/vitrine/:id`) e os respectivos sitemaps/catálogos **não são arquivos estáticos fixos**: são servidos dinamicamente por serverless functions Node na Vercel (`api/listings.js`, `api/storefront.js`, `api/storefront-catalog.js`, `api/storefront-sitemap.js`), que leem o HTML base de `dist/` e injetam dados — necessário para SEO real (bots recebem HTML populado, não uma SPA vazia). `vercel.json` tem os `rewrites` e `includeFiles` para isso.

### 3.3 Camada de dados (`src/services/`)

Um módulo por domínio (`statusesService.js`, `workoutsService.js`, `economyService.js`, `communitiesService.js`, etc.). Padrão consistente: funções `async` que chamam `supabase.from(...)` para leituras simples e **`supabase.rpc(...)` para qualquer escrita sensível ou transacional** (ex.: `economyService.getWallet` → RPC `get_my_wallet`). Há cache leve em `sessionStorage` (TTL curto, ~5min) só para acelerar leituras — nunca é fonte de verdade para autorizar uma ação. Isso espelha o modelo de segurança do backend (seção 4.3): o cliente não decide, só exibe.

### 3.4 Offline-first / PWA

- `public/manifest.webmanifest`: `start_url: /app`, `display: standalone`, atalhos — PWA instalável de verdade.
- `scripts/pwa-plugin.js` gera o service worker a partir do bundle Rollup real (chunks de entrada + estaticamente importados + CSS associado); rotas lazy só entram no cache quando visitadas.
- `src/services/offline/` é a infraestrutura central:
  - `database.js` é a **única porta de entrada do IndexedDB** (schema versionado em `schema.js`).
  - `outbox.js` + `syncEngine.js`/`syncScheduler.js`/`syncLock.js`: fila de escritas pendentes offline e sincronização ao reconectar.
  - `rollout.js`: kill switch remoto do recurso.
  - `bootstrap.js`: snapshot assinado para cold start offline.
  - **Contrato explícito no código**: o banco local é acelerador/réplica, **nunca requisito** — se IndexedDB falhar, o app degrada para "sem cache" e segue via Supabase normalmente.
- `src/contexts/AuthContext.jsx` tem um `authMode` com dois valores: `'online'` (confirmado pelo servidor) e `'offline-local'` (cold start sem rede, reconhecendo o último usuário via snapshot local — **nunca** uma confirmação de servidor). Controlado por `VITE_OFFLINE_COLD_START_ENABLED`.
- Testado com `fake-indexeddb` nos arquivos `*.offline.test.js`.

## 4. Backend Supabase

### 4.1 Migrations (`supabase/migrations/`)

Convenção **`YYYYMMDDHHMMSS_nome_descritivo.sql`**, append-only (nunca renumeradas). Principais domínios identificáveis pelo nome do arquivo: publicidade/anúncios, comunidades, fichas de treino, catálogo de exercícios, status/feed, auth/contas, exclusão de dados, notificações/push, economia/EvoCash/EvoCoins, vitrines/storefront/listings profissionais, comentários, InfinitePay, reembolsos.

**Regra de ouro: nunca editar o conteúdo de uma migration já existente.** `scripts/check-migration-integrity.mjs` (parte de `npm run validate:local`) valida contra um baseline (`docs/finance-restructure/consolidation/MIGRATIONS_BASELINE.json`):
1. nome no formato correto e sem timestamp duplicado;
2. **hash SHA-256 de migration já publicada não pode mudar** (`HISTORICAL_MIGRATION_CHANGED`) nem ser removida;
3. não é permitido "inserir no passado" (timestamp ≤ último do baseline) a menos que já conste nele (`BACKDATED_MIGRATION`).

Qualquer correção para uma migration antiga é uma **migration nova**.

Outras pastas:
- `supabase/rollbacks/`: migrations de rollback explícito prontas para reverter uma feature arriscada específica (não aplicadas por padrão).
- `supabase/templates/`: templates HTML de e-mail do GoTrue (magic link, recovery, confirmation).
- `supabase/tests/`: arquivos `*_test.sql` (pgTAP) — a principal rede de regressão de RLS/RPCs.
- `supabase/migration_sources/`: rascunhos/staging de features (ex. `aud_01_aud_02`, `exercise_catalog_offline`) já incorporadas às migrations numeradas oficiais.

### 4.2 Edge Functions (`supabase/functions/`, Deno)

Funções + `_shared/` (cors, auth de superadmin, hash, webp, etc.). As mais importantes:

| Função | O que faz |
|---|---|
| `infinitepay-create-checkout` / `infinitepay-check-payment` / `infinitepay-webhook` / `infinitepay-admin-reconcile` | Ciclo de compra de EvoCash via InfinitePay; checkout/verificação exigem "full login session". |
| `process-deletion-jobs` | Worker `pg_cron` (1/min) que processa fila de exclusão de contas/dados. |
| `process-push-outbox` | Worker `pg_cron` (1/min) que envia Web Push pendente (VAPID), exige secret próprio (não anon key). |
| `send-cash-purchase-reminder-emails` | Worker que lembra compras EvoCash pendentes via Resend. |
| `exercise-visual-confirm` / `publish-exercise-visual` / `delete-exercise-visual` / `cleanup-exercise-visuals` | Ciclo de vida de imagens de exercício (upload → validação WebP → publicação → expiração), restrito a superadmin. |
| `finalize-professional-listing-publish` | Revalida owner/avatar no servidor antes de publicar vitrine profissional — nunca aceita esses dados do cliente. |
| `storefront-media` / `storefront-media-cleanup` | Mídia de vitrine de produtos, autorizada via RPC dedicada. |
| `exercise-catalog-proxy` | Proxy fino (4 ações fixas) para API externa de exercícios — esconde a key e evita SSRF. |
| `signup-password-sync` | Sincroniza senha com GoTrue após OTP de cadastro. |
| `profile-avatar-confirm` | Confirma upload de avatar (valida WebP/dimensões). |

Padrão geral: qualquer escrita sensível (pagamento, publicação, avatar) **revalida no servidor e nunca confia em dados vindos do cliente**; workers agendados exigem secret próprio no header, nunca a anon key pública.

### 4.3 Modelo de segurança (ler antes de tocar em RLS/RPC)

- **RLS universal, deny-by-default**: tabela sem policy para um role nega esse role inteiramente (comentário explícito em `supabase/migrations/20260926000010_rls_policies.sql`).
- **`SECURITY DEFINER`** é usado em helpers de RLS e RPCs sensíveis. Centrais: `public.is_superadmin()` e `public.has_app_access()` (`20260926000009_rls_functions.sql`) — equivalente a `hasAppAccess()` das antigas regras Firestore (termos aceitos, conta não desabilitada/em exclusão, sem restrição ativa), usadas em quase toda policy de escrita.
- O Supabase concede `SELECT/REFERENCES/TRIGGER` a `anon`/`authenticated` por padrão em toda tabela nova, e isso precisa ser revogado manualmente com `REVOKE` explícito. É um erro comum revogar só insert/update/delete e esquecer o `SELECT` residual — **sempre revogar `select` explicitamente também**.
- Distinção de **sessão "fraca" vs "completa"**: `is_full_login_session()` é checada antes de operações financeiras (checkout/verificação InfinitePay).
- RPCs sensíveis costumam ser revogadas de `public/anon/authenticated` e só chamadas por Edge Functions com service role (ex. `finalize_professional_listing_publish`).

### 4.4 Testes SQL

`supabase/tests/*_test.sql` (pgTAP) rodam no CI contra um Postgres novo que aplica **todas** as migrations em ordem — isso já prova que a sequência de migrations é válida. Complementado por dezenas de scripts `*-concurrency.mjs` que disparam operações concorrentes reais contra Postgres (pgTAP roda numa única transação e não prova ausência de race conditions).

## 5. Frontend em detalhe

### 5.1 Contexts (`src/contexts/`)

- **`AuthContext.jsx`** (o mais complexo): `user`, `profile`, `legalAccess`, `deletionStatus`/`deletionReview`, `authMode` (`'online'` vs `'offline-local'`). Usa `sessionRevisionRef`/`loadedUserIdRef` para descartar respostas tardias de sessões trocadas; assina `postgres_changes` em `public.users` para refletir ações administrativas em tempo real; detecta exclusão física de conta via erro Postgres `23503`; verifica `is_session_active()` a cada 90s (aba visível) para refletir "sair de todos os dispositivos".
- **`WalletContext.jsx`**: fonte única de verdade do saldo (EvoCoins/EvoCash), uma subscription Realtime em `public.wallets`. **O cliente nunca calcula quanto o usuário ganhou** — só reflete crédito confirmado pelo servidor. Offline mostra snapshot só para exibição, nunca para autorizar gasto.
- **`ExercisesContext.jsx`**: CRUD de exercícios pessoais via `useCachedQuery`, revalidação ao focar/reconectar.

### 5.2 Features (`src/features/`, domínios colocados: api/components/hooks/utils + testes lado a lado)

`adMetrics` (dashboard de métricas de anúncios), `adminAccounts` (painel super-admin de contas), `comments` (sistema de comentários, flag `COMMENTS_ENABLED`), `demo` (sessão de demonstração), `greetings` (saudação dinâmica com relógio injetável para teste), `home` (banners, recomendação de ficha), `notifications` (central + push web), `publicCommercial`/`publicListings`/`publicProducts` (ilhas React das páginas públicas, seção 3.2), `workoutSheets` (núcleo do produto: fichas de treino).

### 5.3 Hooks (`src/hooks/`)

Cobertura ampla por domínio, quase todos com `.test.js` par: `useAuth`, `useCachedQuery` (cache genérico com revalidação), `useActivityHeartbeat`, `useColorMode`, `useDashboard`, `useExerciseCatalogSearch`/`Detail`/`Taxonomy`, `useCommunityFeed`, `useAdminCommunities`, `useAdvertisingSelection`, `useCashPurchases`, `useBodyMeasurements`.

### 5.4 Components (`src/components/`, majoritariamente flat)

`ProtectedRoute.jsx`, `SuperAdminRoute.jsx`, `Layout.jsx` (shell autenticado, liga sync offline só com `authMode === 'online'`), `PublicLayout.jsx`. Subpastas dedicadas: `advertising/`, `communityCreation/`, `exerciseVisuals/`, `storefront/`. O resto (StatusCard, WorkoutForm, ProgressChart, CommercialAdmin, ExerciseCatalog...) vive solto — é a maior pasta "flat" do projeto.

### 5.5 Outros

- `src/constants/`: taxonomias fixas de UI (grupos musculares, navegação admin/comercial, categorias de denúncia, taxonomia de vitrines).
- `src/data/`: só `ibgeMunicipalities.js` (base IBGE de municípios — não formatar com Prettier, ver `.prettierignore`).
- `src/supabase/config.js`: client único via `createClient`, com `fetch` customizado só para ler o header `Date` (relógio confiável mesmo com device clock errado — `utils/serverClock.js`). `src/supabase/realtimeOffline.js` pausa/retoma o WebSocket Realtime conforme `navigator.onLine`.

## 6. Testes

**Runner nativo do Node (`node:test`), sem Jest/Vitest.** Testes ficam ao lado do código (`Foo.jsx` + `Foo.test.js`). Scripts (`package.json`):
- `npm test` → `src/**/*.test.js` (concorrência 1 — há estado compartilhado/mocks sensíveis a paralelismo).
- `npm run test:api` → `api/**/*.test.js` (serverless functions da Vercel).
- `npm run test:functions` → `supabase/functions/*/*.test.js`.
- `npm run test:backfill` → `scripts/*.test.mjs`.
- `npm run test:ci` → `scripts/ci/*.test.mjs` (testa o próprio pipeline de CI).
- `npm run validate:local` → pipeline local completo equivalente ao CI: integridade de migrations → lint → testes de scripts → test → test:ci → build → test:api → budget. **Rodar antes de abrir PR.**

Há também `tests/` na raiz (distinto de `src/`): testes dos handlers `api/` e do pipeline de páginas públicas (`public-pages.test.mjs`, `storefront-seo.test.mjs`, etc.).

## 7. CI/CD (`.github/workflows/`)

### `supabase-tests.yml` — workflow obrigatório
- Job **`scope`**: lê `scripts/ci/plan.mjs` a partir do **SHA base** (nunca do PR, para não ser manipulável) e decide quais suítes rodar conforme os arquivos alterados.
- **`js-unit`**: integridade de migrations → lint → testes de scripts → `npm test` → testes públicos → build → budget → scan de segredos.
- **`js-browser-base/catalog/full`**: smokes Playwright headless, divididos por domínio.
- **`js`**: agregador que só existe para preservar o nome do required status check do branch `main`.
- **`sql`**: sobe Postgres novo, aplica **todas** as migrations, roda pgTAP + evidências SQL + `test:functions` + bateria de scripts `*-concurrency.mjs`.
- **`finance-e2e`**: stack Supabase isolada (imagens OCI fixadas por digest) + E2E real (browser → RPC → Postgres → ledger → wallet → UI).
- **`secrets`**: scanner de segredos vazados.
- **`quality`** (job `finance-quality`): gate final — confirma que cada job rodou ou foi legitimamente pulado conforme o plano; impede manipular o plano num PR para pular testes obrigatórios.

### `auto-release.yml` — observador de produção (não faz deploy)
Só observa Vercel+GitHub (read-only) e, se autorizado por feature flag, cria tag/Release. Fluxo: merge em `main` → CI completo aprovado → deploy manual real na Vercel (gate humano) → `verify` confirma via API Vercel + GitHub → `publish` (se habilitado) cria tag SemVer + changelog em português a partir de Conventional Commits. Detalhes e flags de ativação em `docs/AUTO_RELEASES.md`.

## 8. Deploy (Vercel) — `vercel.json`

- **`rewrites`**: `/profissionais/:id`, `/locais/:id`, `/vitrine/:id` → `api/*.js` (conteúdo dinâmico SEO); páginas públicas fixas → seus `.html` estáticos; todas as rotas autenticadas da SPA → `/app-shell.html`.
- **`redirects`**: normaliza `.html`/barra final; redireciona domínio de preview (`treinosacademia-ten.vercel.app`) para `www.evolutus.com.br`.
- **`headers`**: CSP rígida (`default-src 'self'` + exceções pontuais hCaptcha/Supabase/Firebase Storage), `X-Frame-Options: DENY`, cache imutável de 1 ano em `/assets/`, **sem cache** em `boot-*.js`/`sw.js` (crítico para atualização do boot/service-worker).
- **`git.deploymentEnabled`**: desativa preview deploy automático para branches `finance-ci-*` e `chore/finance-release-readiness`.
- `api/` (serverless Node, não Edge): `storefront.js`, `storefront-catalog.js`, `storefront-sitemap.js`, `listings.js`, `public-catalog-snapshot.js` — todos leem HTML pré-buildado de `dist/` e injetam dados dinâmicos para SEO real.

## 9. Scripts auxiliares (`scripts/`) — leia antes de ignorar como "lixo"

A pasta `scripts/` tem centenas de arquivos `verify-*.mjs`, `*-browser-smoke.mjs`, `*-concurrency.mjs`, `*-sql-evidence.mjs`. **Não é lixo acumulado**: é uma cultura de "evidência real, zero mock de infraestrutura", construída ao longo de rodadas de auditoria de segurança e features. Padrão:
- Nunca tocam produção: usam containers Docker descartáveis com allowlist explícita, ou gateway local sintético.
- `verify-*`: evidência manual de correção de uma auditoria de segurança específica, com asserções e log `PASS`.
- `*-browser-smoke.mjs`: builda bundle isolado com esbuild, sobe servidor HTTP sintético de boundary do Supabase, dirige Chromium headless via Playwright contra o componente React real.
- `*-concurrency.mjs`: operações concorrentes reais contra Postgres descartável (prova ausência de race conditions, o que pgTAP não cobre).
- `*-sql-evidence.mjs`: captura planos de query (EXPLAIN) como evidência de performance/corretude.

A maioria **não** roda no CI padrão nem em `validate:local` — só os citados explicitamente no job `sql`/`finance-e2e`. `scripts/homolog/` monta uma stack Supabase isolada completa (gateway Kong, JWT de teste) para rodar esses scripts manualmente. `scripts/release/` tem o scanner de segredos e o sistema de auto-release.

## 10. Cultura de documentação e auditoria

- Mudanças sensíveis (segurança, dados, pagamentos) costumam gerar um documento de auditoria/verificação dedicado em `docs/` (padrões de nome: `docs/AUDITORIA_*.md`, `docs/CORRECAO_*.md`, além das pastas `docs/releases/` e `docs/audits/`) — cultura forte de **não considerar uma correção concluída sem evidência documentada antes/depois de produção**, e de reauditar quando uma correção anterior se mostra incompleta.
- Há dezenas de outros documentos temáticos em `docs/` (economia, comercial/anúncios, home pública, vitrines, catálogo de exercícios, dark mode, PWA offline) — **antes de mexer numa área grande do produto, procure em `docs/` por um arquivo com o nome do domínio**: é provável que já exista contexto escrito sobre decisões tomadas ali.
- Documentos de auditoria em `docs/` registram o estado encontrado **no momento em que foram escritos**, não necessariamente o estado atual do código — confirme sempre lendo o código/migrations reais antes de assumir que um achado ainda está pendente ou já foi corrigido.

## 11. Regras importantes — o que nunca fazer

1. **Nunca editar o conteúdo de uma migration já existente** em `supabase/migrations/` — sempre criar uma nova (seção 4.1), ou `scripts/check-migration-integrity.mjs` falha a build.
2. **Nunca confiar em dados vindos do cliente para decisões de autorização ou campos sensíveis** (promoção, contadores, owner_id, preço) — sempre derivar no servidor via RLS/RPC/Edge Function, seguindo o padrão já estabelecido no código.
3. **Ao revogar privilégios de `anon`/`authenticated` numa tabela nova, revogar `SELECT` explicitamente também** — o Supabase concede acesso de leitura por padrão, não só escrita; é um erro comum deixar esse acesso residual.
4. **Services (`src/services/`) não são a fonte de verdade de escrita para dados sensíveis** — eles chamam RPCs; não adicionar `INSERT`/`UPDATE` direto em tabela sensível a partir do cliente sem antes checar se existe (ou deveria existir) uma RPC para isso.
5. **`src/services/offline/` é acelerador, nunca requisito** — qualquer novo código offline deve degradar graciosamente se IndexedDB estiver indisponível, nunca bloquear o app.
6. Rodar `npm run validate:local` antes de abrir PR cobre a maior parte do pipeline de CI localmente.
7. Páginas públicas estáticas (seção 3.2) não devem virar rotas React Router comuns — seguir o padrão de template + ilha existente.
8. `src/data/ibgeMunicipalities.js` não deve ser formatado pelo Prettier (está no `.prettierignore` de propósito).

## 12. Variáveis de ambiente (`.env.example`)

Só variáveis públicas (`VITE_` = expostas no bundle do cliente):
- `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`.
- `VITE_HCAPTCHA_ENABLED`, `VITE_HCAPTCHA_SITE_KEY` — `false` com uma URL Supabase hospedada (não local) é erro de configuração e **bloqueia** o Auth no cliente.
- `VITE_VAPID_PUBLIC_KEY` (Web Push; a chave privada nunca entra aqui).

Segredos de pagamento (InfinitePay) e tudo mais sensível ficam exclusivamente no lado servidor (secrets de Edge Functions do Supabase), nunca no `.env` do frontend. `.env`/`.env.brazil.local` existem no repo mas são privados — não devem ser lidos nem commitados.

## 13. Comandos essenciais

```bash
npm run dev              # servidor de desenvolvimento (Vite)
npm run build            # build + geração das páginas públicas estáticas
npm run lint              # ESLint
npm test                  # testes unitários frontend (node:test)
npm run validate:local    # pipeline local completo, equivalente ao CI obrigatório
npm run format            # Prettier em src/**/*.{js,jsx}
```

Para testes contra Supabase local (pgTAP, concorrência, edge functions) é necessário subir a stack local (`supabase start` / `scripts/homolog/local-stack.sh`) — não fazem parte do `validate:local` padrão.
