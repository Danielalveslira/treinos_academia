# Evolutus — Vitrines mobile first, redes sociais e correção global de modais

## Missão

Implemente uma melhoria completa, elegante e consistente da experiência comercial do Evolutus, com foco na vitrine de produtos, nos contatos públicos, no gerenciamento pelo proprietário e pelo superadmin e na correção estrutural de modais em toda a aplicação.

O Evolutus é um PWA (React, Primer, Vercel e Supabase). O fluxo principal do aplicativo continua sendo o de treinos. A área comercial deve ser leve, intuitiva e complementar, sem comprometer a performance do restante do app.

Trabalhe sobre a `main` atualizada do repositório `Danielalveslira/treinos_academia`. O PR #158 já simplificou anúncios; não reimplemente o que já foi entregue nem reverta suas melhorias. Analise primeiro os arquivos reais e os testes existentes, confirme as hipóteses abaixo e execute a solução com o menor número de mudanças necessárias. Não pare em um novo planejamento quando puder implementar.

**Objetivo:** uma pequena loja digital bonita e profissional, com uma excelente experiência mobile/PWA; sem transformar o Evolutus em marketplace ou implementar checkout de produtos.

## 1. Problemas constatados e referências

- Em `/vitrine/gerenciar`, o modal de cadastro de produto e o modal de prévia ficam parcialmente por trás do cabeçalho da aplicação. O título e o X de fechar desaparecem; o conteúdo e os botões ficam difíceis de alcançar. O problema se repete em outras telas.
- O cabeçalho e a navegação do app têm camadas próprias em `src/styles/navigation.css`. Há vários usos diretos de `Dialog` do Primer e já existe `src/components/ModalSheet.jsx`, com estrutura de cabeçalho, corpo rolável, rodapé, safe-area e VisualViewport. Investigue a interação entre portais, elementos fixos/sticky e stacking contexts. Não presuma que todo caso tem a mesma causa.
- O smoke `scripts/storefront-products-ux-browser-smoke.mjs` monta a área de vitrines em um shell simplificado, sem o cabeçalho real. Assim, pode aprovar um modal que fica encoberto na aplicação real.
- A prévia atual é uma coluna estreita com logotipo, descrição, número de contato solto e produtos sem hierarquia visual.
- A prévia do proprietário (`StorefrontStatusCard.jsx`) e a do superadmin (`AdminStorefrontView.jsx`) possuem renderizações diferentes da página pública.
- `api/storefront.js`, `api/_storefront-public.js`, `public/storefront-detail.css` e o catálogo em `src/features/publicProducts/` participam dessa apresentação. A RPC pública já fornece logotipo e preço, porém a página individual SSR não aproveita adequadamente esses campos: o corpo renderiza descrição e contato bruto; o markup de produto não renderiza preço.
- `StorefrontDialog.jsx` usa um único campo de contato livre. O cadastro de profissionais já possui contatos estruturados de WhatsApp, Instagram e website; ver `ProfessionalListingForm.jsx`, `ProfessionalListingView.jsx` e `src/utils/professionalListing.js`. Aproveite os padrões existentes.
- O cadastro de vitrine exige criar um rascunho com nome e depois voltar para editar seus demais dados. Há botões redundantes e operações espalhadas.
- A criação fica silenciosamente desabilitada sem limites comerciais configurados. Já existe validação no backend, mas falta explicar o motivo. Os campos numéricos de configuração podem receber preenchimento indevido do navegador (e-mail no campo de quantidade).
- Em profissionais e estabelecimentos, a revisão mostra contatos em JSON bruto, usa nomenclatura genérica de moderação e dificulta entender a diferença entre aprovação editorial e direito de publicação.

Confirme cada ponto no código e ajuste este mapa de arquivos se a estrutura tiver mudado. Não invente novos serviços se o existente resolver.

## 2. Correção estrutural de modais — prioridade crítica

