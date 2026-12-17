import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createRequire } from 'node:module'
import { build } from 'esbuild'

// Seção 2.1 do prompt de simplificação: "Gerenciar" só aparece quando a ação principal do
// card NÃO leva ao mesmo destino (gerenciamento). Seis tipos de ação (resume/contract/
// view_schedule/view/view_reason/track_review) já abrem o gerenciamento -- mostrar os dois
// botões nesses casos seria redundante. Só 'edit' (abre o assistente) e null/'wait' (sem
// ação própria) continuam mostrando "Gerenciar" ao lado da ação principal.
let directory
let mount

const STUBS = {
  StorefrontImage: `export default function StorefrontImage() { return null }`,
}

before(async () => {
  directory = await mkdtemp(join(tmpdir(), 'ad-status-card-'))
  const outfile = join(directory, 'page.cjs')
  const root = new URL('../../../', import.meta.url).pathname
  await build({
    stdin: {
      contents: `
        import React from 'react'
        import TestRenderer, { act } from 'react-test-renderer'
        import { ThemeProvider, BaseStyles } from '@primer/react'
        import AdStatusCard from './AdStatusCard.jsx'
        const textOf = (n) => (typeof n === 'string' ? n : (n.children || []).map(textOf).join(''))
        export function mountPage(props) {
          globalThis.IS_REACT_ACT_ENVIRONMENT = false
          global.window = global.window || {}
          global.window.matchMedia = global.window.matchMedia || (() => ({ matches: false, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} }))
          global.document = global.document || { addEventListener() {}, removeEventListener() {} }
          let renderer
          act(() => {
            renderer = TestRenderer.create(React.createElement(ThemeProvider, null, React.createElement(BaseStyles, null, React.createElement(AdStatusCard, props))))
          })
          const root = renderer.root
          const findAllButtons = () => root.findAll((n) => n.type === 'button')
          return {
            buttonLabels: () => findAllButtons().map((n) => textOf(n).trim()),
            clickButton: (label) => {
              const item = findAllButtons().find((n) => textOf(n).trim() === label)
              act(() => item.props.onClick())
            },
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
            b.onResolve({ filter: new RegExp(`(^|/)${name}(\\.jsx?)?$`) }, () => ({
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

test('rascunho (ação edit): "Continuar edição" e "Gerenciar" aparecem juntos -- destinos diferentes', async () => {
  const campaign = { ad_id: 'ad-1', title: 'Rascunho', placements: [], moderation_state: 'draft', state: 'draft' }
  const page = mount({ campaign })
  assert.deepEqual(page.buttonLabels(), ['Continuar edição', 'Gerenciar'])
  page.unmount()
})

test('em análise (ação track_review): só um botão -- "Acompanhar aprovação" já abre o gerenciamento', async () => {
  const campaign = { ad_id: 'ad-2', title: 'Em análise', placements: [], moderation_state: 'draft', state: 'submitted' }
  const page = mount({ campaign })
  assert.deepEqual(page.buttonLabels(), ['Acompanhar aprovação'])
  page.unmount()
})

test('aprovado sem contratar (ação contract): só "Publicar anúncio", e ele chama onManage', async () => {
  const campaign = {
    ad_id: 'ad-3',
    title: 'Pronto',
    placements: [],
    moderation_state: 'approved',
    state: 'approved',
    expires_at: null,
    tariff: { salesEnabled: true },
  }
  let managed = null
  const page = mount({ campaign, onManage: (c) => (managed = c) })
  assert.deepEqual(page.buttonLabels(), ['Publicar anúncio'])
  page.clickButton('Publicar anúncio')
  assert.equal(managed, campaign)
  page.unmount()
})

test('contratações indisponíveis (ação wait): nenhuma ação principal, só "Gerenciar"', async () => {
  const campaign = {
    ad_id: 'ad-4',
    title: 'Aguardando vendas',
    placements: [],
    moderation_state: 'approved',
    state: 'approved',
    expires_at: null,
    tariff: { salesEnabled: false },
  }
  const page = mount({ campaign })
  assert.deepEqual(page.buttonLabels(), ['Gerenciar'])
  page.unmount()
})

test('suspenso (ação view_reason): só um botão -- "Solicitar liberação" já abre o gerenciamento', async () => {
  const campaign = {
    ad_id: 'ad-5',
    title: 'Suspenso',
    placements: [],
    moderation_state: 'suspended',
    state: 'approved',
  }
  const page = mount({ campaign })
  assert.deepEqual(page.buttonLabels(), ['Solicitar liberação'])
  page.unmount()
})
