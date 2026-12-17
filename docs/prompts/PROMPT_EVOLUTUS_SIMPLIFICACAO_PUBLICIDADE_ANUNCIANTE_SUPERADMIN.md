# Evolutus — Simplificação completa da publicidade (anunciante e superadmin)

## Missão

Implemente uma reestruturação de UX e performance do fluxo de publicidade do Evolutus, para que criar, publicar, acompanhar e administrar anúncios seja simples, rápido e visualmente consistente.

O foco é reduzir etapas, decisões e telas redundantes. **Não reconstrua o motor comercial/financeiro, não elimine regras de negócio e não desfaça as funcionalidades já entregues.** Reaproveite componentes, serviços, RPCs, permissões, testes e padrões existentes. Faça alterações de backend apenas quando forem indispensáveis à simplificação, segurança ou performance.

Trabalhe sobre a `main` atualizada. A análise anterior considerou os PRs #156 (editor de imagens, histórico, validação de destino e estorno) e #157 (CI dividido em jobs independentes) já integrados. Confira o estado real da branch antes de editar; não assuma que um ZIP antigo é a versão atual.

## 1. Diagnóstico dirigido e escopo

Inspecione as rotas e dependências do fluxo existente, especialmente:

- `src/pages/MyAds.jsx`, `src/components/AdvertisingCentral.jsx`;
- `src/components/advertising/CreateAdWizard.jsx`, `AdStatusCard.jsx`, `AdManagePage.jsx`, `AdImageEditor.jsx`, `AdChangesTimeline.jsx`, `AdvertisingCreativePreview.jsx`;
- `src/pages/AdminSponsoredAds.jsx`, `src/components/AdvertisingAdmin.jsx`, `InstitutionalAdForm.jsx`, `ApprovalsQueue.jsx`, `CommercialEngineAdmin.jsx`, `CommercialOverview.jsx`;
- `src/features/adMetrics/`, `src/components/CommercialLeasePurchase.jsx`, `CommercialTermsAcceptance.jsx`, `CommercialOrderHistory.jsx`;
- `src/services/advertisingService.js`, `commercialService.js`, `institutionalAdsService.js`;
- `src/utils/advertisingStatus.js`, `placementLabels.js`, `commercial.js`, rotas e menus;
- migrations vigentes, políticas/RLS, RPCs e testes associados a publicidade, contratação, mídia, permissões e métricas.

Problemas observados na análise: cadastro inicial separado; criação em três etapas; escolha de duração e custo exibida tarde; contratação exige novo preenchimento/revisão; 13 estados técnicos expostos em filtros; ações principais e “Gerenciar” frequentemente redundantes; anúncios institucionais e contratados em áreas distintas; configuração de espaços e preços distribuída; busca de anúncio por ID percorrendo páginas; resumo da lista pode ficar desatualizado após mutações; troca de aba via URL deve acompanhar o estado real do componente.

Valide essas ocorrências no código atualizado e **avance para a execução**, sem transformar o diagnóstico em uma investigação interminável.

## 2. Experiência do profissional/anunciante — “Meus anúncios”

### 2.1 Tela principal

Mantenha a rota existente `/meus-anuncios` e preserve links profundos e permissões. Organize a página com:

- Cabeçalho enxuto, título “Meus anúncios” e CTA primário “Criar anúncio”.
- Resumo compacto de **Ativos**, **Em análise** e **Pendências**, com números provenientes do backend e definições coerentes com o filtro.
- Filtros visuais: **Todos**, **Ativos**, **Pendentes**, **Encerrados**. Pendentes deve permitir distinguir em análise, precisa de correção, rascunho, pronto para publicar e demais casos que exigem ação/atenção. Acessar outros estados por filtro complementar apenas se necessário.
- Lista paginada de cards compactos, com título do anúncio, espaço, estado real, período restante quando contratado e uma única ação principal contextual. Se a ação principal abre o gerenciamento, não renderize um segundo botão redundante.
- Detalhe por clique no card ou ação acessível, com histórico, edição, contratação, pausa/retomada, renovação, resultados e demais recursos conforme permissão e estado.
- Estado vazio com CTA direto, feedback claro e opção de tentar novamente em caso de erro. Não confunda erro de consulta com ausência de anúncios.
- Resultados na aba existente ou no detalhe, com período e campanha selecionados corretamente. Sincronize navegação e URL, inclusive voltar/avançar, refresh e deep links.

