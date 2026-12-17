import { useCallback, useEffect, useRef, useState } from 'react'
import { Box, Button, Checkbox, Dialog, Flash, FormControl, Heading, Label, Spinner, Text, TextInput } from '@primer/react'
import {
  configureAdvertisingPlacement,
  getAdvertisingInventory,
  setAdvertisingNetwork,
} from '../services/advertisingService'
import { publishCommercialPrice } from '../services/commercialService'
import { reauthenticatePricingAdmin } from '../services/evocashPricingService'
import { AuthCaptcha } from './AuthCaptcha'
import { authCaptchaRequired, takeCaptchaToken } from '../utils/authCaptcha'
import { commercialError, validCommercialPrice } from '../utils/commercial'

// Espaços e preços (seção 6.2 do prompt de simplificação): capacidade, vendas, veiculação
// E o preço vigente de cada espaço, com edição direta -- reaproveitando a mesma RPC de
// publicação de preço já usada no motor comercial (Financeiro), só com um atalho mais
// conveniente aqui. A gestão de anúncios em si (aprovar/reprovar/suspender) vive na aba
// Anúncios de AdminSponsoredAds.jsx (institucionais + comerciais já unificados lá).
export default function AdvertisingAdmin() {
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [dialog, setDialog] = useState(null)
  const [form, setForm] = useState({})
  const [reason, setReason] = useState('')
  const [password, setPassword] = useState('')
  const lock = useRef(false)
  const captcha = useRef(null)
  const [captchaVerified, setCaptchaVerified] = useState(!authCaptchaRequired)

  const refresh = useCallback(async () => {
    setData({ inventory: await getAdvertisingInventory() })
  }, [])
  useEffect(() => {
    let live = true
    getAdvertisingInventory()
      .then((inventory) => {
        if (live) setData({ inventory })
      })
      .catch((e) => {
        if (live) setError(commercialError(e))
      })
    return () => {
      live = false
    }
  }, [])

  function openDialog(kind, target, values = {}) {
    setDialog({ kind, target, requestId: crypto.randomUUID() })
    setForm({ ...values })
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

  const priceInvalid =
    dialog?.kind === 'price' && !validCommercialPrice(form.price, form.minDays, form.maxDays)

  return (
    <Box sx={{ minWidth: 0, overflowWrap: 'anywhere' }}>
      <Heading as="h2" sx={{ fontSize: 2 }}>
        Espaços e preços
      </Heading>
      <Text as="p">
        Reduzir o limite de anúncios simultâneos não cancela contratos vigentes. Pausar novas
        contratações preserva a veiculação já contratada; desligar a veiculação gera registro
        operacional.
      </Text>
      {error && <Flash variant="danger">{error}</Flash>}
      {!data && !error && <Spinner />}
      {data?.inventory.placements.map((p) => (
        <Box
          key={`${p.code}:${p.revision}`}
          sx={{ border: '1px solid', borderColor: 'border.default', borderRadius: 2, p: 3, my: 2 }}
        >
          <Heading as="h3" sx={{ fontSize: 2 }}>
            {p.name}
          </Heading>
          <Text as="p" sx={{ color: 'fg.muted' }}>
            {p.description}
          </Text>
          <Box sx={{ display: 'flex', gap: 2, flexWrap: 'wrap', my: 2 }}>
            <Label>Limite: {p.capacity} simultâneos</Label>
            <Label>{p.activeContracts || 0} campanhas com contrato vigente</Label>
            <Label variant={p.sales_enabled ? 'success' : 'default'}>
              {p.sales_enabled ? 'Aceitando novas compras' : 'Novas compras desativadas'}
            </Label>
            <Label variant={p.delivery_enabled ? 'success' : 'danger'}>
              {p.delivery_enabled ? 'Exibição dos contratos permitida' : 'Exibição dos contratos desligada'}
            </Label>
          </Box>
          <Box sx={{ p: 2, bg: 'canvas.subtle', borderRadius: 2, mb: 2 }}>
            {p.tariff?.price ? (
              <Text as="p">
                Preço vigente: {p.tariff.price} EvoCash/dia · {p.tariff.minDays} a {p.tariff.maxDays} dias
              </Text>
            ) : (
              <Text as="p" sx={{ color: 'fg.muted' }}>
                Sem preço publicado para este espaço.
              </Text>
            )}
            {p.futureTariff?.price && (
              <Text as="p" sx={{ fontSize: 0, color: 'fg.muted' }}>
                Próximo preço agendado: {p.futureTariff.price} EvoCash/dia a partir de{' '}
                {new Date(p.futureTariff.activeFrom).toLocaleDateString('pt-BR')}
              </Text>
            )}
          </Box>
          <Box sx={{ display: 'flex', gap: 2, flexWrap: 'wrap' }}>
            <Button
              disabled={busy}
              onClick={() =>
                openDialog('placement', p, {
                  capacity: String(p.capacity),
                  salesEnabled: p.sales_enabled,
                  deliveryEnabled: p.delivery_enabled,
                })
              }
            >
              Configurar
            </Button>
            {p.tariff && (
              <Button
                disabled={busy}
                onClick={() =>
                  openDialog('price', p, {
                    price: p.tariff.price || '',
                    minDays: p.tariff.minDays || '',
                    maxDays: p.tariff.maxDays || '',
                    activeFrom: '',
                  })
                }
              >
                Editar preço
              </Button>
            )}
          </Box>
        </Box>
      ))}
      {data && (
        <Box sx={{ border: '1px solid', borderColor: 'border.default', borderRadius: 2, p: 3, my: 2 }}>
          <Heading as="h3" sx={{ fontSize: 2 }}>
            Posicionamentos do pacote global
          </Heading>
          <Text as="p" sx={{ color: 'fg.muted' }}>
            Mudanças valem só para novas campanhas; contratos já preparados preservam seu conjunto.
          </Text>
          <Text as="p">
            {data.inventory.networkPlacements
              .map((code) => data.inventory.placements.find((p) => p.code === code)?.name || code)
              .join(' · ') || 'Nenhum posicionamento selecionado.'}
          </Text>
          <Button
            disabled={busy}
            onClick={() => openDialog('network', null, { codes: data.inventory.networkPlacements })}
          >
            Configurar pacote global
          </Button>
        </Box>
      )}

      {dialog && (
        <Dialog
          title={
            dialog.kind === 'placement'
              ? `Configurar ${dialog.target.name}`
              : dialog.kind === 'network'
                ? 'Pacote global'
                : `Editar preço · ${dialog.target.name}`
          }
          onClose={() => {
            if (!busy) setDialog(null)
          }}
          width="large"
        >
          <Box sx={{ p: 3 }}>
            {dialog.kind === 'placement' && (
              <>
                <FormControl sx={{ mb: 2 }} disabled={busy}>
                  <FormControl.Label>Campanhas simultâneas por contexto</FormControl.Label>
                  <TextInput
                    block
                    inputMode="numeric"
                    value={form.capacity ?? ''}
                    onChange={(e) => setForm({ ...form, capacity: e.target.value })}
                  />
                </FormControl>
                <FormControl sx={{ mb: 2 }} disabled={busy}>
                  <Checkbox
                    checked={Boolean(form.salesEnabled)}
                    onChange={(e) => setForm({ ...form, salesEnabled: e.target.checked })}
                  />
                  <FormControl.Label>Aceitar novas contratações</FormControl.Label>
                  <FormControl.Caption>
                    Controla só a venda de novos períodos. Não afeta contratos já vigentes.
                  </FormControl.Caption>
                </FormControl>
                <FormControl sx={{ mb: 2 }} disabled={busy}>
                  <Checkbox
                    checked={Boolean(form.deliveryEnabled)}
                    onChange={(e) => setForm({ ...form, deliveryEnabled: e.target.checked })}
                  />
                  <FormControl.Label>Permitir exibição</FormControl.Label>
                  <FormControl.Caption>
                    Controla a entrega dos anúncios já aprovados neste espaço.
                  </FormControl.Caption>
                </FormControl>
                {!form.deliveryEnabled && dialog.target.activeContracts > 0 && (
                  <Flash variant="warning" sx={{ mb: 2 }}>
                    <Text as="p">
                      Desligar a exibição interrompe {dialog.target.activeContracts} campanha(s) com
                      contrato vigente. Nenhum estorno ou prazo adicional é automático.
                    </Text>
                    {dialog.target.affectedCampaigns?.map((campaign) => (
                      <Text as="p" key={campaign.id}>
                        {campaign.title} · {campaign.id}
                      </Text>
                    ))}
                    {dialog.target.activeContracts > (dialog.target.affectedCampaigns?.length || 0) && (
                      <Text as="p">A lista mostra apenas as primeiras 20 campanhas afetadas.</Text>
                    )}
                  </Flash>
                )}
              </>
            )}
            {dialog.kind === 'network' && (
              <>
                {data.inventory.placements
                  .filter((p) => ['banner', 'feed'].includes(p.content_type))
                  .map((p) => (
                    <FormControl key={p.code} sx={{ mb: 2 }} disabled={busy}>
                      <Checkbox
                        checked={(form.codes || []).includes(p.code)}
                        onChange={(e) =>
                          setForm({
                            ...form,
                            codes: e.target.checked
                              ? [...(form.codes || []), p.code]
                              : (form.codes || []).filter((c) => c !== p.code),
                          })
                        }
                      />
                      <FormControl.Label>{p.name}</FormControl.Label>
                    </FormControl>
                  ))}
              </>
            )}
            {dialog.kind === 'price' && (
              <>
                <Text as="p" sx={{ color: 'fg.muted', mb: 2 }}>
                  Revisão vigente: {dialog.target.tariff.revision}. Publicar um novo preço nunca
                  altera contratos já confirmados.
                </Text>
                <FormControl sx={{ mb: 2 }} disabled={busy}>
                  <FormControl.Label>Preço por dia (EvoCash)</FormControl.Label>
                  <TextInput
                    block
                    inputMode="numeric"
                    value={form.price ?? ''}
                    onChange={(e) => setForm({ ...form, price: e.target.value })}
                  />
                </FormControl>
                <Box sx={{ display: 'flex', gap: 2 }}>
                  <FormControl sx={{ mb: 2, flex: 1 }} disabled={busy}>
                    <FormControl.Label>Dias mínimos</FormControl.Label>
                    <TextInput
                      block
                      inputMode="numeric"
                      value={form.minDays ?? ''}
                      onChange={(e) => setForm({ ...form, minDays: e.target.value })}
                    />
                  </FormControl>
                  <FormControl sx={{ mb: 2, flex: 1 }} disabled={busy}>
                    <FormControl.Label>Dias máximos</FormControl.Label>
                    <TextInput
                      block
                      inputMode="numeric"
                      value={form.maxDays ?? ''}
                      onChange={(e) => setForm({ ...form, maxDays: e.target.value })}
                    />
                  </FormControl>
                </Box>
                <FormControl sx={{ mb: 2 }} disabled={busy}>
                  <FormControl.Label>Vigente a partir de (opcional)</FormControl.Label>
                  <TextInput
                    block
                    type="datetime-local"
                    value={form.activeFrom ?? ''}
                    onChange={(e) => setForm({ ...form, activeFrom: e.target.value })}
                  />
                  <FormControl.Caption>Em branco, passa a valer imediatamente.</FormControl.Caption>
                </FormControl>
              </>
            )}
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
                disabled={
                  busy ||
                  reason.trim().length < 5 ||
                  !password ||
                  !captchaVerified ||
                  (dialog.kind === 'placement' && !/^(0|[1-9][0-9]?|100)$/.test(form.capacity)) ||
                  priceInvalid
                }
                onClick={() =>
                  confirm(() => {
                    if (dialog.kind === 'placement')
                      return configureAdvertisingPlacement(dialog.target, { ...form, reason })
                    if (dialog.kind === 'network')
                      return setAdvertisingNetwork(form.codes || [], data.inventory.networkRevision, reason)
                    return publishCommercialPrice({
                      code: dialog.target.tariff.code,
                      revision: dialog.target.tariff.revision,
                      price: form.price,
                      minDays: form.minDays,
                      maxDays: form.maxDays,
                      activeFrom: form.activeFrom ? new Date(form.activeFrom).toISOString() : null,
                      requestId: dialog.requestId,
                      reason,
                      confirm: true,
                    })
                  })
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