Faça um inventário de modais, drawers, diálogos de confirmação e editores usados no app (incluindo comercial, financeiro, autenticação, fichas, treinos e comunidades). Identifique quais são afetados pela sobreposição, viewport curta, teclado e rolagem.

### 2.1 Um padrão compartilhado

Reutilize e amadureça `ModalSheet` ou a abstração compartilhada mais adequada. Mantenha os componentes Primer compatíveis e migre os diálogos que precisarem; não reescreva todos indiscriminadamente nem aplique hacks isolados por tela.

- Portal em uma camada comum, acima do cabeçalho, navegação inferior, botões PWA, avisos e conteúdo normal. Padronize a hierarquia de camadas sem aumentar z-index arbitrariamente.
- Dialog com cabeçalho fixo, título legível e botão Fechar (X), corpo com rolagem própria e rodapé com ações acessíveis. Cabeçalho e rodapé não podem sumir quando o conteúdo rolar.
- Desktop: centralizado, margens confortáveis, largura proporcional à complexidade do formulário e altura limitada à viewport.
- Mobile: sheet/tela cheia responsiva para formulários longos; diálogo compacto para confirmações simples. Respeite safe-area, notch, barra inferior do PWA, viewport dinâmica e orientação horizontal.
- Teclado virtual: use VisualViewport quando disponível e fallback de viewport dinâmica; não deixe campos focados, X ou ação principal encobertos. Em alturas extremas, mantenha um caminho acessível para concluir ou cancelar.
- Sem scroll horizontal, sem scroll duplicado do fundo e sem conteúdo cortado. Formulários com largura fluida, `min-width: 0` e texto longo quebrando naturalmente.
- Foco acessível, trap de foco no modal ativo, Escape/fechar com regras corretas, restauração do foco ao abrir/fechar, fundo não interativo e alvos de toque de pelo menos 44 px.
- Trate modais empilhados, seleção de arquivo, menus, hCaptcha e reautenticação sem disputar foco ou desbloquear o fundo prematuramente.
- Preserve operações em andamento, prevenção de duplo clique e confirmação de descarte de alterações não salvas quando pertinente. Não bloqueie o usuário indefinidamente após erro.
- Use cabeçalho/rodapé compartilhados e mantenha botões coerentes: cancelar secundário e salvar/confirmar como ação primária.

Corrija especialmente os modais de editar vitrine, adicionar/editar produto, prévia, configurar limites, revisar cadastro e operações comerciais. Estenda a solução aos demais usos realmente afetados, mantendo confirmações e fluxos existentes funcionando.

## 3. Vitrine pública — design original, minimalista e mobile first

### 3.1 Composição

Projete como uma pequena loja digital de catálogo, com visual profissional no estilo do Evolutus. Preserve tipografia, tokens, tema claro/escuro, cores de destaque e acessibilidade. Evite uma interface genérica de e-commerce carregada, excesso de bordas, banners gigantes, efeitos pesados ou texto promocional decorativo. Não crie um novo tema por estabelecimento.

Estrutura de referência:

```text
[ Voltar ]                           [ Compartilhar ]

[ Logo 64px ]  Produtos Fit
               Acessórios fitness
Descrição curta da vitrine, com opção de expandir se longa.

[ Fale pelo WhatsApp ]
[ Instagram ]   [ Facebook ]   [ Site ]

Produtos                                    4 itens
[ Buscar produtos ]         (se a quantidade justificar)
[ Todos ] [ Acessórios ] [ Equipamentos ]

[ imagem 1:1 ]                  [ imagem 1:1 ]
Coqueteleira Fitness            Kit Mini Bands
R$ 29,90                        R$ 49,90
Ver produto                     Ver produto
```

É uma referência visual, não dados a serem fixados no código. Renderize apenas informações reais do estabelecimento. Não invente categoria da loja, avaliações, selo de verificação, quantidade de vendas, promoção ou preço. Logotipo opcional com fallback digno. Sem capa/banner obrigatório; não introduza um campo de capa nesta etapa.