### 2.2 Identidade do anunciante sem burocracia

- Se existir exatamente uma conta acessível, selecione-a automaticamente quando adequado.
- Se não existir conta, integre a definição do nome do anunciante à primeira criação, preencha uma sugestão com dados já autorizados do perfil/negócio quando existir e permita editar antes de confirmar.
- Crie a conta apenas mediante ação explícita de criação/confirmação; não crie contas ao abrir a página nem duplique contas por retry ou multiaba.
- Se houver mais de uma, disponibilize seletor compacto de conta/negócio. Ofereça gestão das contas em ação secundária, preservando membros, vinculações e permissões existentes.
- Preserve a distinção entre quem pode gerenciar, pagar e apenas visualizar resultados. Não assuma que todo profissional pode contratar nem use credenciais de outra conta.
- Em mudanças de conta, isole cache, rascunhos, resultados e ações pendentes.

## 3. Criar anúncio em somente duas etapas

### Etapa 1 — Onde e por quanto tempo anunciar?

Apresente os espaços realmente disponíveis, com nomes humanos e explicações curtas:

- Página inicial;
- Progresso;
- Banner da comunidade;
- Feed da comunidade;
- Outros espaços/pacotes somente se efetivamente habilitados e suportados pelas regras atuais.

Para cada espaço, mostre formato real, prévia representativa quando útil, valor vigente em EvoCash/dia, duração permitida e disponibilidade de contratação quando fornecida pelo servidor. Não invente alcance, capacidade livre, preços ou resultados.

Após a escolha, solicite contexto/comunidade somente quando necessário. Liste apenas comunidades autorizadas. Um posicionamento que não admite imagem ou descrição não deve mostrar esses campos.

Escolha a duração em dias utilizando o mínimo/máximo reais da oferta. Ofereça sugestões rápidas (por exemplo, 7, 15 e 30 dias) somente se dentro da faixa válida; permita uma duração personalizada. Exiba desde já o total **estimado**, calculado a partir da tarifa vigente e dos dias escolhidos, sem arredondamento incorreto. Se a tarifa não estiver disponível, mostre isso claramente e siga a política atual de envio para análise e de indisponibilidade de vendas. Não exiba zero como se fosse um valor válido.

CTA: **Continuar**. Antes do primeiro save no servidor, permita voltar e alterar livremente espaço, contexto e duração.

### Etapa 2 — Monte seu anúncio

Exiba apenas campos suportados pelo formato selecionado:

- Título;
- Link de destino, com rótulo simples e validação HTTPS segura;
- Descrição (quando suportada);
- Imagem opcional, quando suportada, reutilizando `AdImageEditor` e os padrões existentes de recorte/compressão;
- Prévia fiel à exibição real usando `AdvertisingCreativePreview`.

Markdown: mantenha compatibilidade e sanitização, mas esconda a complexidade para quem só quer escrever um texto. Ferramentas de formatação devem ser discretas. Não force o uso de Markdown.

O resumo compacto deve mostrar espaço, duração, valor estimado e a condição “Enviar para aprovação é gratuito. A cobrança só acontece após a aprovação e sua confirmação”. Permita retornar à etapa anterior sem perder conteúdo.

CTA único: **Enviar para aprovação**.

- Preserve salvamento/restauração de rascunhos por usuário, conta e campanha; deixe claro quando a imagem local precisa ser selecionada novamente.
- Coordene criação do rascunho, upload, edição e submissão de forma idempotente. Reutilize as chaves/revisões existentes; não crie rascunhos ao simples acesso à página e não cobre no envio.
- Se o posicionamento de um rascunho já persistido for imutável pelas RPCs atuais, não simule alteração. Explique a restrição no lugar correto, permitindo recomeçar explicitamente sem alterar contrato nem apagar registros úteis. Não crie campanha duplicada silenciosamente.
- Preserve validação do arquivo, retenção/limpeza segura de uploads não vinculados, fallback de decodificação do PR #156 e tratamento de erro recuperável. Não deixe mídia órfã ou descarte a mídia vigente de uma campanha aprovada.
- Bloqueie envio duplo, mostre progresso somente durante a operação e retorne à lista/detalhe com estado atualizado ao concluir.

