import { useEffect, useState } from 'react'
import { Box, Button, Flash, Text } from '@primer/react'
import { getAdvertiserAdvertisingOperations, getAdvertisingRevisions } from '../../services/advertisingService'
import { commercialDate, commercialError } from '../../utils/commercial'
import StorefrontImage from '../StorefrontImage'

const LABELS = {
  create: 'Anúncio criado', submit: 'Enviado para aprovação', approve: 'Aprovado',
  reject: 'Reprovado', admin_suspend: 'Suspenso pela administração', suspend: 'Suspenso',
  suspend_pause_limit: 'Suspenso por limite de pausas', advertiser_pause: 'Pausado pelo anunciante',
  advertiser_resume: 'Retomado pelo anunciante', resume: 'Retomado pela administração',
  advertising_suspension_recovered: 'Suspensão revisada', archive: 'Arquivado',
}
const ACTORS = { self: 'Você', other: 'Responsável autorizado pela conta', admin: 'Equipe Evolutus' }
const FIELDS = [
  ['title', 'Título'], ['description', 'Descrição'], ['destination', 'Link de destino'], ['media_id', 'Imagem'],
]

function RevisionDetails({ current, previous }) {
  const changes = FIELDS.filter(([key]) => !previous || current[key] !== previous[key])
  if (!changes.length) return <Text as="p">Sem diferenças registradas nesta versão.</Text>
  return changes.map(([key, label]) => (
    <Box key={key} sx={{ mt: 2, overflowWrap: 'anywhere' }}>
      <Text as="strong">{label}</Text>
      {previous && <Text as="p" sx={{ color: 'fg.muted' }}>Anterior: {key === 'media_id' ? (previous[key] ? 'Imagem selecionada' : 'Sem imagem') : (previous[key] || 'Vazio')}</Text>}
      {key === 'media_id' && previous?.[key] && <StorefrontImage id={previous[key]} size={120} />}
      <Text as="p">Atual: {key === 'media_id' ? (current[key] ? 'Imagem selecionada' : 'Sem imagem') : (current[key] || 'Vazio')}</Text>
      {key === 'media_id' && current[key] && <StorefrontImage id={current[key]} size={120} />}
    </Box>
  ))
}

export default function AdChangesTimeline({ adId }) {
  const [operations, setOperations] = useState(null)
  const [revisions, setRevisions] = useState(null)
  const [error, setError] = useState('')
  const [loadingMore, setLoadingMore] = useState(false)
  const [hasMore, setHasMore] = useState(false)
  const [open, setOpen] = useState(null)

  useEffect(() => {
    let active = true
    Promise.all([getAdvertiserAdvertisingOperations(adId), getAdvertisingRevisions(adId)])
      .then(([events, versions]) => {
        if (active) { setOperations(events); setRevisions(versions); setHasMore(events.length === 20) }
      })
      .catch((cause) => { if (active) setError(commercialError(cause)) })
    return () => { active = false }
  }, [adId])

  async function more() {
    if (loadingMore || !operations?.length) return
    setLoadingMore(true)
    try {
      const page = await getAdvertiserAdvertisingOperations(adId, operations.at(-1).id)
      setOperations((old) => [...old, ...page])
      setHasMore(page.length === 20)
    } catch (cause) { setError(commercialError(cause)) }
    finally { setLoadingMore(false) }
  }

  if (error && !operations) return <Flash variant="danger">{error}</Flash>
  if (!operations || !revisions) return <Text as="p" role="status">Carregando alterações…</Text>
  const events = [
    ...operations.map((item) => ({ ...item, kind: 'operation', when: item.occurredAt })),
    ...revisions.map((item) => ({ ...item, kind: 'revision', when: item.submitted_at, id: `r${item.version}` })),
  ].sort((a, b) => new Date(b.when) - new Date(a.when) || String(b.id).localeCompare(String(a.id)))
  return (
    <Box as="section" aria-label="Linha do tempo do anúncio" sx={{ minWidth: 0 }}>
      {error && <Flash variant="danger">{error}</Flash>}
      {!events.length && <Text as="p">Nenhuma alteração registrada ainda.</Text>}
      <ol className="ad-changes-timeline">
        {events.map((event) => {
          const previous = event.kind === 'revision'
            ? revisions.find((item) => Number(item.version) < Number(event.version)) : null
          const title = event.kind === 'revision' ? 'Conteúdo registrado para análise' : (LABELS[event.action] || 'Alteração registrada')
          return (
            <li key={`${event.kind}-${event.id}`}>
              <Text as="p" sx={{ fontWeight: 'bold' }}>{title}</Text>
              <Text as="p" sx={{ fontSize: 0, color: 'fg.muted' }}>
                {commercialDate(event.when)} · {event.kind === 'revision' ? 'Versão enviada' : (ACTORS[event.actorKind] || 'Responsável não identificado')}
              </Text>
              {event.kind === 'operation' && event.reason && <Text as="p" sx={{ overflowWrap: 'anywhere' }}>Motivo: {event.reason}</Text>}
              {event.kind === 'revision' && (
                <>
                  <Button size="small" type="button" aria-expanded={open === event.id} onClick={() => setOpen(open === event.id ? null : event.id)}>
                    {open === event.id ? 'Ocultar diferenças' : 'Ver diferenças'}
                  </Button>
                  {open === event.id && <RevisionDetails current={event} previous={previous} />}
                </>
              )}
            </li>
          )
        })}
      </ol>
      {hasMore && <Button disabled={loadingMore} onClick={more}>Carregar registros anteriores</Button>}
    </Box>
  )
}
