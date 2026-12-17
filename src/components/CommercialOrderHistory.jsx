import { useEffect, useState } from 'react'
import { Box, Button, Flash, Text } from '@primer/react'
import { RefundSourceButton } from './Refunds'
import { commercialDate, commercialError } from '../utils/commercial'
const cash = (value) => `${BigInt(value || 0).toLocaleString('pt-BR')} EvoCash`
const days = (value) => `${value} ${Number(value) === 1 ? 'dia' : 'dias'}`
const statusLabel = (order) => {
  if (order.status === 'fulfilled') return 'Pagamento realizado'
  if (order.status === 'reversed') return 'Estornado'
  if (order.status === 'quoted')
    return order.quoteExpiresAt && new Date(order.quoteExpiresAt).getTime() <= Date.now()
      ? 'Cotação expirada' : 'Cotação pendente'
  return 'Situação indisponível'
}
const GROUPS = [
  ['Pagamento realizado', 'Contratações confirmadas · pagamentos realizados'],
  ['Estornado', 'Estornos'],
  ['Cotação pendente', 'Cotações pendentes'],
  ['Cotação expirada', 'Cotações expiradas'],
  ['Situação indisponível', 'Outros registros'],
]
export default function CommercialOrderHistory({ resourceId, load, revision }) {
  const [orders, setOrders] = useState([]),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false),
    [more, setMore] = useState(false)
  useEffect(() => {
    let active = true
    setOrders([])
    setError('')
    setBusy(true)
    load(resourceId)
      .then((rows) => {
        if (active) {
          setOrders(rows)
          setMore(rows.length === 20)
        }
      })
      .catch((e) => active && setError(commercialError(e)))
      .finally(() => active && setBusy(false))
    return () => {
      active = false
    }
  }, [resourceId, load, revision])
  async function next() {
    if (busy) return
    setBusy(true)
    try {
      const rows = await load(resourceId, orders.at(-1).createdAt)
      setOrders((prev) => [...prev, ...rows])
      setMore(rows.length === 20)
    } catch (e) {
      setError(commercialError(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <Box sx={{ mt: 3 }}>
      <Text as="h3" sx={{ fontSize: 2 }}>
        Histórico de contratações
      </Text>
      {error && <Flash variant="danger">{error}</Flash>}
      {!orders.length && !busy && <Text as="p">Nenhuma contratação ou cotação.</Text>}
      {GROUPS.map(([kind, heading]) => {
        const items = orders.filter((order) => statusLabel(order) === kind)
        if (!items.length) return null
        return (
          <Box key={kind} as="section" sx={{ mt: 3 }}>
            <Text as="h4" sx={{ fontSize: 1 }}>{heading}</Text>
            {items.map((order) => (
              <Box key={order.id} sx={{ my: 3, p: 2, bg: 'canvas.subtle', borderRadius: 2 }}>
                <Text as="p" sx={{ fontWeight: 'bold' }}>{statusLabel(order)}</Text>
                <Text as="p">{days(order.durationDays)} · {cash(order.totalCash)}</Text>
                <Text as="p" sx={{ fontSize: 0, color: 'fg.muted' }}>Criada em {commercialDate(order.createdAt)}</Text>
                {order.status === 'quoted' ? (
                  <Text as="p" sx={{ fontSize: 0 }}>Cotação válida até {commercialDate(order.quoteExpiresAt)}. Nenhum EvoCash debitado.</Text>
                ) : (
                  <>
                    <Text as="p">{order.status === 'reversed' ? 'Valor originalmente debitado' : 'Valor debitado'}: {cash(order.totalCash)}</Text>
                    {order.fulfilledAt && <Text as="p">Pagamento em {commercialDate(order.fulfilledAt)}</Text>}
                    {order.periodStart && order.periodEnd && <Text as="p">Período: {commercialDate(order.periodStart)} a {commercialDate(order.periodEnd)}</Text>}
                    {order.status === 'reversed' && <Text as="p">EvoCash devolvidos: {cash(order.totalCash)}{order.reversedAt ? ` · ${commercialDate(order.reversedAt)}` : ''}</Text>}
                  </>
                )}
                {['fulfilled', 'reversed'].includes(order.status) && (
                  <RefundSourceButton type="order" id={order.id} />
                )}
              </Box>
            ))}
          </Box>
        )
      })}
      {more && (
        <Button disabled={busy} onClick={next}>
          Mais contratos
        </Button>
      )}
    </Box>
  )
}
