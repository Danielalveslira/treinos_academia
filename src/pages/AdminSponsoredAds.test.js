import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createRequire } from 'node:module'
import { build } from 'esbuild'

// Página Central comercial: seção Publicidade com abas Campanhas/Resultados. Dependências de dados são stubs;
// a aba Resultados é um stub que registra quando é montada (a leitura real só acontece dentro dela).
let directory
let mount

const STUBS = {
  useAdminSponsoredAds: `export function useAdminSponsoredAds() {
    return { ads: globalThis.__adminAdsOverride ?? [{ id: 'a1', title: 'Oferta', partnerName: 'Marca', communityIds: [], isGlobal: true, displayMode: ['banner'], expiresAt: null, deliveryStatus: 'delivering' }],
      loading: false, error: null, refresh() {}, add() {}, edit() {}, remove() {} } }`,
  useAdminCommunities: `export function useAdminCommunities() { return { communities: [{ id: 'c1', name: 'Com' }] } }`,
  useAuth: `export function useAuth() { return { user: { uid: 'admin-1' } } }`,
  useToast: `export function useToast() { return { toasts: [], showToast() {} } }`,
  useConfirmDelete: `export function useConfirmDelete() { return async () => true }`,
  InstitutionalAdForm: `import { createElement } from 'react'
    export function InstitutionalAdForm({ initialValue }) { return createElement('form', { 'data-testid': 'ad-form' }, initialValue ? 'editar' : 'novo') }`,
  ErrorState: `export function ErrorState() { return null }`,
  ToastFlash: `export function ToastFlash() { return null }`,
  RowActionsMenu: `export function RowActionsMenu() { return null }`,
  // AdminNav usa ActionMenu/Portal do Primer (precisa de document.createElement real,
  // ver o shim em AdminAccounts.test.js) -- fora de escopo aqui, mesmo tratamento de
  // RowActionsMenu. Cobertura própria em AdminNav.test.js e AdminAccounts.test.js.
  AdminNav: `export default function AdminNav() { return null }`,
  AdMetricsTab: `import { useEffect, createElement } from 'react'
    export default function AdMetricsTab({ userId, ads, initialFilters }) {
      useEffect(() => { globalThis.__metricsMounts = (globalThis.__metricsMounts || 0) + 1 }, [])
      return createElement('div', { 'data-testid': 'metrics-tab' },
        'métricas de ' + userId + ' / ' + ads.length + ' campanhas',
        initialFilters ? ' / filtros:' + JSON.stringify(initialFilters) : '')
    }`,
  ApprovalsQueue: `import { createElement } from 'react'
    export default function ApprovalsQueue() { return createElement('div', { 'data-testid': 'approvals-queue' }, 'Fila de aprovações (real)') }`,
  CommercialOverview: `import { createElement } from 'react'
    export default function CommercialOverview() { return createElement('div', { 'data-testid': 'commercial-overview' }, 'Visão geral comercial') }`,
  // PR1: as 4 áreas abrem o conteúdo real na primeira renderização, sem cartão
  // "Abrir" intermediário -- estes stubs só provam que o componente real monta.
  CommercialAdmin: `import { createElement } from 'react'
    export default function CommercialAdmin() { return createElement('div', { 'data-testid': 'commercial-admin' }, 'Vitrines e parceiros (CommercialAdmin real)') }`,
  CommercialEngineAdmin: `import { createElement } from 'react'
    export default function CommercialEngineAdmin() { return createElement('div', { 'data-testid': 'commercial-engine-admin' }, 'Preços e contratações (motor real)') }`,
  AdvertisingAdmin: `import { createElement } from 'react'
    export default function AdvertisingAdmin() { return createElement('div', { 'data-testid': 'advertising-admin' }, 'Canais de publicidade (real)') }`,
  SupplierInfoGateAdmin: `import { createElement } from 'react'
    export default function SupplierInfoGateAdmin() { return createElement('div', { 'data-testid': 'supplier-info-gate-admin' }, 'Avançado: identificação do fornecedor (real)') }`,
  AdvertiserAdmin: `import { createElement } from 'react'
    export default function AdvertiserAdmin() { return createElement('div', { 'data-testid': 'advertiser-admin' }, 'Anunciantes (real)') }`,
  CommercialCampaignsPanel: `import { createElement } from 'react'
    export default function CommercialCampaignsPanel() { return createElement('div', { 'data-testid': 'commercial-campaigns-panel' }, 'Anúncios de usuários (real)') }`,
}