## 4. Aprovação, publicação e contratação

O fluxo deve ser compreensível:

**Criar → Em análise → Aprovado → Confirmar publicação → Ativo.**

- Após o envio, apresente confirmação e status “Em análise”.
- Se reprovado, mostre motivo e ação “Corrigir anúncio”; mantenha conteúdo e permita reenvio.
- Se aprovado e ainda não contratado, destaque “Publicar anúncio”.
- Ao tocar em publicar, abra uma revisão de contratação enxuta com duração previamente selecionada, possibilidade de ajuste dentro dos limites vigentes, valor atualizado pelo servidor, saldo, período previsto, termos aplicáveis e botão de confirmação.
- A duração escolhida na criação é preferência, não reserva, direito de publicação ou preço garantido. Gere/revalide a cotação oficial e destaque qualquer mudança de preço/disponibilidade antes de confirmar.
- Não repita preenchimentos desnecessários. Não substitua `quoteCommercialOrder`, `confirmCommercialOrderWithTerms` ou a lógica oficial por débito no frontend.
- Exija aceite válido e explícito, confirmação do usuário, autorização e saldo. Se faltar saldo, ofereça recarga de EvoCash e retorno, mantendo o contexto; confira nova cotação quando necessário.
- Após confirmação efetivada pelo servidor, atualize o saldo, anúncio, resumo e histórico relevantes. Não afirme publicação efetiva antes do retorno oficial; se programado, pausado ou bloqueado, mostre essa situação.
- Não implemente pré-cobrança, renovação automática ou aprovação automática como parte desta mudança.
- Preserve contratados existentes, vencimentos, estornos/reembolsos, preços versionados, idempotência, capacidade e concorrência. Nova revisão editorial não deve interromper material já aprovado e elegível quando a regra vigente determinar sua continuidade.

## 5. Gerenciamento simplificado

Mantenha os estados internos e derive a apresentação de uma fonte única de verdade (`deriveAdStatus`/servidor). Agrupe os estados para navegação sem reescrever o significado financeiro/editorial.

| Estado real | Rótulo claro / ação principal |
|---|---|
| Rascunho | Continuar edição |
| Enviado para análise | Em análise — acompanhar |
| Reprovado | Precisa de correção — corrigir |
| Aprovado sem contratação | Pronto para publicar — publicar |
| Contratado aguardando início | Programado — ver período |
| Em veiculação | Ativo — ver detalhes/resultados |
| Pausado pelo anunciante | Pausado — retomar se permitido |
| Exibição bloqueada | Exibição indisponível — explicar o motivo |
| Suspensão administrativa/limite de pausas/legada | Suspenso — motivo específico e ação permitida |
| Encerrado/arquivado | Encerrado/Arquivado — renovar somente quando elegível |

No detalhe:

- Cabeçalho com status e CTA contextual; prévia e dados essenciais; período e preço/contratação quando relevantes.
- Resultados resumidos por campanha com métricas autênticas; impressões e cliques não significam usuários únicos; CTR derivado com denominador válido. Não use números fictícios.
- Histórico editorial, operações e histórico financeiro sob demanda, preservando `AdChangesTimeline` e estornos.
- Ações secundárias em menu ou área discreta; não esconda ações essenciais.
- Pausar, retomar, suspender, arquivar e renovar devem continuar obedecendo servidor, regras vigentes de limite de pausas e período contratado. Antes de pausar, explique a consequência real (inclusive contagem dos dias durante a pausa quando aplicável). Nunca trate pausa de usuário e suspensão do Evolutus como iguais.
- Evite ações destrutivas em campanhas com histórico; siga a política existente de arquivamento e exclusão conforme elegibilidade.

## 6. Superadmin — central de publicidade

Preserve a Central comercial e a fila geral de Aprovações já existentes. Reorganize Publicidade em três áreas visíveis: **Anúncios**, **Espaços e preços**, **Resultados**. Evite abas dentro de abas, telas repetidas e navegação horizontal excessiva.

### 6.1 Anúncios

