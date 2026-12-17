import process from 'node:process'
export const canonicalOrigin = 'https://www.evolutus.com.br'
export const escapeHtml = (value) =>
  String(value ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]
  )
export const jsonLd = (value) => JSON.stringify(value).replace(/</g, '\\u003c')
export const stillEligible = (expiresAt, serverTime, started) => {
  const remaining = Date.parse(expiresAt) - Date.parse(serverTime) - (performance.now() - started)
  return Number.isFinite(remaining) && remaining > 0
}
export function publicHeaders(res, type = 'text/html; charset=utf-8') {
  res.setHeader('Cache-Control', 'private, no-store, max-age=0')
  res.setHeader('Vercel-CDN-Cache-Control', 'no-store')
  res.setHeader('Content-Type', type)
}
export async function publicRpc(name, args) {
  const base = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL,
    key = process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY
  if (!base || !key) throw Error('UNCONFIGURED')
  const response = await fetch(base.replace(/\/$/, '') + '/rest/v1/rpc/' + name, {
    method: 'POST',
    headers: { apikey: key, Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
    body: JSON.stringify(args),
    cache: 'no-store',
    signal: AbortSignal.timeout(4000),
  })
  if (!response.ok) throw Error('UNAVAILABLE')
  return response.json()
}
export const imageUrl = (id) =>
  `${(process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL || '').replace(/\/$/, '')}/functions/v1/storefront-media?id=${encodeURIComponent(id)}`
// Distinguishes a real (possibly zero) price from "no price" -- price_centavos travels as
// text through the RPC, so an empty/non-numeric value means absent, never zero.
export function formatPriceBRL(centavos) {
  if (!/^[0-9]{1,12}$/.test(String(centavos ?? ''))) return null
  const amount = BigInt(centavos)
  return `R$ ${amount / 100n},${(amount % 100n).toString().padStart(2, '0')}`
}
export function productMarkup(products) {
  return products
    .map((p) => {
      const price = formatPriceBRL(p.price_centavos)
      return `<article><img loading="lazy" width="240" height="180" src="${escapeHtml(imageUrl(p.media_id))}" alt="${escapeHtml(p.name)}"><h2>${escapeHtml(p.name)}</h2>${price ? `<p class="storefront-price">${escapeHtml(price)}</p>` : ''}<p>${escapeHtml(p.description)}</p><a rel="noopener noreferrer" href="${escapeHtml(p.store_url)}">Ver na loja</a></article>`
    })
    .join('')
}
const CONTACT_LABELS = {
  whatsapp: 'Falar no WhatsApp',
  instagram: 'Instagram',
  facebook: 'Facebook',
  website: 'Site',
  email: 'E-mail',
}
// Defense in depth: contacts are already validated/normalized at save time (see
// 20261223000015_storefront_structured_contacts.sql), but this is the boundary that turns
// them into real hrefs in HTML, so it re-checks scheme/credentials here too rather than
// trusting the payload blindly -- never javascript:/data:, never embedded credentials.
function safeContactHref(type, url) {
  if (!url) return null
  if (type === 'email') return /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(url) ? `mailto:${url}` : null
  try {
    const parsed = new URL(url)
    return parsed.protocol === 'https:' && !parsed.username && !parsed.password ? url : null
  } catch {
    return null
  }
}
export function contactsMarkup(contacts) {
  const entries = Object.entries(contacts || {})
    .map(([type, url]) => [type, safeContactHref(type, url)])
    .filter(([, href]) => href)
  if (!entries.length) return ''
  const whatsapp = entries.find(([type]) => type === 'whatsapp')
  const others = entries.filter(([type]) => type !== 'whatsapp')
  const link = ([type, href]) =>
    `<a class="storefront-contact-link" rel="noopener noreferrer" href="${escapeHtml(href)}">${escapeHtml(CONTACT_LABELS[type] || type)}</a>`
  return `<div class="storefront-contacts">${whatsapp ? `<a class="storefront-contact-primary" rel="noopener noreferrer" href="${escapeHtml(whatsapp[1])}">${escapeHtml(CONTACT_LABELS.whatsapp)}</a>` : ''}${others.length ? `<div class="storefront-contact-row">${others.map(link).join('')}</div>` : ''}</div>`
}