before(async () => {
  directory = await mkdtemp(join(tmpdir(), 'admin-ads-page-'))
  const outfile = join(directory, 'page.cjs')
  const root = new URL('../../', import.meta.url).pathname
  await build({
    stdin: {
      contents: `
        import React from 'react'
        import TestRenderer, { act } from 'react-test-renderer'
        import { MemoryRouter } from 'react-router-dom'
        import { ThemeProvider, BaseStyles } from '@primer/react'
        import AdminSponsoredAds from './AdminSponsoredAds.jsx'
        const textOf = (n) => (typeof n === 'string' ? n : (n.children || []).map(textOf).join(''))
        export function mountPage(path = '/admin/parcerias') {
          globalThis.IS_REACT_ACT_ENVIRONMENT = false
          globalThis.__metricsMounts = 0
          global.window = global.window || {}
          global.window.matchMedia = global.window.matchMedia || (() => ({ matches: false, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} }))
          global.document = global.document || { addEventListener() {}, removeEventListener() {} }
          let renderer
          act(() => {
            renderer = TestRenderer.create(React.createElement(MemoryRouter, { initialEntries: [path] }, React.createElement(ThemeProvider, null, React.createElement(BaseStyles, null, React.createElement(React.Suspense, { fallback: 'carregando' }, React.createElement(AdminSponsoredAds))))))
          })
          const root = renderer.root
          return {
            text: () => textOf(renderer.toJSON()),
            hasNovo: () => root.findAll((n) => n.type === 'button' && textOf(n).trim() === 'Novo').length > 0,
            clickButton: (label) => {
              const item = root.findAll((n) => n.type === 'button' && textOf(n).trim() === label)[0]
              act(() => item.props.onClick())
            },
            tabs: () => root.findAll((n) => n.props && n.props['aria-current'] !== undefined || (n.props && n.props.onSelect && n.type === 'button')),
            selectTab: (label) => {
              const item = root.findAll((n) => typeof n.props.onSelect === 'function' && textOf(n).includes(label))[0]
              act(() => item.props.onSelect({ preventDefault() {} }))
            },
            // Botões de área usam onClick (não onSelect) e carregam aria-current -- simula o
            // clique real no nav principal, no mesmo componente montado (equivalente a navegar
            // sem recarregar a página, como o navegador faz ao avançar/voltar no histórico).
            selectArea: (label) => {
              const item = root.findAll((n) => typeof n.props.onClick === 'function' && textOf(n).trim() === label)[0]
              act(() => item.props.onClick())
            },
            wrapperHidden: (testid) => {
              const el = root.findAll((n) => n.props && n.props['data-testid'] === testid)[0]
              if (!el) return null
              let node = el
              while (node) { if (node.props && node.props.hidden !== undefined) return Boolean(node.props.hidden); node = node.parent }
              return false
            },
            mounts: () => globalThis.__metricsMounts,
            unmount: () => act(() => renderer.unmount()),
          }
        }
      `,
      resolveDir: new URL('.', import.meta.url).pathname,
      loader: 'jsx',
    },
    outfile,
    bundle: true,
    platform: 'node',
    format: 'cjs',
    logLevel: 'silent',
    jsx: 'automatic',
    loader: { '.js': 'jsx', '.css': 'empty' },
    define: { 'import.meta.env': '{}' },
    plugins: [
      {
        name: 'stubs',
        setup(b) {
          for (const name of Object.keys(STUBS)) {
            b.onResolve({ filter: new RegExp(`(^|/)${name}(\\\\.jsx?)?$`) }, () => ({
              path: name,
              namespace: 'stub',
            }))
          }
          b.onLoad({ filter: /.*/, namespace: 'stub' }, (args) => ({
            contents: STUBS[args.path],
            resolveDir: root,
            loader: 'jsx',
          }))
        },
      },
    ],
  })
  ;({ mountPage: mount } = createRequire(import.meta.url)(outfile))
})

after(async () => {
  if (directory) await rm(directory, { recursive: true, force: true })
})

const tick = () => new Promise((resolve) => setTimeout(resolve, 30))

test('abre na Visão geral sem montar campanhas nem métricas', async () => {
  const page = mount()
  await tick()
  assert.match(page.text(), /Central comercial/)
  assert.match(page.text(), /Visão geral comercial/)
  assert.match(page.text(), /Publicidade/)
  assert.doesNotMatch(page.text(), /Oferta/)
  assert.equal(page.hasNovo(), false)
  assert.equal(page.mounts(), 0, 'o módulo de métricas nem foi carregado')
  assert.equal(page.wrapperHidden('metrics-tab'), null)
  page.unmount()
})