- Cabeçalho compacto: logo, nome, descrição e identidade da loja. Voltar e compartilhar adequadamente.
- Contato principal: WhatsApp, se cadastrado explicitamente. Caso contrário, Site ou outro contato válido pode receber destaque. Redes sociais como ações secundárias compactas, com ícone e rótulo acessível.
- Produtos: grade de duas colunas a partir de larguras que permitam leitura confortável; em celulares muito estreitos, uma coluna. Tablet/desktop com 3–4 colunas conforme espaço; sem esticar cards indevidamente.
- Imagens em proporção consistente, preferencialmente 1:1, `object-fit: contain` para produtos, com reserva de espaço e fallback; não cortar partes essenciais nem deformar imagens.
- Card limpo: imagem, nome, preço em destaque se válido e informações secundárias necessárias. Caso não haja preço, usar “Consultar preço” quando houver canal apropriado, senão omitir valor. Distinguir corretamente preço nulo do preço zero.
- Descrição curta e nome longo com tratamento elegante, sem ocultar informações importantes no detalhe.
- Um caminho principal por produto. Ao abrir detalhes, mostrar imagem ampliada, nome, marca, categoria, descrição, preço e **Ver na loja**; contato por WhatsApp se disponível. Não duplicar ações nem criar carrinho, estoque, logística ou pagamento de produto.
- Busca, categorias e contagem de itens reais, com paginação existente. Só mostrar busca/filtros quando fizerem sentido (por exemplo, catálogo com 8 ou mais produtos ou múltiplas categorias). Não limitar indevidamente o catálogo a 20 itens.
- Preferir botões e layouts leves, sem bibliotecas novas ou imagens decorativas externas. Evite barras de CTA fixas que cubram o conteúdo ou a navegação PWA.

### 3.2 Mesma experiência em página pública e prévias

Unifique a apresentação entre:

1. Prévia privada do proprietário;
2. Prévia privada do superadmin;
3. Página pública /vitrine/:id e seus cards no catálogo /vitrine.

Compartilhe modelo de apresentação, normalização/formatadores, estilos e componentes no que a arquitetura permitir. A página pública tem SSR para SEO; preserve este benefício e compartilhe um contrato de dados e estilos com React, evitando uma reescrita pesada ou hidratação desnecessária.

O layout e as informações devem coincidir, exceto pelos controles administrativos e aviso discreto “Prévia privada — não publica nem contrata”. A prévia deve ter largura suficiente; prefira uma tela/rota privada ou apresentação ampla em vez de mais um modal estreito. No mobile, a experiência deve parecer uma página de loja.

As prévias usam a revisão de rascunho autorizada. A página pública e as imagens públicas exibem exclusivamente a revisão aprovada ainda elegível, nunca o rascunho. Não exponha URLs internas de mídia privada. Preserve rotas, canonical, robots/noindex, sitemap, dados estruturados, expiração, headers e regras de cache/no-store atuais.

## 4. Contatos públicos e redes sociais

Substitua o campo livre “Contato público” por uma seção clara de canais independentes e opcionais:

| Canal | Entrada |
| --- | --- |
| WhatsApp | Telefone com DDD e país; permitir link válido wa.me |
| Instagram | Usuário @ ou URL de perfil |
| Facebook | URL válida de perfil/página comercial |
| Website | URL do próprio site, normalizada e validada |
| E-mail | Endereço de e-mail comercial |

