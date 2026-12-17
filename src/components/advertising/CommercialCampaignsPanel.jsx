import { useCallback, useEffect, useRef, useState } from 'react'
import { Box, Button, Dialog, Flash, FormControl, Heading, Label, Spinner, Text, TextInput } from '@primer/react'
import StorefrontImage from '../StorefrontImage'
import {
  getAdvertisingCampaigns,
  getAdvertisingOperations,
  resumeAdvertisingCampaign,
  adminSuspendAdvertisingCampaign,
} from '../../services/advertisingService'
import { reauthenticatePricingAdmin } from '../../services/evocashPricingService'
import { AuthCaptcha } from '../AuthCaptcha'
import { authCaptchaRequired, takeCaptchaToken } from '../../utils/authCaptcha'
import { commercialDate, commercialError } from '../../utils/commercial'
import { deriveAdStatus } from '../../utils/advertisingStatus'
import { placementsSummary } from '../../utils/placementLabels'

const OPERATION_LABELS = {
  advertiser_pause: 'Pausado pelo anunciante',
  advertiser_resume: 'Retomado pelo anunciante',
  suspend_pause_limit: 'Suspenso pelo limite de pausas',
  admin_suspend: 'Suspenso pela administração',
  advertising_suspension_recovered: 'Pausa antiga recuperada',
  suspend: 'Suspenso pela administração',
  resume: 'Liberado pela administração',
  approve: 'Aprovado',
  reject: 'Reprovado',
  archive: 'Arquivado',
}

