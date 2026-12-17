import { test } from 'node:test'
import assert from 'node:assert/strict'
import { classify } from './plan.mjs'
import { evaluateJsGate } from './js-gate.mjs'
const change = (...paths) => paths.map((path) => ({ status: 'M', paths: [path] }))
const plan = (...paths) => classify(change(...paths))
const required = (p, flag) => flag && !p.draft
const jobsFor = (p) => ({
  'js-unit': required(p, p.run_js) ? 'success' : 'skipped',
  'js-browser-base': required(p, p.run_js && p.browser_base) ? 'success' : 'skipped',
  'js-browser-catalog': required(p, p.run_js && p.browser_catalog) ? 'success' : 'skipped',
  'js-browser-full': required(p, p.run_js && p.browser_full) ? 'success' : 'skipped',
})

test('a fully unrelated scope dispenses every js-* job and the gate still passes', () => {
  const p = plan('docs/guide.md')
  assert.equal(evaluateJsGate({ plan: p, jobs: jobsFor(p) }), true)
})
test('sheets-only scope requires unit + browser-base, dispenses catalog and full', () => {
  const p = plan('src/features/workoutSheets/WorkoutSheetEditorPage.jsx')
  assert.equal(evaluateJsGate({ plan: p, jobs: jobsFor(p) }), true)
})
test('full scope requires all four js-* jobs', () => {
  const p = plan('src/components/advertising/AdStatusCard.jsx')
  assert.deepEqual(jobsFor(p), {
    'js-unit': 'success',
    'js-browser-base': 'success',
    'js-browser-catalog': 'success',
    'js-browser-full': 'success',
  })
  assert.equal(evaluateJsGate({ plan: p, jobs: jobsFor(p) }), true)
})
test('a required js-* job that failed, was cancelled or never ran blocks the gate', () => {
  const p = plan('src/components/advertising/AdStatusCard.jsx')
  for (const result of ['failure', 'cancelled', 'skipped', undefined]) {
    const jobs = { ...jobsFor(p), 'js-browser-full': result }
    assert.throws(() => evaluateJsGate({ plan: p, jobs }), /CI_JOB_js-browser-full_REQUIRED/)
  }
})
test('a dispensed job that ran anyway (hidden run) is rejected, not silently accepted', () => {
  const p = plan('docs/guide.md')
  const jobs = { ...jobsFor(p), 'js-browser-base': 'success' }
  assert.throws(() => evaluateJsGate({ plan: p, jobs }), /CI_JOB_js-browser-base_DISPENSED/)
})
test('an invalid plan (missing browser flags) fails closed', () => {
  assert.throws(() => evaluateJsGate({ plan: { run_js: true }, jobs: {} }), /CI_PLAN_INVALID/)
})
test('a draft touching code dispenses every js-* job, same as the sub-jobs own draft guard', () => {
  const p = classify(change('src/components/advertising/AdStatusCard.jsx'), { draft: true })
  assert.equal(p.run_js, true)
  assert.deepEqual(jobsFor(p), {
    'js-unit': 'skipped',
    'js-browser-base': 'skipped',
    'js-browser-catalog': 'skipped',
    'js-browser-full': 'skipped',
  })
  assert.equal(evaluateJsGate({ plan: p, jobs: jobsFor(p) }), true)
})
