import { useEffect, useRef, useState } from 'react'
import { readImageDimensions } from '../utils/imageDimensions'

// Decodifica um File/Blob selecionado para um ImageBitmap + uma URL de prévia, com os
// mesmos limites de segurança em ambos os editores de imagem (avatar e anúncio): rejeita
// dimensões/área absurdas antes de decodificar, nunca mantém o bitmap/URL além da vida do
// componente. Extraído de ProfileAvatarEditor.jsx para ser reaproveitado tal e qual pelo
// editor de imagem de anúncio, em vez de duplicar a mesma lógica de decodificação.
export function useDecodedImageSource(file, { maxDimension = 1600, maxMegapixels = 80_000_000 } = {}) {
  const [source, setSource] = useState(null)
  const [error, setError] = useState('')
  const mountedRef = useRef(true)

  useEffect(() => {
    mountedRef.current = true
    setSource(null)
    setError('')
    if (!file) return
    let active = true
    let url
    let bitmap
    async function decode() {
      try {
        const dimensions = await readImageDimensions(file)
        if (!active) return
        if (
          !dimensions ||
          !dimensions.width ||
          !dimensions.height ||
          dimensions.width * dimensions.height > maxMegapixels
        ) {
          throw new Error('Imagem grande demais ou inválida para processar com segurança.')
        }
        const resize =
          dimensions.width >= dimensions.height
            ? { resizeWidth: Math.min(dimensions.width, maxDimension) }
            : { resizeHeight: Math.min(dimensions.height, maxDimension) }
        bitmap = await createImageBitmap(file, { imageOrientation: 'from-image', ...resize })
        if (!active) {
          bitmap.close?.()
          bitmap = null
          return
        }
        if (bitmap.width * bitmap.height > maxDimension * maxDimension)
          throw new Error('Imagem grande demais para processar com segurança.')
        const preview = document.createElement('canvas')
        preview.width = bitmap.width
        preview.height = bitmap.height
        let previewBlob
        try {
          const context = preview.getContext('2d')
          if (!context) throw new Error('Não foi possível processar a imagem.')
          context.drawImage(bitmap, 0, 0)
          previewBlob = await new Promise((resolve) => preview.toBlob(resolve, 'image/png'))
        } finally {
          preview.width = preview.height = 0
        }
        if (!previewBlob) throw new Error('Não foi possível processar a imagem.')
        url = URL.createObjectURL(previewBlob)
        if (!active) {
          bitmap.close?.()
          URL.revokeObjectURL(url)
          bitmap = null
          url = null
          return
        }
        setSource({ bitmap, url })
      } catch (cause) {
        bitmap?.close?.()
        if (url) URL.revokeObjectURL(url)
        bitmap = null
        url = null
        if (active) setError(cause.message || 'Não foi possível ler essa imagem.')
      }
    }
    decode()
    return () => {
      active = false
      mountedRef.current = false
      bitmap?.close?.()
      if (url) URL.revokeObjectURL(url)
    }
  }, [file, maxDimension, maxMegapixels])

  return { source, error, mountedRef }
}