Unifique visualmente a gestão dos anúncios contratados pelos usuários e dos institucionais, sem fundir tabelas, direitos, preços ou regras distintas.

- Lista com busca, paginação e filtros por tipo (Todos, Usuários, Institucionais), situação e espaço; ações contextuais; carregamento de detalhe sob demanda.
- Exiba título, anunciante/marca, tipo, estado, período quando aplicável, posicionamento e próximo passo.
- Destaque pendências de aprovação com contador oficial e acesso à fila central existente já filtrada para anúncios. Não duplique a fila, decisões, histórico ou quantidade de pendências.
- Revisão com prévia real, link, conteúdo, anunciante, espaço e dados necessários. Ofereça aprovação ou reprovação com justificativa, reautenticação e CAPTCHA quando exigidos. Use códigos e verificações oficiais existentes.
- Após decisão bem-sucedida, atualize somente a solicitação, contadores e listas afetadas, sem perder filtro/scroll. Em conflito de revisão, recarregue o estado atual; não repita ações sobre revisão obsoleta.
- Criação de anúncio institucional deve ser uma ação clara e distinta (por exemplo, “Novo institucional”), reutilizando prévia e campos relevantes. Preserve posicionamentos autorizados, agendamento/expiração, CTA, mídia, ativação e regras atuais. Não exiba contratação em EvoCash para institucional se não houver essa regra.
- Contas de anunciantes: mantenha acesso por ação secundária “Gerenciar anunciantes”, incluindo gestão de membros, permissões e ativação; não elimine capacidades administrativas.
- Suspensão, liberação e operações sensíveis via detalhes/ações, com justificativa e autenticação existentes. Histórico operacional sob demanda.

### 6.2 Espaços e preços

Centralize a apresentação das configurações publicitárias por posicionamento/oferta. Reaproveite as funções de inventário e do motor comercial: um único lugar de edição visual, sem criar uma segunda fonte de preço ou duplicar comandos.

Cada card deve mostrar:

- Nome/descrição do espaço (Página inicial, Progresso, Banner de comunidade, Feed de comunidade e outros configurados pelo servidor).
- Tarifa vigente em EvoCash/dia, mínimo e máximo de dias e eventual preço futuro agendado.
- Capacidade configurada e quantidade de contratos vigentes conforme a granularidade real (global ou por contexto). Não use “vagas livres” se esse número não estiver comprovado; não confunda limite de anúncios simultâneos com limite de exibição/rodízio.
- Aceitar novas contratações (estado do espaço e, se diferente, estado da oferta comercial).
- Permitir exibição de contratos vigentes.
- Uma ação “Editar configurações”, com separação clara de preço e disponibilidade no formulário. Configurações avançadas somente quando necessárias.

Preço e disponibilidade têm domínios distintos. Mantenha os gates independentes no backend e mostre disponibilidade efetiva quando depender de mais de um. Não faça um toggle de vendas alterar exibição, liberar contratos ou modificar outros serviços silenciosamente. Reduzir capacidade não deve cancelar contratos já firmados. Desligar entrega deve explicitar o impacto e persistir auditoria.

Preserve vigência, versionamento e histórico dos preços, revisão otimista, justificativas, confirmação, reautenticação e CAPTCHA nas operações exigidas. Se editar vários campos na mesma interface exigir múltiplas operações, deixe claro quais serão aplicadas, trate sucesso parcial e recarregue valores oficiais; não simule atomicidade. Só introduza RPC transacional combinada se necessária e validada com os mesmos controles de segurança.

Mantenha pacote global/posicionamentos, permissões específicas e configurações raras como avançadas; não os exclua sem análise de dependências. O Financeiro continua responsável por compras, pedidos, estornos, histórico e demais serviços comerciais. Evite duas interfaces de edição publicitária conflitantes; preserve acesso às operações financeiras e links antigos com redirecionamento/alias correto.

### 6.3 Resultados

Reutilize o módulo de métricas existente. Apresente totais de impressões, cliques e CTR no período, comparação por espaço/campanha e filtros necessários. Não carregue gráficos ou dados pesados ao abrir Anúncios ou Espaços e preços. Distinga resultados de anúncios institucionais e usuários e preserve relatórios/exportações e permissões.