- Exiba apenas contatos efetivamente cadastrados, com rótulos e ícones reconhecíveis; nunca JSON bruto, e-mail de login automático ou link aleatório.
- Máscara de telefone no Brasil, país explícito quando necessário e armazenamento normalizado. Não declare um telefone antigo como WhatsApp sem confirmação do proprietário.
- Normalize @ de Instagram, valide domínios oficiais de Instagram/Facebook/WhatsApp com comparação de hostname, URL HTTPS sem credenciais embutidas; aceite links externos HTTPS válidos para website. E-mail deve usar mailto: construído a partir de um endereço validado. Não aceite javascript:, data:, links com controle, hosts enganosos, protocolos arbitrários ou HTML fornecido pelo usuário.
- Valide tanto na interface quanto no backend. Escape corretamente texto e atributos no SSR. Não faça fetch de sites/redes sociais informados pelo usuário para “validá-los”; não abra vetores de SSRF, XSS ou open redirect. Links externos devem indicar destino externo e usar proteção noopener/noreferrer conforme aplicável.
- Não reutilize o e-mail da conta como contato público sem escolha explícita.
- Mostre uma indicação breve de que esses contatos serão públicos após aprovação.

### 4.1 Persistência e compatibilidade

Analise `product_storefronts`, `storefront_publications`, `public_product_catalog`, as funções de listagem/salvamento, a estrutura de contatos dos profissionais e as últimas migrations efetivamente aplicadas.

Proponha e implemente a menor extensão aditiva necessária (por exemplo, objeto de contatos estruturados validado em rascunho e snapshot aprovado; não fixe o nome da coluna antes de ler o modelo real). Preserve dados e contratos existentes. Não apague o campo legado nem reinterprete contatos ambíguos automaticamente. Ofereça migração/normalização segura para números e links inequívocos e mantenha fallback legível para dados legados, com edição explícita pelo proprietário. Preservar a publicação existente sem expor alterações em análise.

Reaproveite um normalizador/componente de contatos entre vitrines, profissionais e estabelecimentos. Inclua Facebook e e-mail nas telas de profissionais/estabelecimentos também, se necessário estendendo de forma compatível sua validação, tipos e snapshot. Não faça uma reestruturação ampla da feature de profissionais além dos contatos e ajustes de revisão aprovados.

## 5. Gestão da vitrine pelo proprietário

Troque o fluxo fragmentado por uma tela de gerenciamento clara, com acesso direto em Minhas vitrines. Preserve links antigos e retorno lógico.

- Lista compacta de vitrines: logotipo, nome, quantidade de produtos, status claro, principal próximo passo e opções secundárias agrupadas. Evite botões duplicados e listas expandidas gigantes.
- Criação e edição: identidade (nome, logo, descrição), contatos, produtos e rodapé de publicação. Use abas/segmentos ou seções conforme o conteúdo, sem exigir cadastro em telas separadas. Não obrigue o usuário a criar um nome, fechar o modal e reencontrar o botão Editar.
- Preserve o contrato atual de criação gratuita do rascunho e idempotência. Se o backend exigir criar primeiro para obter ID de upload, faça isso de forma transparente e recuperável; não gere vitrines vazias/duplicadas por cancelar, falhar ou clicar duas vezes.
- Contatos editáveis sem preencher novamente os demais dados. Logotipo quadrado com prévia, troca e remoção quando permitido.
- Ação “Adicionar produto” destacada na área Produtos, com estado vazio útil.
- Formulário de produto: imagem com prévia imediata, nome, marca, categoria, preço BRL, descrição e link da loja. Agrupe campos em duas colunas no desktop quando houver espaço e coluna única no mobile. Campos obrigatórios claros; preserve cadastro de rascunho incompleto quando permitido. Diferencie requisitos de salvar rascunho e enviar para aprovação.
- Use uploader existente, compressão/limites de mídia, limpeza segura de uploads não vinculados, revogação de URLs temporárias e fallback. Não duplique upload/arquivos; não inclua imagem original pesada desnecessariamente.
- Botão “Salvar e adicionar outro”, além de “Salvar produto”; preserve estado e revisão corretos entre salvamentos.
- Categorias com sugestões simples a partir das existentes, preservando personalização e sem criar dependência de serviço externo.
- Reordenação de produtos com ação acessível (subir/descer e, se simples, arrastar). Use a ordem existente `display_order`/revision; se exigir extensão, use operação autorizada e consistente, sem N mutações concorrentes nem expor produtos de outra conta. Não perca elementos entre páginas.
- Corrija inconsistências de atualização: produtos carregados em páginas adicionais não podem duplicar nem permanecer desatualizados após edição, arquivamento, reordenação ou refresh.
- Antes do envio, mostrar checklist compacto do que falta: descrição, produtos válidos, imagens e campos exigidos pelas regras existentes. Contatos opcionais não devem bloquear indevidamente. Dar mensagem específica para cada pendência.
- Explique aprovação, contrato, expiração e publicação em linguagem simples, sem alterá-los. Exibir alteração pendente de revisão e manter a versão aprovada válida conforme as invariantes atuais.

