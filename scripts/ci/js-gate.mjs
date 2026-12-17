// Run from the trusted base revision, same pattern as quality-gate.mjs. Aggregates the four
// independent js-* jobs (unit/build, and the three browser-suite groups) into the single "js"
// result that quality-gate.mjs already checks -- splitting the suites doesn't change what
// finance-quality requires, so branch protection's required check list needs no update.
export function evaluateJsGate({ plan, jobs }) {
  if (
    typeof plan?.run_js !== 'boolean' ||
    typeof plan?.browser_base !== 'boolean' ||
    typeof plan?.browser_catalog !== 'boolean' ||
    typeof plan?.browser_full !== 'boolean' ||
    typeof plan?.draft !== 'boolean'
  )
    throw new Error('CI_PLAN_INVALID')
  // Cada job real também dispensa quando a PR é rascunho (mesma condição do antigo job
  // monolítico) -- sem isto, uma PR rascunho que toque código reprovaria este agregador
  // (plan.run_js=true, mas os 4 jobs ficam "skipped" pela própria condição de rascunho).
  const required = (flag) => flag && !plan.draft
  const requirements = {
    'js-unit': required(plan.run_js),
    'js-browser-base': required(plan.run_js && plan.browser_base),
    'js-browser-catalog': required(plan.run_js && plan.browser_catalog),
    'js-browser-full': required(plan.run_js && plan.browser_full),
  }
  for (const [name, required] of Object.entries(requirements)) {
    const actual = jobs[name]
    if (actual !== (required ? 'success' : 'skipped'))
      throw new Error(`CI_JOB_${name}_${required ? 'REQUIRED' : 'DISPENSED'}_${actual || 'MISSING'}`)
  }
  return true
}

if (process.argv[1]?.endsWith('/js-gate.mjs') && process.env.CI_PLAN_JSON) {
  evaluateJsGate({
    plan: JSON.parse(process.env.CI_PLAN_JSON),
    jobs: {
      'js-unit': process.env.CI_JS_UNIT_RESULT,
      'js-browser-base': process.env.CI_JS_BROWSER_BASE_RESULT,
      'js-browser-catalog': process.env.CI_JS_BROWSER_CATALOG_RESULT,
      'js-browser-full': process.env.CI_JS_BROWSER_FULL_RESULT,
    },
  })
  process.stdout.write('CI_JS_GATE_OK\n')
}
