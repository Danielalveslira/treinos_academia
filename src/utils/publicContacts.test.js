import test from 'node:test'
import assert from 'node:assert/strict'
import {
  normalizeWhatsApp,
  normalizeInstagram,
  normalizeFacebook,
  normalizeWebsite,
  normalizeEmail,
  mailtoHref,
} from './publicContacts.js'

// Estas formas precisam bater exatamente com as regex do backend (ver
// supabase/migrations/20260929000005_professional_listings.sql e a migration de
// Facebook/e-mail) -- um normalizador que aceita algo que o servidor rejeita falha
// silenciosamente só na hora de salvar.
const WHATSAPP_BACKEND_RE = /^https:\/\/wa\.me\/[1-9][0-9]{7,14}$/
const INSTAGRAM_BACKEND_RE = /^https:\/\/(www\.)?instagram\.com\/[A-Za-z0-9._-]+\/?$/

test('normalizeWhatsApp accepts a bare BR phone (DDD+number) and adds country code 55', () => {
  const result = normalizeWhatsApp('(11) 91234-5678')
  assert.match(result, WHATSAPP_BACKEND_RE)
  assert.equal(result, 'https://wa.me/5511912345678')
})

test('normalizeWhatsApp does not double-prefix a number that already has the country code', () => {
  assert.equal(normalizeWhatsApp('+55 11 91234-5678'), 'https://wa.me/5511912345678')
})

test('normalizeWhatsApp accepts an existing wa.me link', () => {
  assert.equal(normalizeWhatsApp('https://wa.me/5511912345678'), 'https://wa.me/5511912345678')
})

test('normalizeWhatsApp rejects too short/empty input', () => {
  assert.equal(normalizeWhatsApp('123'), null)
  assert.equal(normalizeWhatsApp(''), null)
  assert.equal(normalizeWhatsApp(null), null)
})

test('normalizeInstagram accepts @handle, bare handle and full URL', () => {
  assert.equal(normalizeInstagram('@evolutus'), 'https://instagram.com/evolutus')
  assert.equal(normalizeInstagram('evolutus'), 'https://instagram.com/evolutus')
  assert.equal(normalizeInstagram('https://www.instagram.com/evolutus/'), 'https://instagram.com/evolutus')
  assert.match(normalizeInstagram('@evolutus'), INSTAGRAM_BACKEND_RE)
})

test('normalizeInstagram rejects invalid handles', () => {
  assert.equal(normalizeInstagram('@bad handle'), null)
  assert.equal(normalizeInstagram(''), null)
})

test('normalizeFacebook only accepts facebook.com/www.facebook.com https URLs', () => {
  assert.equal(normalizeFacebook('facebook.com/EvolutusApp'), 'https://facebook.com/EvolutusApp')
  assert.equal(normalizeFacebook('https://www.facebook.com/EvolutusApp'), 'https://www.facebook.com/EvolutusApp')
  assert.equal(normalizeFacebook('https://evil.example/facebook.com'), null)
  assert.equal(normalizeFacebook('javascript:alert(1)'), null)
  assert.equal(normalizeFacebook('https://user:pass@facebook.com/x'), null)
})

test('normalizeWebsite requires https and rejects embedded credentials', () => {
  assert.equal(normalizeWebsite('example.com/path'), 'https://example.com/path')
  assert.equal(normalizeWebsite('http://example.com'), null)
  assert.equal(normalizeWebsite('javascript:alert(1)'), null)
  assert.equal(normalizeWebsite('https://user:pass@example.com'), null)
})

test('normalizeEmail validates shape and lowercases', () => {
  assert.equal(normalizeEmail('Contato@Example.COM'), 'contato@example.com')
  assert.equal(normalizeEmail('not-an-email'), null)
  assert.equal(normalizeEmail(''), null)
})

test('mailtoHref is built only from an already-validated address', () => {
  assert.equal(mailtoHref('contato@example.com'), 'mailto:contato@example.com')
  assert.equal(mailtoHref('javascript:alert(1)'), null)
})