// Anúncios de usuários (comerciais) já contratados -- aprovação/reprovação de novas
// campanhas fica na fila de Aprovações (ApprovalsQueue.jsx); aqui só a veiculação do que já
// foi aprovado (suspender/liberar), extraído de AdvertisingAdmin.jsx (que agora é só
// "Espaços e preços") para unificar visualmente com os anúncios institucionais em
// AdminSponsoredAds.jsx > Anúncios (seção 6.1 do prompt de simplificação).
export default function CommercialCampaignsPanel() {
  const [campaigns, setCampaigns] = useState(null)
  const [operations, setOperations] = useState(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [dialog, setDialog] = useState(null)
  const [reason, setReason] = useState('')
  const [password, setPassword] = useState('')
  const lock = useRef(false)
  const captcha = useRef(null)
  const [captchaVerified, setCaptchaVerified] = useState(!authCaptchaRequired)

  const refresh = useCallback(async () => {
    setCampaigns(await getAdvertisingCampaigns(null))
  }, [])
  useEffect(() => {
    let live = true
    getAdvertisingCampaigns(null)
      .then((rows) => live && setCampaigns(rows))
      .catch((e) => live && setError(commercialError(e)))
    return () => {
      live = false
    }
  }, [])

  function openDialog(kind, target) {
    setDialog({ kind, target })
    setReason('')
    setPassword('')
    setError('')
  }

  async function confirm(work) {
    if (lock.current) return
    lock.current = true
    setBusy(true)
    setError('')
    try {
      if (reason.trim().length < 5)
        throw new Error('Informe uma justificativa de pelo menos cinco caracteres.')
      await reauthenticatePricingAdmin(password, takeCaptchaToken(captcha))
      await work()
      setDialog(null)
      setPassword('')
      await refresh()
    } catch (e) {
      setError(commercialError(e))
    } finally {
      captcha.current?.reset()
      lock.current = false
      setBusy(false)
    }
  }

  const activeCampaigns = (campaigns || []).filter(
    (c) => c.expires_at && ['approved', 'suspended'].includes(c.moderation_state)
  )

  return (
    <Box>
      <Text as="p" sx={{ color: 'fg.muted', fontSize: 0, mb: 3 }}>
        Aprovação e reprovação de novas campanhas ficam na fila de Aprovações. Aqui só a
        veiculação do que já foi aprovado.
      </Text>
      {error && <Flash variant="danger">{error}</Flash>}
      {!campaigns && !error && <Spinner aria-label="Carregando anúncios comerciais" />}
      {campaigns && activeCampaigns.length === 0 && (
        <Text as="p">Nenhum anúncio de usuário contratado agora.</Text>
      )}
      {activeCampaigns.map((c) => (
        <Box
          key={c.ad_id}
          sx={{ border: '1px solid', borderColor: 'border.default', borderRadius: 2, p: 3, my: 2 }}
        >
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 2, flexWrap: 'wrap' }}>
            <Heading as="h3" sx={{ fontSize: 2, m: 0 }}>
              {c.title}
            </Heading>
            <Label variant="attention">Usuário</Label>
            <Label
              variant={
                c.moderation_state === 'suspended'
                  ? 'danger'
                  : c.advertiser_paused
                    ? 'attention'
                    : 'success'
              }
            >
              {deriveAdStatus(c).label}
            </Label>
          </Box>
          <Text as="p" sx={{ color: 'fg.muted' }}>
            {c.partner_name}
            {c.placements?.length > 0 && ` · ${placementsSummary(c.placements)}`}
          </Text>
          {c.expires_at && (
            <Text as="p" sx={{ fontSize: 0, color: 'fg.muted' }}>
              {commercialDate(c.starts_at)} até {commercialDate(c.expires_at)}
            </Text>
          )}
          <Text as="p" sx={{ fontSize: 0, color: 'fg.muted' }}>
            Pausas utilizadas: {c.pauses_used ?? 0} de 3
            {c.remaining_seconds != null &&
              ` · ${Math.ceil(c.remaining_seconds / 86400)} dia(s) restante(s)`}
          </Text>
          {c.moderation_state === 'suspended' && (
            <Text as="p" sx={{ fontSize: 0, color: 'fg.muted' }}>
              Origem:{' '}
              {c.suspension_origin === 'pause_limit'
                ? 'limite de pausas'
                : c.suspension_origin === 'admin'
                  ? 'administração'
                  : 'revisão administrativa necessária'}
              {c.suspension_reason && ` · ${c.suspension_reason}`}
            </Text>
          )}
          {c.media_id && <StorefrontImage id={c.media_id} size={120} />}
          <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 2, mt: 2 }}>
            {c.moderation_state === 'suspended' ? (
              <Button disabled={busy} onClick={() => openDialog('resume', c)}>
                Liberar anúncio
              </Button>
            ) : (
              <Button disabled={busy} onClick={() => openDialog('suspend', c)}>
                Suspender anúncio
              </Button>
            )}
          </Box>
        </Box>
      ))}
      {campaigns?.length > 0 && campaigns.length % 20 === 0 && (
        <Button
          onClick={async () => {
            try {
              const more = await getAdvertisingCampaigns(null, campaigns.at(-1).ad_id)
              setCampaigns([...campaigns, ...more])
            } catch (e) {
              setError(commercialError(e))
            }
          }}
        >
          Carregar mais campanhas
        </Button>
      )}

      <Heading as="h2" sx={{ fontSize: 2, mt: 4 }}>
        Histórico de operações
      </Heading>
      <Button
        sx={{ my: 3 }}
        onClick={async () => {
          try {
            setOperations(operations ? null : await getAdvertisingOperations())
          } catch (e) {
            setError(commercialError(e))
          }
        }}
      >
        {operations ? 'Ocultar histórico' : 'Ver histórico'}
      </Button>
      {operations?.map((o) => (
        <Box key={o.id} sx={{ p: 2, borderBottom: '1px solid', borderColor: 'border.default' }}>
          <Text as="p">
            {OPERATION_LABELS[o.action] || o.action} · {o.reason}
          </Text>
          <Text as="p">{o.occurred_at}</Text>
        </Box>
      ))}
      {operations?.length > 0 && operations.length % 30 === 0 && (
        <Button
          onClick={async () => {
            try {
              setOperations([...operations, ...(await getAdvertisingOperations(operations.at(-1).id))])
            } catch (e) {
              setError(commercialError(e))
            }
          }}
        >
          Carregar mais operações
        </Button>
      )}

      {dialog && (
        <Dialog
          title={dialog.kind === 'suspend' ? 'Suspender anúncio' : 'Liberar anúncio'}
          onClose={() => {
            if (!busy) setDialog(null)
          }}
          width="large"
        >
          <Box sx={{ p: 3 }}>
            <Text as="p">
              {dialog.target.title} · {dialog.target.partner_name}
            </Text>
            <FormControl sx={{ mt: 2 }} required disabled={busy}>
              <FormControl.Label>Justificativa da operação</FormControl.Label>
              <TextInput block maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />
            </FormControl>
            <FormControl sx={{ mt: 2 }} required disabled={busy}>
              <FormControl.Label>Confirme sua senha</FormControl.Label>
              <TextInput
                block
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </FormControl>
            <AuthCaptcha ref={captcha} onVerifiedChange={setCaptchaVerified} />
            {error && (
              <Flash variant="danger" sx={{ mt: 2 }}>
                {error}
              </Flash>
            )}
            <Box sx={{ display: 'flex', gap: 2, mt: 3 }}>
              <Button disabled={busy} onClick={() => setDialog(null)}>
                Cancelar
              </Button>
              <Button
                variant="primary"
                disabled={busy || reason.trim().length < 5 || !password || !captchaVerified}
                onClick={() =>
                  confirm(() =>
                    dialog.kind === 'suspend'
                      ? adminSuspendAdvertisingCampaign(dialog.target.ad_id, reason)
                      : resumeAdvertisingCampaign(dialog.target.ad_id, dialog.target.approved_version, reason)
                  )
                }
              >
                {busy ? 'Enviando…' : 'Confirmar'}
              </Button>
            </Box>
          </Box>
        </Dialog>
      )}
    </Box>
  )
}
