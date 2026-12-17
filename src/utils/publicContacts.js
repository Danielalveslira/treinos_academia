// Normalizador compartilhado de contatos públicos (WhatsApp, Instagram, Facebook, site, e-mail)
// -- hoje usado pelo cadastro de profissionais/estabelecimentos; pensado para também servir
// vitrines de produtos sem duplicar regras de validação. Cada `normalize*` aceita o que a pessoa
// digitaria naturalmente (telefone, @usuário, link completo) e devolve a URL canônica -- a MESMA
// forma que o banco valida (ver contacts/public_contacts em
// supabase/migrations/20260929000005_professional_listings.sql e a migration que soma
// Facebook/e-mail): shapes diferentes aqui quebrariam silenciosamente no servidor depois.
// Entrada vazia ou inválida sempre normaliza para null -- nunca lança, pois estes campos são
// opcionais e a validação final (bloqueante) é a do backend.

const WHATSAPP_RE = /^[1-9][0-9]{7,14}$/
const INSTAGRAM_HANDLE_RE = /^[A-Za-z0-9._-]+$/
const EMAIL_RE = /^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/

function stripControlChars(value) {
  // eslint-disable-next-line no-control-regex
  return value.replace(/[\u0000-\u001f\u007f]/g, '')
}

export function normalizeWhatsApp(raw) {
  const digits = String(raw || '').replace(/\D/g, '')
  if (!digits) return null
  // Número brasileiro com DDD mas sem código do país (10 ou 11 dígitos): assume Brasil (55).
  // Com código do país já incluso (ex.: 55119XXXXXXXX, 13 dígitos), não prefixa de novo.
  const withCountry = digits.length === 10 || digits.length === 11 ? '55' + digits : digits
  return WHATSAPP_RE.test(withCountry) ? `https://wa.me/${withCountry}` : null
}

export function normalizeInstagram(raw) {
  const value = stripControlChars(String(raw || '').trim())
  if (!value) return null
  const urlMatch = value.match(/^https?:\/\/(?:www\.)?instagram\.com\/([^/?#]+)\/?$/i)
  const handle = urlMatch ? urlMatch[1] : value.replace(/^@/, '')
  return INSTAGRAM_HANDLE_RE.test(handle) ? `https://instagram.com/${handle}` : null
}

export function normalizeFacebook(raw) {
  const value = stripControlChars(String(raw || '').trim())
  if (!value || value.length > 300 || value.includes('@')) return null
  let url
  try {
    url = new URL(/^https?:\/\//i.test(value) ? value : `https://${value}`)
  } catch {
    return null
  }
  if (url.protocol !== 'https:' || url.username || url.password) return null
  if (!['facebook.com', 'www.facebook.com'].includes(url.hostname)) return null
  return url.href
}

export function normalizeWebsite(raw) {
  const value = stripControlChars(String(raw || '').trim())
  if (!value || value.length > 300 || value.includes('@')) return null
  let url
  try {
    url = new URL(/^https?:\/\//i.test(value) ? value : `https://${value}`)
  } catch {
    return null
  }
  if (url.protocol !== 'https:' || url.username || url.password) return null
  // Mesma forma de hostname que o backend exige (sem IP literal/localhost sem TLD) -- evita
  // aceitar aqui algo que a validação final no servidor rejeitaria.
  if (!/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(url.hostname)) return null
  return url.href
}

export function normalizeEmail(raw) {
  const value = stripControlChars(String(raw || '').trim()).toLowerCase()
  if (!value || value.length > 160 || !EMAIL_RE.test(value)) return null
  return value
}

// mailto: é construído aqui, nunca guardado -- o endereço salvo já passou por normalizeEmail.
export function mailtoHref(email) {
  const value = normalizeEmail(email)
  return value ? `mailto:${value}` : null
}

export const CONTACT_NORMALIZERS = {
  whatsapp: normalizeWhatsApp,
  instagram: normalizeInstagram,
  facebook: normalizeFacebook,
  website: normalizeWebsite,
  email: normalizeEmail,
}