### Limites e estados vazios

`OwnerStorefrontView` atualmente desabilita o botão se loading ou ausência de maxStorefronts. Distinga carregando, limites não configurados, limite atingido, erro e criação disponível. Não mande tocar em um botão desabilitado.

Exiba quantidade usada / limite quando conhecida, com contagem autorizada e precisa (não confunda itens da primeira página com total). Respeite a semântica de contagem existente, inclusive arquivados se o backend os contabiliza. Não altere os limites em produção nem burle a RPC para permitir criação.

## 6. Superadmin — revisão e configurações mais simples

- Faça uma revisão da navegação comercial criada no PR #158 e da área de profissionais/estabelecimentos. Preserve a Central de Aprovações e a separação entre publicidade, financeiro e direito comercial.
- Facilite o acesso aos ajustes de limites de profissionais, estabelecimentos, vitrines e produtos por vitrine, a partir de uma área de configurações comerciais simples ou atalhos claros. Mantenha os limites semânticos separados e as RPCs atuais; não duplique editores de preço ou autorização. Não altere tarifas, limites ou vendas em produção automaticamente.
- Exiba limites vigentes, mensagens de “não configurado” ou bloqueio, ação de configuração e feedback de atualização. Corrija formulário numérico (type/inputMode/autocomplete apropriados, nomes de campos e validação real) e o preenchimento indevido de e-mail observado. Não desabilite gerenciadores de senha da reautenticação.
- Uma única prévia visual reutilizada pelo admin, sem contatos brutos ou valores em centavos.
- Revisar cadastro: mostrar campos modificados, identificação, imagem, contatos claros e status editorial separado do status comercial com validade e período. Exibir as decisões disponíveis com nomes objetivos; “Revisar cadastro” em vez de um botão genérico de moderação, sem perder decisões existentes de suspender, reprovar, arquivar e devolver a rascunho quando permitidas.
- Preserve auditoria, justificativas onde exigidas, hCaptcha, reautenticação, permissões/roles, proteção de revision e operações administrativas já autorizadas.
- Não recrie toda a Central Comercial nem altere a organização financeira consolidada. Priorize melhorias que realmente eliminem confusão.

## 7. Desempenho, PWA e segurança

- Reutilize estilo e componentes atuais. Nenhuma dependência pesada de UI, biblioteca de carrinho, fonte remota ou novo serviço sem justificativa.
- Carregue sob demanda as imagens e seções longas, com dimensões reservadas e fallback; evite RPCs por produto para dados já disponíveis no payload, consultas duplicadas ou carregamento antecipado de todos os detalhes. Sem polling desnecessário. Respeite o orçamento de bundle.
- O catálogo público deve permanecer rápido, SSR/SEO preservados, com paginação e mídia elegível. Contatos e logo aprovados devem vir no mesmo payload, não N+1.
- Links internos preservam navegação, voltar e contexto PWA; não abrir abas externas para navegar entre páginas internas sem necessidade. Links externos devem continuar funcionando no navegador e PWA instalado.
- Compartilhar link canônico da vitrine publicada: Web Share API se disponível, fallback copiar link, sempre por gesto real do usuário. Não divulgar links de prévias privadas.
- Sem adicionar cache que mantenha conteúdo comercial expirado, mídia removida ou dados de outra conta disponíveis. Preservar segregação de sessão, isolamento proprietário/admin, RLS/grants, revogação, regras de entrega e publicação.
- Não introduzir pagamento por produto, cobrança automática, mudança no EvoCash, alteração de direitos contratuais, desconto ou novo sistema comercial.

