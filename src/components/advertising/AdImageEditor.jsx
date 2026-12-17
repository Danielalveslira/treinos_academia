import { useEffect, useRef, useState } from 'react'
import Cropper from 'react-easy-crop'
import { Button, Flash } from '@primer/react'
import { ModalSheet, ModalSheetFrame } from '../ModalSheet'
import { useDecodedImageSource } from '../../hooks/useDecodedImageSource'
import { validateImageFile } from '../../utils/imageCompression'
import {
  AD_IMAGE_ASPECT,
  AD_IMAGE_HEIGHT,
  AD_IMAGE_WIDTH,
  drawAdImageContained,
  drawAdImageCover,
  encodeAdImage,
} from '../../utils/adImageCrop'

export default function AdImageEditor({ file, onCancel, onConfirm }) {
  const { source, error: decodeError, mountedRef } = useDecodedImageSource(file)
  const [mode, setMode] = useState('contain')
  const [crop, setCrop] = useState({ x: 0, y: 0 })
  const [zoom, setZoom] = useState(1)
  const [rotation, setRotation] = useState(0)
  const [pixels, setPixels] = useState(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const previewRef = useRef(null)
  const lock = useRef(false)
  const invalid = validateImageFile(file)

  useEffect(() => {
    if (!source || !previewRef.current || (mode === 'crop' && !pixels)) return
    try {
      if (mode === 'contain') drawAdImageContained(previewRef.current, source.bitmap, rotation)
      else drawAdImageCover(previewRef.current, source.bitmap, pixels, rotation)
    } catch (cause) {
      setError(cause.message)
    }
  }, [source, mode, pixels, rotation])

  function reset() {
    setMode('contain')
    setCrop({ x: 0, y: 0 })
    setZoom(1)
    setRotation(0)
  }

  async function confirm() {
    if (lock.current || !source || invalid || (mode === 'crop' && !pixels)) return
    lock.current = true
    setBusy(true)
    setError('')
    const canvas = document.createElement('canvas')
    try {
      if (mode === 'contain') drawAdImageContained(canvas, source.bitmap, rotation)
      else drawAdImageCover(canvas, source.bitmap, pixels, rotation)
      const blob = await encodeAdImage(canvas)
      if (mountedRef.current) onConfirm(blob)
    } catch (cause) {
      if (mountedRef.current) setError(cause.message || 'Não foi possível processar a imagem.')
    } finally {
      canvas.width = canvas.height = 0
      lock.current = false
      if (mountedRef.current) setBusy(false)
    }
  }

  return (
    <ModalSheet onClose={() => !lock.current && onCancel()}>
      <ModalSheetFrame
        titleId="ad-image-editor-title"
        title="Ajustar imagem do anúncio"
        subtitle="A imagem completa é preservada por padrão. Arraste ou use os controles para criar outro enquadramento."
        onClose={() => !lock.current && onCancel()}
        closeDisabled={busy}
        className="ad-image-editor-sheet"
        footer={
          <div className="avatar-editor-actions">
            <Button type="button" disabled={busy} onClick={onCancel}>Cancelar</Button>
            <Button type="button" variant="primary" disabled={busy || !source || Boolean(invalid) || (mode === 'crop' && !pixels)} onClick={confirm}>
              {busy ? 'Processando…' : 'Confirmar imagem'}
            </Button>
          </div>
        }
      >
        {source ? (
          <>
            {mode === 'crop' && (
              <div className="ad-image-editor-crop" aria-label="Arraste para reposicionar a imagem" aria-busy={busy}>
                <Cropper
                  image={source.url}
                  crop={crop}
                  zoom={zoom}
                  rotation={rotation}
                  aspect={AD_IMAGE_ASPECT}
                  showGrid={false}
                  restrictPosition
                  onCropChange={setCrop}
                  onZoomChange={setZoom}
                  onCropAreaChange={(_, area) => setPixels(area)}
                />
              </div>
            )}
            <div className="ad-image-editor-preview">
              <canvas ref={previewRef} width={AD_IMAGE_WIDTH} height={AD_IMAGE_HEIGHT} aria-label="Prévia exata da imagem publicada" />
              <span>Prévia da imagem no feed</span>
            </div>
            <div className="avatar-editor-tools">
              <Button type="button" aria-pressed={mode === 'contain'} disabled={busy} onClick={() => setMode('contain')}>Imagem completa</Button>
              <Button type="button" aria-pressed={mode === 'crop'} disabled={busy} onClick={() => setMode('crop')}>Ajustar enquadramento</Button>
            </div>
            {mode === 'crop' && (
              <>
                <label className="avatar-editor-control">Zoom
                  <input type="range" min="1" max="3" step="0.01" value={zoom} disabled={busy} onChange={(e) => setZoom(Number(e.target.value))} />
                </label>
                <div className="avatar-editor-position">
                  <label>Horizontal <input type="range" min="-1000" max="1000" value={Math.round(crop.x)} disabled={busy} onChange={(e) => setCrop((v) => ({ ...v, x: Number(e.target.value) }))} /></label>
                  <label>Vertical <input type="range" min="-1000" max="1000" value={Math.round(crop.y)} disabled={busy} onChange={(e) => setCrop((v) => ({ ...v, y: Number(e.target.value) }))} /></label>
                </div>
              </>
            )}
            <div className="avatar-editor-tools">
              <Button type="button" disabled={busy} onClick={() => setRotation((v) => (v + 270) % 360)}>Girar à esquerda</Button>
              <Button type="button" disabled={busy} onClick={() => setRotation((v) => (v + 90) % 360)}>Girar à direita</Button>
              <Button type="button" disabled={busy} onClick={reset}>Restaurar original</Button>
            </div>
          </>
        ) : !decodeError && !invalid ? <p role="status">Preparando imagem…</p> : null}
        {(invalid || decodeError || error) && <Flash variant="danger" role="alert">{invalid || decodeError || error}</Flash>}
      </ModalSheetFrame>
    </ModalSheet>
  )
}
