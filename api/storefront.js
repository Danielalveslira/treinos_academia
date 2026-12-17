import { readFileSync } from 'node:fs'
import {
  canonicalOrigin,
  escapeHtml as escape,
  jsonLd,
  publicHeaders,
  publicRpc,
  productMarkup,
  contactsMarkup,
  imageUrl,
  stillEligible,
} from './_storefront-public.js'

// Same header/footer/theme/turbo chrome as the rest of the site (dist/vitrine.html),
// instead of a bespoke bare-bones document: the individual storefront page is the same
// "app" as the catalog list, just scoped to one brand. Mirrors api/listings.js's
// renderListingHtml pattern (title/description/canonical/robots placeholder replace +
// #vitrine-root content swap), reusing the vitrine.html shell api/storefront-catalog.js
// already keeps linked and up to date.
export function renderStorefrontDetail(template, { title, description, canonical, indexable, schema, content, bootstrap, detail }) {
  let html = template
    .replace(/<title>[\s\S]*?<\/title>/, `<title>${escape(title)} | Evolutus</title>`)
    .replace(
      /(<meta (?:name="description"|property="og:description"|name="twitter:description") content=")[^"]*(">)/g,
      (_, a, b) => a + escape(description) + b
    )
    .replace(
      /(<meta (?:property="og:title"|name="twitter:title") content=")[^"]*(">)/g,
      (_, a, b) => a + escape(title) + b
    )
    .replace(/(<link rel="canonical" href=")[^"]*(">)/, (_, a, b) => a + canonical + b)
    .replace(/(<meta property="og:url" content=")[^"]*(">)/, (_, a, b) => a + canonical + b)
    .replace(
      /<meta name="robots" content="[^"]*">/,
      `<meta name="robots" content="${indexable ? 'index,follow' : 'noindex,follow'}">`
    )
    .replace(/<script type="application\/ld\+json">[\s\S]*?<\/script>/g, '')
    // The catalog's generic "Vitrine" heading/intro reads oddly above a single store's own
    // name -- swap it for a simple back link, the one piece of the reference mockup's
    // "[ Voltar ]" row this bare SSR page can offer without extra client JS.
    .replace(
      // Box-rendered, so the real class attribute also carries Primer's own generated
      // class before "vitrine-head" (confirmed against the compiled dist/vitrine.html).
      /<section[^>]*\bvitrine-head\b[^>]*>[\s\S]*?<\/section>/,
      '<p class="storefront-back"><a href="/vitrine" data-turbo="true">← Ver catálogo completo</a></p>'
    )
    .replace(
      // A different id than the catalog's own "vitrine-root" on purpose: that id is what
      // publicTurbo.js's mount trigger looks for to hydrate the searchable, all-brands
      // React island there -- this single-brand SSR page intentionally never mounts it
      // (no JS bundle to fetch at all here), so it must not answer to the same id.
      /<div id="vitrine-root"[^>]*>[\s\S]*?<\/div>/,
      `<div id="storefront-detail-root" data-public-lease data-expires="${escape(detail.expiresAt)}" data-server-time="${escape(detail.serverTime)}">${content}</div>`
    )
  return html
    .replace(
      '</head>',
      `<link rel="stylesheet" href="/storefront-detail.css">${schema ? `<script type="application/ld+json">${jsonLd(schema)}</script>` : ''}<script src="/storefront-detail.js" defer></script></head>`
    )
    .replace(
      '</body>',
      `${bootstrap ? `<script type="application/json" id="storefront-catalog-initial">${jsonLd(bootstrap)}</script>` : ''}</body>`
    )
}

export default async function handler(req, res, options = {}) {
  const started = performance.now()
  publicHeaders(res)
  res.setHeader('X-Robots-Tag', 'noindex, follow')
  if (!['GET', 'HEAD'].includes(req.method)) {
    res.statusCode = 405
    return res.end()
  }
  const id = String(
    req.query?.id || new URL(req.url, 'http://localhost').pathname.split('/').at(-1)
  ).toLowerCase()
  let serverTime,
    store,
    products = []
  try {
    if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(id)) {
      res.statusCode = 404
      return res.end('Vitrine indisponível')
    }
    const result = await publicRpc('public_product_catalog', {
      p_mode: 'detail',
      p_brand: id,
      p_limit: 20,
    })
    serverTime = result.serverTime
    store = result.groups?.find((s) => s.key === id)
    products = result.items || []
    if (store && !stillEligible(store.expiresAt, serverTime, started)) {
      store = undefined
      products = []
    }
  } catch {
    res.statusCode = 503
    return res.end('Vitrine temporariamente indisponível')
  }
  const available = Boolean(store && products.length)
  res.statusCode = available ? 200 : 404
  res.setHeader('X-Robots-Tag', available ? 'index, follow' : 'noindex, follow')
  const title = available ? store.brand : 'Vitrine indisponível',
    canonical = `${canonicalOrigin}/vitrine/${id}`
  const schema = available
    ? {
        '@context': 'https://schema.org',
        '@type': 'CollectionPage',
        name: store.brand,
        description: store.description,
        url: canonical,
        mainEntity: {
          '@type': 'ItemList',
          itemListElement: products.map((p, i) => ({
            '@type': 'ListItem',
            position: i + 1,
            item: {
              '@type': 'Product',
              name: p.name,
              description: p.description,
              brand: { '@type': 'Brand', name: p.brand },
              image: imageUrl(p.media_id),
              url: p.store_url,
            },
          })),
        },
      }
    : null
  const content = available
    ? `<header class="storefront-head">${store.logoMediaId ? `<img class="storefront-logo" loading="eager" width="64" height="64" src="${escape(imageUrl(store.logoMediaId))}" alt="">` : ''}<div><h1>${escape(store.brand)}</h1><p>${escape(store.description)}</p></div></header>${contactsMarkup(store.contacts) || (store.contact ? `<p class="storefront-contact-legacy">${escape(store.contact)}</p>` : '')}<section aria-label="Produtos"><h2>Produtos <span>${products.length} item${products.length === 1 ? '' : 's'}</span></h2><div class="storefront-products">${productMarkup(products)}</div></section><p><a href="/vitrine?loja=${id}" data-turbo="true">Ver todos os produtos no catálogo</a></p>`
    : '<p>Esta vitrine não está disponível para publicação.</p>'
  const templatePath = options.html ? null : 'dist/vitrine.html'
  const template = options.html || readFileSync(templatePath, 'utf8')
  const html = renderStorefrontDetail(template, {
    title,
    description: store?.description?.slice(0, 160) || 'Vitrine indisponível',
    canonical,
    indexable: available,
    schema,
    content,
    detail: { expiresAt: store?.expiresAt || '', serverTime: serverTime || '' },
  })
  return res.end(req.method === 'HEAD' ? undefined : html)
}