## 7. Design e acessibilidade

- Mantenha a identidade visual do Evolutus, componentes e tokens de tema já existentes; não adicione uma segunda biblioteca visual.
- Mobile first: uma coluna no celular e grade/tabela compacta no desktop quando útil. Cards de leitura rápida, hierarquia clara, rótulos curtos, espaçamento consistente (preferencialmente tokens equivalentes a 8/16/24 px), sem bordas/sombras excessivas ou títulos repetidos.
- Status com texto e cor sem depender exclusivamente de cor: verde para ativo/sucesso, destaque neutro/âmbar para espera, vermelho para erro/suspensão, neutro para encerrado.
- Um CTA primário por contexto; área de ações previsível, botões de voltar lógicos; se rodapé fixo no wizard, não obstruir o conteúdo, teclado ou safe area.
- Prévia do anúncio na criação deve reproduzir seu formato real, e não inventar campos que não serão veiculados.
- Estados de carregamento compactos, placeholders/skeletons somente onde necessários, mensagens úteis e retry; sem flash de dados de outra conta.
- Teste larguras de celular de 360 px, 390 px e 768 px, desktop e temas claro/escuro. Garanta foco visível, labels, navegação por teclado, contraste, sem rolagem horizontal ou botões sobrepostos. Respeite áreas de toque de aproximadamente 44 px.

## 8. Performance e consistência

- Evite requisições repetidas ao trocar abas/gerenciar campanha e N+1 por card. Avalie leitura inicial consolidada ou cache com chaves por usuário/conta/filtro reaproveitando mecanismos existentes.
- Substitua a busca sequencial paginada por ID em `AdvertisingCentral` por consulta direta e autorizada quando não houver API adequada. Caso crie RPC, use RLS/checagem de permissão equivalente, campos mínimos e testes de isolamento.
- Se o backend disponibilizar filtros agrupados/contadores oficiais, use-os; se precisar adaptar a consulta, preserve paginação estável, regras de acesso e correspondência entre contadores e filtros. Não conte somente itens da página atual como se fossem totais globais.
- Atualize/invalide apenas lista, detalhe, contadores, tarifa ou saldo afetados por uma mutação. Não recarregue tudo por padrão. Garanta ausência de corridas ao trocar contas/filtros durante requisições.
- Carregue métricas, gráficos, histórico, editor de imagem e configurações avançadas sob demanda. Preserve budgets, PWA/offline e isolamento de telemetria do PR #156. Não aumente significativamente o bundle inicial.
- Use miniaturas/crop adequados e não baixe imagem grande para listagem; libere object URLs e uploads temporários conforme as regras existentes.
- Meça a quantidade de chamadas e tamanho de bundle nas áreas alteradas antes/depois quando possível; não invente números.

## 9. Segurança, dados e compatibilidade

Mantenha intactos os controles de autorização no servidor, RLS, escopo por conta e comunidade, roles de anunciante, superadmin, reautenticação, CAPTCHA conforme política, sanitização Markdown, validação de URLs e imagens, segredos, idempotência, controle de revisão e auditoria.

Não confie em cálculo, status, permissões ou filtros do cliente como fonte de autorização. Não exponha informações de outro anunciante. Não reescreva migrations históricas nem altere o ledger/cotações/RPCs financeiros sem necessidade comprovada. Mudanças de schema devem ser adicionadas em migrations incrementais de versões únicas, com testes e compatibilidade.

Preserve: anúncios e contratos existentes, permissões e membros, ordenação/paginação, históricos, saldo, estornos, limites, rodízio, formatos e superfície de entrega, bloqueios, pausa e renovação. Não amplie espaços institucionalmente permitidos nem habilite vendas/exibição por conta própria. Remova apenas telas, código e consultas comprovadamente redundantes, mantendo aliases e rotas históricas válidos.

## 10. Execução e validação eficiente

