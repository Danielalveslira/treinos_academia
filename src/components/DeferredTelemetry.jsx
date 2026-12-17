import { useEffect, useState } from 'react'
import { redactAnalyticsEvent } from '../utils/analyticsRedaction'

// Adia o carregamento de analytics/speed-insights para depois da primeira pintura: nenhuma
// métrica depende de estar presente no bundle inicial, e isso tira esse peso do caminho
// crítico de carregamento (mesmo padrão de requestIdleCallback de useWarmOfflineRoutes.js).
// Importa manualmente (não via lazy()/Suspense): offline ou um bloqueador de anúncios pode
// impedir esse chunk de carregar, e isso nunca pode derrubar o ErrorBoundary que envolve o
// app inteiro -- analytics é melhor-esforço, nunca crítico.
export function DeferredTelemetry() {
  const [Components, setComponents] = useState(null)

  useEffect(() => {
    let active = true
    const run = () => {
      // Sem conexão, nem tenta: o chunk nunca está no precache offline (ao contrário das telas
      // essenciais) e uma falha de rede aqui não deveria nem aparecer como tal -- não há nada a
      // medir offline mesmo.
      if (navigator.onLine === false) return
      Promise.all([import('@vercel/analytics/react'), import('@vercel/speed-insights/react')])
        .then(([analytics, speedInsights]) => {
          if (active) setComponents({ Analytics: analytics.Analytics, SpeedInsights: speedInsights.SpeedInsights })
        })
        .catch(() => {})
    }
    if (typeof globalThis.requestIdleCallback === 'function') {
      const id = globalThis.requestIdleCallback(run, { timeout: 10_000 })
      return () => {
        active = false
        globalThis.cancelIdleCallback?.(id)
      }
    }
    const id = setTimeout(run, 3000)
    return () => {
      active = false
      clearTimeout(id)
    }
  }, [])

  if (!Components) return null

  const { Analytics, SpeedInsights } = Components
  return (
    <>
      <Analytics beforeSend={redactAnalyticsEvent} />
      <SpeedInsights beforeSend={redactAnalyticsEvent} />
    </>
  )
}
