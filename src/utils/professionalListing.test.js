import test from 'node:test'
import assert from 'node:assert/strict'
import { safeExternalContact } from './professionalListing.js'

test('external contacts accept only the expected HTTPS destinations', () => {
  assert.equal(safeExternalContact({ type: 'website', url: 'javascript:alert(1)' }), null)
  assert.equal(
    safeExternalContact({ type: 'whatsapp', url: 'https://evil.example/55119999' }),
    null
  )
  assert.equal(
    safeExternalContact({ type: 'instagram', url: 'https://instagram.com/evolutus' }).type,
    'instagram'
  )
  assert.equal(
    safeExternalContact({ type: 'website', url: 'https://example.com/path' }).url,
    'https://example.com/path'
  )
  assert.equal(
    safeExternalContact({ type: 'facebook', url: 'https://evil.example/facebook.com' }),
    null
  )
  assert.equal(
    safeExternalContact({ type: 'facebook', url: 'https://www.facebook.com/EvolutusApp' }).type,
    'facebook'
  )
  assert.equal(safeExternalContact({ type: 'email', url: 'javascript:alert(1)' }), null)
  assert.equal(
    safeExternalContact({ type: 'email', url: 'mailto:contato@example.com' }).url,
    'mailto:contato@example.com'
  )
})