1. Atualize a `main` local por fast-forward e crie branch temporária. Identifique mudanças recentes e não sobrescreva trabalhos existentes.
2. Implemente o fluxo de criação e gestão do anunciante e o painel administrativo, reaproveitando a lógica comercial. Divida componentes complexos em unidades testáveis e coesas; não introduza abstrações genéricas desnecessárias.
3. Ajuste serviços, consultas e migrations somente se necessários. Não aplique mudanças críticas em produção durante desenvolvimento.
4. Faça a revisão funcional e visual em ambiente local isolado com dados sintéticos, sem expor credenciais nem realizar compras reais.
5. Execute os testes locais afetados antes de qualquer push; use os scripts já existentes e o CI atual do PR #157. Inclua os casos abaixo e as verificações de lint/build/budget aplicáveis.
6. Faça push consolidado quando a validação local estiver pronta. Evite usar GitHub Actions como mecanismo iterativo para descobrir erros de compilação, mocks ou seletores.
7. Se o CI reprovar, analise logs, reproduza e corrija a causa. Reexecute apenas jobs falhos para falha transitória no mesmo SHA; alterações de código devem ser validadas no novo commit conforme o plano oficial. Não skippe testes obrigatórios, não mascare falhas, não altere `finance-quality` para facilitar aprovação.

### Critérios mínimos de aceite (testes)

- Primeira criação com conta nova, conta única e múltiplas contas, com permissões diferentes e isolamento.
- Criação em duas etapas em todos os formatos elegíveis, edição/retorno com rascunho salvo, imagem válida/inválida, recorte real, substituição/limpeza segura, envio duplo e falha de rede. Sem regressão da cobertura de imagem do PR #156.
- Duração mínima/máxima e sugestões válidas, preço ausente/alterado, simulação vs. cotação real, aprovação sem cobrança, publicação com saldo insuficiente/adequado, aceite de termos, cotação vencida e retry idempotente.
- Aprovação, reprovação, correção, revisão de campanha ativa, estado programado/ativo/bloqueado, pausa/limite de pausas, retomada, renovação e arquivamento conforme elegibilidade.
- Correspondência entre listas, filtros, contadores e estado, paginação, link direto do anúncio, resultados/retorno pela URL e troca de conta durante chamada.
- Superadmin: gestão institucional/usuários, aprovação na fila única, preço por espaço, vigência, gates independentes, capacidade e impacto em contratos, permissões, reautenticação, auditoria e conflito de versões.
- Não regressão do motor financeiro, vitrines, impulsionamentos, anúncios existentes, offline e telemetria; smoke de navegação/temas/layout.
- Novas RPCs/migrations, se houver, devem ter testes de isolamento/concorrência e regressão funcional; prove que acessos indevidos e cobranças duplicadas são recusados.

## 11. Entrega e publicação

Abra PR para a `main` com resumo objetivo; preserve proteção e checks existentes. Prefira alterações coesas, sem misturar refatorações não relacionadas. Se for necessário separar backend e frontend por risco, mantenha compatibilidade entre releases e dependências ordenadas; não faça múltiplos PRs artificiais.

Após os checks obrigatórios aprovados e com autorização disponível para finalizar:

- Integre pelo fluxo protegido, sem force push ou bypass;
- Confira o projeto Supabase correto, histórico remoto e dry-run das migrations; aplique somente as migrations pendentes e publique somente Edge Functions realmente alteradas/necessárias, quando autorizado. Se não houver mudança de backend, não faça deploy do banco sem necessidade;
- Confira se a Vercel publicou o SHA efetivamente integrado na `main`, usando o mecanismo de release/manifesto oficial do projeto; sem redeploy desnecessário;
- Remova branch temporária somente após integração comprovada e preserve a `main` sincronizada. Se faltar credencial ou aprovação, informe o comando/ação exata necessária, sem adivinhar senhas nem solicitar tokens no chat.

Retorne somente um relatório final objetivo: fluxos simplificados, funcionalidades preservadas, arquivos/migrations relevantes, evidência dos testes, melhorias de performance comprovadas, PR/commit, situação da produção e pendências reais. Não prometa produção atualizada se isso não foi confirmado.

## Resultado esperado

Um usuário profissional consegue criar um anúncio em duas etapas sem entender termos técnicos, já sabendo o custo aproximado, e publicar depois da aprovação com confirmação transparente. O superadmin encontra anúncios, configurações e resultados em três áreas simples, sem configurações duplicadas e sem perda de controle financeiro ou administrativo. A experiência permanece rápida, acessível, responsiva, segura e consistente com o Evolutus.