test('link legado de Campanhas e aba Resultados preservam a navegação e o cache', async () => {
  const page = mount('/admin/parcerias?tab=campaigns')
  await tick()
  assert.match(page.text(), /Oferta/)
  assert.equal(page.hasNovo(), true)
  page.selectTab('Resultados')
  await tick()
  assert.equal(page.mounts(), 1)
  assert.match(page.text(), /métricas de admin-1 \/ 1 campanhas/)
  assert.equal(page.hasNovo(), false, '+ Novo só aparece em Campanhas')
  assert.equal(page.wrapperHidden('metrics-tab'), false)
  page.selectTab('Anúncios')
  await tick()
  assert.equal(page.hasNovo(), true)
  assert.equal(
    page.wrapperHidden('metrics-tab'),
    true,
    'aba de métricas fica escondida, mantendo estado e cache'
  )
  page.selectTab('Resultados')
  await tick()
  assert.equal(page.mounts(), 1, 'reabrir não monta de novo')
  page.unmount()
})

test('link de relatório abre Resultados diretamente sem montar a lista visual de campanhas', async () => {
  const page = mount('/admin/parcerias?report=metrics&adId=campanha-1')
  await tick()
  assert.equal(page.mounts(), 1)
  assert.equal(page.hasNovo(), false)
  assert.equal(page.wrapperHidden('metrics-tab'), false)
  page.unmount()
})

test('estados de entrega vêm do servidor e validade não ganha selo duplicado', async () => {
  globalThis.__adminAdsOverride = ['delivering', 'partial', 'paused', 'suspended', 'expired'].map(
    (deliveryStatus, index) => ({
      id: `ad-${index}`,
      title: `Anúncio ${index}`,
      partnerName: 'Marca',
      placements: [],
      deliveryStatus,
      active: index < 3,
      expiresAt: deliveryStatus === 'expired' ? '2020-01-01T00:00:00Z' : null,
    })
  )
  const page = mount('/admin/parcerias?tab=campaigns')
  await tick()
  for (const label of [
    'Em exibição',
    'Exibição parcial',
    'Exibição pausada',
    'Suspenso',
    'Expirado',
  ]) {
    assert.match(page.text(), new RegExp(label))
  }
  assert.equal((page.text().match(/Expirado/g) || []).length, 1)
  page.unmount()
  delete globalThis.__adminAdsOverride
})

test('lista vazia oferece um único caminho de criação', async () => {
  globalThis.__adminAdsOverride = []
  const page = mount('/admin/parcerias?tab=campaigns')
  await tick()
  assert.equal(page.hasNovo(), false)
  assert.match(page.text(), /Criar anúncio/)
  page.unmount()
  delete globalThis.__adminAdsOverride
})

// Seção 6.1 do prompt de simplificação: Anúncios unifica institucionais + de usuários numa
// única aba, com um filtro de tipo -- não duas abas separadas como antes.
test('Anúncios: filtro Todos mostra institucionais e de usuários; filtros isolam cada grupo', async () => {
  const page = mount('/admin/parcerias?tab=campaigns')
  await tick()
  assert.match(page.text(), /Oferta/, 'Todos: institucional aparece')
  assert.match(page.text(), /Anúncios de usuários \(real\)/, 'Todos: painel comercial aparece')
  page.clickButton('Institucionais')
  await tick()
  assert.match(page.text(), /Oferta/)
  assert.doesNotMatch(page.text(), /Anúncios de usuários \(real\)/)
  assert.equal(page.hasNovo(), true, 'Novo continua disponível em Institucionais')
  page.clickButton('Usuários')
  await tick()
  assert.doesNotMatch(page.text(), /Oferta/)
  assert.match(page.text(), /Anúncios de usuários \(real\)/)
  assert.equal(page.hasNovo(), false, 'Novo não aparece quando só os anúncios de usuários estão visíveis')
  page.unmount()
})

