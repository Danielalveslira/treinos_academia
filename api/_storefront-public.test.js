import { test } from 'node:test'
import assert from 'node:assert/strict'
import { formatPriceBRL, productMarkup, contactsMarkup } from './_storefront-public.js'

test('formatPriceBRL distinguishes zero from absent, rejects garbage', () => {
  assert.equal(formatPriceBRL('2990'), 'R$ 29,90')
  assert.equal(formatPriceBRL('0'), 'R$ 0,00')
  assert.equal(formatPriceBRL(null), null)
  assert.equal(formatPriceBRL(''), null)
  assert.equal(formatPriceBRL('not-a-number'), null)
  assert.equal(formatPriceBRL('-5'), null)
})

test('productMarkup renders the price only when present, and escapes text content', () => {
  const html = productMarkup([
    { name: '<script>x</script>', description: 'd', media_id: 'm1', store_url: 'https://x.invalid', price_centavos: '2990' },
    { name: 'No price', description: 'd', media_id: 'm2', store_url: 'https://x.invalid', price_centavos: null },
  ])
  assert.match(html, /storefront-price">R\$ 29,90</)
  assert.doesNotMatch(html, /<script>x<\/script>/)
  assert.match(html, /&lt;script&gt;/)
  const noPriceArticle = html.split('</article>')[1]
  assert.doesNotMatch(noPriceArticle, /storefront-price/)
})

test('contactsMarkup renders WhatsApp as the primary action and others as a secondary row', () => {
  const html = contactsMarkup({
    whatsapp: 'https://wa.me/5511999998888',
    instagram: 'https://instagram.com/example',
    website: '',
  })
  assert.match(html, /storefront-contact-primary.*wa\.me/)
  assert.match(html, /storefront-contact-row/)
  assert.match(html, /Instagram/)
})

test('contactsMarkup is empty without any contact, and rejects unsafe schemes defensively', () => {
  assert.equal(contactsMarkup({}), '')
  assert.equal(contactsMarkup(null), '')
  const html = contactsMarkup({ website: 'javascript:alert(1)', email: 'not-an-email' })
  assert.equal(html, '')
})
