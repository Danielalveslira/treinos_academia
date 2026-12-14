import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { Buffer } from 'node:buffer'
import { loadHandler } from '../_shared/edgeTestKit.js'

const userId = '33333333-3333-4333-8333-333333333333'
const sessionId = '44444444-4444-4444-8444-444444444444'
const token = `x.${Buffer.from(JSON.stringify({
  sub: userId,
  role: 'auth_signup',
  session_id: sessionId,
  amr: [{ method: 'otp' }],
})).toString('base64url')}.x`

let handler
const originalFetch = globalThis.fetch

before(async () => {
  handler = await loadHandler(new URL('./index.ts', import.meta.url))
})

after(() => {
  globalThis.fetch = originalFetch
})

test('senha anterior não registra prova; nova senha pode concluir a retomada', async () => {
  const calls = []
  globalThis.fetch = async (url, options) => {
    const path = new URL(url).pathname
    calls.push(path)
    if (path === '/auth/v1/user' && options.method === 'GET')
      return Response.json({ id: userId })
    if (path === '/rest/v1/rpc/get_signup_password_progress')
      return Response.json({ completed: false, passwordUpdated: false, othersRevoked: false })
    if (path === '/auth/v1/user' && options.method === 'PUT') {
      const { password } = JSON.parse(options.body)
      return password === 'senha anterior longa'
        ? Response.json({ code: 'same_password' }, { status: 422 })
        : Response.json({ id: userId })
    }
    if (path === '/rest/v1/rpc/record_signup_password_progress') return Response.json(null)
    if (path === '/auth/v1/logout') return new Response(null, { status: 204 })
    throw new Error(`Unexpected request: ${path}`)
  }

  const invoke = (password) => handler(new Request('https://p.test/functions/v1/signup-password-sync', {
    method: 'POST',
    headers: { authorization: `Bearer ${token}` },
    body: JSON.stringify({ password }),
  }))

  const rejected = await invoke('senha anterior longa')
  assert.equal(rejected.status, 422)
  assert.deepEqual(await rejected.json(), { code: 'PASSWORD_REUSE_DENIED' })
  assert.equal(calls.includes('/rest/v1/rpc/record_signup_password_progress'), false)
  assert.equal(calls.includes('/auth/v1/logout'), false)

  calls.length = 0
  const accepted = await invoke('nova senha longa e distinta')
  assert.equal(accepted.status, 200)
  assert.deepEqual(await accepted.json(), { code: 'PASSWORD_READY' })
  assert.equal(calls.filter((path) => path === '/rest/v1/rpc/record_signup_password_progress').length, 2)
  assert.equal(calls.includes('/auth/v1/logout'), true)
})

test('requisição direta da Edge aplica comprimento e limite de bytes antes do Auth', async () => {
  let called = false
  globalThis.fetch = async () => {
    called = true
    throw new Error('unexpected network call')
  }
  const response = await handler(new Request('https://p.test/functions/v1/signup-password-sync', {
    method: 'POST',
    headers: { authorization: `Bearer ${token}` },
    body: JSON.stringify({ password: 'curta123' }),
  }))
  assert.equal(response.status, 400)
  assert.deepEqual(await response.json(), { code: 'INVALID_PASSWORD' })
  assert.equal(called, false)

  const longResponse = await handler(new Request('https://p.test/functions/v1/signup-password-sync', {
    method: 'POST',
    headers: { authorization: `Bearer ${token}` },
    body: JSON.stringify({ password: 'á'.repeat(40) }),
  }))
  assert.equal(longResponse.status, 400)
  assert.deepEqual(await longResponse.json(), { code: 'INVALID_PASSWORD' })
  assert.equal(called, false)
})