## 8. Testes obrigatórios e prevenção de regressões no CI

Antes de qualquer push, rode os testes direcionados sobre código real, não apenas fixtures que simulam sucesso. Aproveite a cobertura existente. Atualize fixtures/esbuild mocks apenas onde necessário e não stubbe o componente cuja funcionalidade está sendo validada.

### 8.1 Modais e acessibilidade

Atualize o smoke de vitrines e os smokes relevantes para montar a estrutura real do app, incluindo cabeçalho, navegação inferior e estilos de camadas quando aplicáveis.

Valide o X, Cancelar/Salvar, foco, Escape, backdrop, rolagem, tabulação e acessibilidade por bounding boxes e hit-test (não apenas existência do texto). Verifique que o cabeçalho não recobre botões; fundo não responde ao toque; diálogos empilhados, hCaptcha e reautenticação permanecem funcionais.

Matriz enxuta e representativa: 320x568, 360/390x800, 768x1024, 1366x768 e 1440x900, temas claro/escuro, orientação horizontal e viewport curta. Inclua zoom/texto aumentado (quando viável), teclado/VisualViewport e cenário PWA standalone/safe-area, com simulação ou dispositivo real quando disponível. Não declare teste de teclado/dispositivo real se só houve simulação. Gere screenshots em casos-chave e avalie visualmente cortes e espaçamento.

### 8.2 Vitrine e contatos

- Criar, editar, logo/upload, adicionar múltiplos produtos, salvar e adicionar outro, editar imagem, arquivar/reordenar, revisar e enviar.
- Limites ausentes/atingidos/configurados, erro, recuperação, status distintos e ausência de botões inúteis.
- Campos opcionais de redes sociais, normalização, edição independente, legado, zero/null de preço e links inválidos.
- Prévia proprietário/admin e visual público usam mesmos dados de apresentação, logo, preço correto, contatos formatados e cards responsivos; teste da página SSR, catálogo público, links, SEO e acessibilidade.
- Contatos e produtos de rascunho não aparecem no catálogo público. Alterações aprovadas aparecem somente no momento permitido. Mídia e página indisponíveis após expiração/suspensão conforme regras vigentes.
- Testes de autorização, conta A/B, editor/admin, revisão concorrente, idempotência e compatibilidade das RPCs; preservar as suítes pgTAP e segurança existentes. Se houver migration, teste sequência completa em banco descartável e preserve snapshots legados.
- Fluxo financeiro/comercial existente: aprovar é gratuito, contratar continua exigindo confirmação válida e condições atuais. Nenhuma cobrança ao salvar rascunho.

### 8.3 Pré-push econômico

