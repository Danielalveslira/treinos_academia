import { Suspense, lazy, useEffect, useState } from 'react'
import { redactAnalyticsEvent } from '../utils/analyticsRedaction'

const Analytics = lazy(() => import('@vercel/analytics/react').then((m) => ({ default: m.Analytics })))
const SpeedInsights = lazy(() =>
  import('@vercel/speed-insights/react').then((m) => ({ default: m.SpeedInsights }))
)

// Adia o carregamento de analytics/speed-insights para depois da primeira pintura: nenhuma
// métrica depende de estar presente no bundle inicial, e isso tira esse peso do caminho
// crítico de carregamento (mesmo padrão de requestIdleCallback de useWarmOfflineRoutes.js).
export function DeferredTelemetry() {
  const [ready, setReady] = useState(false)

  useEffect(() => {
    const run = () => setReady(true)
    if (typeof globalThis.requestIdleCallback === 'function') {
      const id = globalThis.requestIdleCallback(run, { timeout: 10_000 })
      return () => globalThis.cancelIdleCallback?.(id)
    }
    const id = setTimeout(run, 3000)
    return () => clearTimeout(id)
  }, [])

  if (!ready) return null

  return (
    <Suspense fallback={null}>
      <Analytics beforeSend={redactAnalyticsEvent} />
      <SpeedInsights beforeSend={redactAnalyticsEvent} />
    </Suspense>
  )
}