test('"Gerenciar anunciantes" abre o painel sem sair da aba Anúncios; o link legado faz o mesmo direto', async () => {
  const page = mount('/admin/parcerias?tab=campaigns')
  await tick()
  assert.doesNotMatch(page.text(), /Anunciantes \(real\)/)
  page.clickButton('Gerenciar anunciantes')
  await tick()
  assert.match(page.text(), /Anunciantes \(real\)/)
  page.unmount()

  const legacy = mount('/admin/parcerias?area=publicidade&tab=anunciantes')
  await tick()
  assert.match(legacy.text(), /Anunciantes \(real\)/, 'favorito antigo de ?tab=anunciantes abre o painel por cima de Anúncios')
  assert.match(legacy.text(), /Oferta/, 'a aba por baixo continua sendo Anúncios, não uma aba própria')
  legacy.unmount()
})

// PR1: Publicidade > Vitrines e Financeiro (motor/avançado) renderizam o conteúdo real
// na primeira renderização -- nenhuma das quatro áreas é mais um cartão "Abrir".
test('Publicidade > Vitrines e parceiros abre o CommercialAdmin direto, sem cartão intermediário', async () => {
  const page = mount('/admin/parcerias?area=publicidade&tab=vitrines')
  await tick()
  assert.match(page.text(), /Vitrines e parceiros \(CommercialAdmin real\)/)
  assert.doesNotMatch(page.text(), /Abrir/)
  page.unmount()
})

test('Publicidade > Canais abre o AdvertisingAdmin direto', async () => {
  const page = mount('/admin/parcerias?area=publicidade&tab=canais')
  await tick()
  assert.match(page.text(), /Canais de publicidade \(real\)/)
  page.unmount()
})

test('Financeiro abre o motor comercial direto (aba padrão), com link claro para compras-evocash', async () => {
  const page = mount('/admin/parcerias?area=financeiro')
  await tick()
  assert.match(page.text(), /Preços e contratações \(motor real\)/)
  assert.match(page.text(), /Compras de EvoCash/)
  assert.doesNotMatch(page.text(), /identificação do fornecedor/)
  page.unmount()
})

test('Financeiro > Avançado abre o gate de fornecedor sob demanda', async () => {
  const page = mount('/admin/parcerias?area=financeiro&tab=avancado')
  await tick()
  assert.match(page.text(), /identificação do fornecedor \(real\)/)
  assert.doesNotMatch(page.text(), /motor real/, 'o motor comercial não é montado sem necessidade')
  page.unmount()
})

// Compatibilidade com links antigos: favoritos/relatórios salvos antes do PR1 continuam
// abrindo a área/aba equivalente, sem precisar de um segundo clique para ver conteúdo.
test('alias legado ?section=storefronts&tab=commercial abre Vitrines e parceiros direto', async () => {
  const page = mount('/admin/parcerias?section=storefronts&tab=commercial')
  await tick()
  assert.match(page.text(), /Vitrines e parceiros \(CommercialAdmin real\)/)
  page.unmount()
})

test('alias legado ?section=finance&tab=engine abre o motor comercial direto', async () => {
  const page = mount('/admin/parcerias?section=finance&tab=engine')
  await tick()
  assert.match(page.text(), /Preços e contratações \(motor real\)/)
  page.unmount()
})

test('alias legado bare ?tab=commercial (sem section) resolve para Publicidade > Vitrines', async () => {
  const page = mount('/admin/parcerias?tab=commercial')
  await tick()
  assert.match(page.text(), /Vitrines e parceiros \(CommercialAdmin real\)/)
  page.unmount()
})

test('alias legado bare ?tab=engine (sem section) resolve para Financeiro', async () => {
  const page = mount('/admin/parcerias?tab=engine')
  await tick()
  assert.match(page.text(), /Preços e contratações \(motor real\)/)
  page.unmount()
})

// Tabela completa de compatibilidade exigida na revisão do PR1: cada `?section=`
// antigo, mesmo SEM `?tab=`, precisa cair na aba que ele representava -- não só na
// área certa. (Bug real corrigido por LEGACY_SECTION_DEFAULT_TAB: antes, section=
// storefronts/settings sem tab caía sempre em "campanhas".)
test('?section=storefronts sem tab abre Publicidade > Vitrines e parceiros direto', async () => {
  const page = mount('/admin/parcerias?section=storefronts')
  await tick()
  assert.match(page.text(), /Vitrines e parceiros \(CommercialAdmin real\)/)
  assert.doesNotMatch(page.text(), /Oferta/, 'não cai em Campanhas por engano')
  page.unmount()
})

test('?section=settings sem tab abre Publicidade > Canais direto', async () => {
  const page = mount('/admin/parcerias?section=settings')
  await tick()
  assert.match(page.text(), /Canais de publicidade \(real\)/)
  assert.doesNotMatch(
    page.text(),
    /identificação do fornecedor/,
    'settings não ressuscita o gate financeiro junto'
  )
  page.unmount()
})