- Leia `docs/ci/ESTRATEGIA_CI_ECONOMICO.md` e execute o procedimento de validação local existente, incluindo gate de migrations, lint, testes direcionados, build e budget; quando o escopo exige, rode o gate local completo (por exemplo, `npm run validate:local` se for o comando atual).
- Execute os smokes afetados com as condições reais de Playwright/Chromium usadas pelo CI, incluindo vitrines, navegação comercial e demais áreas de modais alteradas.
- Se houver SQL, rode pgTAP dos cenários novos e regressões locais relevantes; migrations em ordem contra ambiente descartável. Preserve testes de concorrência. Nunca usar banco de produção para testes.
- Confira espaço e portas do Docker antes de iniciar o stack. Não use `docker system prune -af --volumes` de forma indiscriminada, nem apague dados de outros projetos. Em conflito da porta 54322, diagnostique a origem; não altere regras ou código sem evidência.
- Registre logs de pageerror/console imediatamente, incluindo rótulo do cenário, para não mascarar exceções de JS atrás de timeout genérico. Não repita pushes para descobrir falhas nem aumente timeout apenas para esconder problema.
- Se algum teste local necessário estiver bloqueado pela infraestrutura, explique a limitação e use uma alternativa equivalente segura; não declare aprovação fictícia.
- Mantenha jobs paralelos, checks obrigatórios, agregadores, proteção de main e regras de segurança. Não retire testes nem altere workflow para forçar sucesso.

## 9. Implementação e entrega

1. Atualize `main`, confirme árvore limpa, revise arquivos e componentes envolvidos; crie uma branch de feature. Preserve trabalho existente.
2. Implemente por etapas internas: base de modais; contatos/modelo de apresentação; vitrine pública e prévias; gerenciamento; revisão superadmin e validações.
3. Use migrations novas aditivas apenas quando necessárias; não edite migrations já publicadas. Garanta que alterações de grants/RPC defaults/assinaturas e snapshots mantenham isolamento e compatibilidade.
4. Revise o diff completo, inclusive alterações fora do escopo, resíduos de testes, arquivos gerados e documentação. Não excluir prompts ou arquivos não relacionados, nem expor segredos.
5. Após validar, faça um único push coerente e abra **um PR para main**, sem fracionamento artificial. Use os checks exigidos no SHA final. Se ocorrer problema de infraestrutura confirmado, aguarde a execução terminar e reexecute somente os jobs reprovados quando possível, sem novo commit apenas para disparar CI. Corrija falhas reais do código antes de outro push.
6. Autorize o merge e a publicação conforme o procedimento do projeto e a autorização do proprietário; não faça merge com checks pendentes. Coordene a aplicação das migrations de produção antes de expor frontend dependente delas, sem redefinir ou limpar produção.
7. Após aprovação, confirme o commit em main, o deploy de produção da Vercel (não apenas Preview), as migrations efetivamente aplicadas no Supabase e a disponibilidade da rota pública. Informe bloqueios de credenciais/permissões sem pedir tokens em chat. Sincronize main local por fast-forward e limpe somente branches comprovadamente mergeadas, preservando trabalho não integrado.

## 10. Critérios de aceite

A entrega só é considerada concluída quando:

- Modais afetados não ficam encobertos e título, X e ações permanecem utilizáveis nos tamanhos testados, sem prejudicar fluxo de autorização.
- A vitrine possui identidade profissional minimalista, cards responsivos, preços e logotipo, contato comercial principal e Instagram/Facebook/website/e-mail quando informados.
- Prévia privada realmente representa a futura página pública, sem vazar dados de rascunho.
- Um proprietário consegue criar uma vitrine, inserir dados, contatos e produtos, revisar prévia, enviar para aprovação e contratar sem confusão ou navegação desnecessária.
- Estados indisponíveis têm mensagens claras, e campos numéricos não recebem e-mail por preenchimento indevido.
- Superadmin entende os limites, as diferenças de revisão e publicação e as mudanças do conteúdo, sem JSON bruto.
- O layout mobile/PWA e o tema escuro/claro estão consistentes e o fluxo de contratação, segurança, SEO e performance atuais foi preservado.
- Os checks locais relevantes e todos os obrigatórios no PR passam; toda limitação é explicitada.

Relatório final curto: o que mudou (funcional e visual), principais arquivos/migrations, evidências dos testes, screenshots mobile e desktop de pontos principais, URL do PR, SHA, estado da publicação e pendências reais. Não repita análises que não sejam necessárias à execução.
