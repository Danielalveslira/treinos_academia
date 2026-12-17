import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, existsSync } from 'node:fs'
import { renderStorefrontDetail } from './storefront.js'

// Exercises the regex-based templating against the REAL compiled dist/vitrine.html (built
// via `npm run build`), not a hand-rolled stub: Box-rendered sections carry Primer's own
// generated class before the custom one (e.g. class="Box-sc-g0xbh4-0 vitrine-head"), which
// a naive `class="vitrine-head"` match would silently miss.
test('renderStorefrontDetail swaps title/meta/canonical/robots and the single-brand content', { skip: !existsSync('dist/vitrine.html') && 'run `npm run build` first' }, () => {
  const template = readFileSync('dist/vitrine.html', 'utf8')
  const html = renderStorefrontDetail(template, {
    title: 'Produtos Fit',
    description: 'Acessórios fitness selecionados',
    canonical: 'https://www.evolutus.com.br/vitrine/abc',
    indexable: true,
    schema: { '@context': 'https://schema.org', '@type': 'CollectionPage', name: 'Produtos Fit' },
    content: '<h1>Produtos Fit</h1><p class="storefront-price">R$ 29,90</p>',
    detail: { expiresAt: '2026-01-01T00:00:00Z', serverTime: '2025-12-01T00:00:00Z' },
  })
  assert.match(html, /<title>Produtos Fit \| Evolutus<\/title>/)
  assert.match(html, /<meta name="description" content="Acessórios fitness selecionados">/)
  assert.match(html, /<link rel="canonical" href="https:\/\/www\.evolutus\.com\.br\/vitrine\/abc">/)
  assert.match(html, /<meta name="robots" content="index,follow">/)
  assert.match(html, /id="storefront-detail-root"/)
  assert.doesNotMatch(html, /id="vitrine-root"/)
  assert.match(html, /<h1>Produtos Fit<\/h1>/)
  assert.match(html, /storefront-price">R\$ 29,90/)
  assert.match(html, /"@type":"CollectionPage"/)
  assert.match(html, /storefront-back/)
  // The catalog's own generic heading must not survive alongside the store's own h1.
  assert.doesNotMatch(html, /<h1>Vitrine<\/h1>/)
  // Without this link, every .storefront-* class (contacts, price, product grid) renders
  // completely unstyled -- storefront-catalog.js injects it itself for the list page, so
  // this page must too, and not rely on dist/vitrine.html already carrying it.
  assert.match(html, /<link rel="stylesheet" href="\/storefront-detail\.css">/)
})

test('renderStorefrontDetail marks unavailable storefronts as noindex', { skip: !existsSync('dist/vitrine.html') && 'run `npm run build` first' }, () => {
  const template = readFileSync('dist/vitrine.html', 'utf8')
  const html = renderStorefrontDetail(template, {
    title: 'Vitrine indisponível',
    description: 'Vitrine indisponível',
    canonical: 'https://www.evolutus.com.br/vitrine/abc',
    indexable: false,
    schema: null,
    content: '<p>Esta vitrine não está disponível para publicação.</p>',
    detail: { expiresAt: '', serverTime: '' },
  })
  assert.match(html, /<meta name="robots" content="noindex,follow">/)
  assert.doesNotMatch(html, /application\/ld\+json/)
})