test('?section=overview abre Início e não monta nenhuma outra área', async () => {
  const page = mount('/admin/parcerias?section=overview')
  await tick()
  assert.match(page.text(), /Visão geral comercial/)
  assert.doesNotMatch(page.text(), /Fila de aprovações|CommercialAdmin real|motor real/)
  page.unmount()
})

test('?section=approvals abre Aprovações direto', async () => {
  const page = mount('/admin/parcerias?section=approvals')
  await tick()
  assert.match(page.text(), /Fila de aprovações \(real\)/)
  assert.match(page.text(), /Outras moderações/)
  page.unmount()
})

test('?section=advertising sem tab abre Publicidade > Campanhas (comportamento já correto)', async () => {
  const page = mount('/admin/parcerias?section=advertising')
  await tick()
  assert.match(page.text(), /Oferta/)
  assert.equal(page.hasNovo(), true)
  page.unmount()
})

test('?section=finance sem tab abre Financeiro > Motor comercial (comportamento já correto)', async () => {
  const page = mount('/admin/parcerias?section=finance')
  await tick()
  assert.match(page.text(), /Preços e contratações \(motor real\)/)
  page.unmount()
})

// Combinações: parâmetro canônico `area` sempre vence um `section`/`tab` legado
// presente ao mesmo tempo, e uma combinação de área/aba incompatível nunca quebra
// nem mostra conteúdo da aba errada -- cai no padrão seguro da própria área.
test('?area= canônico vence ?section= legado quando os dois aparecem juntos', async () => {
  const page = mount('/admin/parcerias?area=inicio&section=finance')
  await tick()
  assert.match(page.text(), /Visão geral comercial/)
  assert.doesNotMatch(page.text(), /motor real/)
  page.unmount()
})

test('combinação de área/aba incompatível (aba de outra área) não quebra e cai no padrão seguro', async () => {
  const page = mount('/admin/parcerias?area=publicidade&tab=avancado')
  await tick()
  assert.match(page.text(), /Oferta/, 'tab=avancado não existe em Publicidade -- cai em Campanhas')
  assert.doesNotMatch(page.text(), /identificação do fornecedor/)
  page.unmount()
})

// Relatório: todos os filtros da URL devem chegar intactos ao módulo de métricas,
// não só adId.
test('link de relatório preserva todos os filtros (days/from/to/adId/communityId/placement)', async () => {
  const page = mount(
    '/admin/parcerias?report=metrics&days=7&from=2026-01-01&to=2026-01-31&adId=ad-9&communityId=com-9&placement=home_banner'
  )
  await tick()
  const text = page.text()
  for (const fragment of [
    '"days":7',
    '"from":"2026-01-01"',
    '"to":"2026-01-31"',
    '"adId":"ad-9"',
    '"communityId":"com-9"',
    '"placement":"home_banner"',
  ]) {
    assert.match(text, new RegExp(fragment.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')))
  }
  page.unmount()
})

// Navegação interativa entre as 4 áreas no mesmo componente montado (equivalente ao
// usuário clicando no nav principal, ou ao navegador restaurando uma entrada do
// histórico): cada área mostra só o seu próprio conteúdo, nunca sobra nada da anterior.
test('alternar entre as 4 áreas nunca deixa conteúdo de uma área montado sob a outra', async () => {
  const page = mount('/admin/parcerias?area=inicio')
  await tick()
  assert.match(page.text(), /Visão geral comercial/)

  page.selectArea('Aprovações')
  await tick()
  assert.match(page.text(), /Fila de aprovações \(real\)/)
  assert.doesNotMatch(page.text(), /Visão geral comercial/)

  page.selectArea('Publicidade')
  await tick()
  assert.match(page.text(), /Oferta/, 'Publicidade abre direto em Campanhas')
  assert.doesNotMatch(page.text(), /Fila de aprovações/)

  page.selectArea('Financeiro')
  await tick()
  assert.match(page.text(), /Preços e contratações \(motor real\)/)
  assert.doesNotMatch(page.text(), /Oferta|Fila de aprovações/)

  page.selectArea('Início')
  await tick()
  assert.match(page.text(), /Visão geral comercial/)
  assert.doesNotMatch(page.text(), /motor real|Oferta|Fila de aprovações/)
  page.unmount()
})
