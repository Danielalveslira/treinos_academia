import { useEffect, useRef, useState } from 'react'
import { readImageDimensions } from '../utils/imageDimensions'

// createImageBitmap(Blob) depende de um serviço de decodificação que falta em alguns
// navegadores restritos (confirmado em chromium-headless-shell, usado nos testes de CI; o
// mesmo pode faltar em WebViews embutidas) -- mas decodificar via <img> e rasterizar num
// canvas sempre funciona, pois aí já são pixels, não bytes crus a decodificar. canvas serve
// tal e qual um ImageBitmap para tudo que este arquivo e os editores fazem depois
// (drawImage, width/height; close() é opcional em ambos).
async function decodeToBitmap(file, width, height) {
  try {
    return await createImageBitmap(file, {
      imageOrientation: 'from-image',
      resizeWidth: width,
      resizeHeight: height,
    })
  } catch (cause) {
    const url = URL.createObjectURL(file)
    try {
      const img = new Image()
      await new Promise((resolve, reject) => {
        img.onload = resolve
        img.onerror = () => reject(cause)
        img.src = url
      })
      const canvas = document.createElement('canvas')
      canvas.width = width
      canvas.height = height
      const context = canvas.getContext('2d')
      if (!context) throw cause
      context.drawImage(img, 0, 0, width, height)
      return canvas
    } finally {
      URL.revokeObjectURL(url)
    }
  }
}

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
        const scale = Math.min(1, maxDimension / Math.max(dimensions.width, dimensions.height))
        const targetWidth = Math.max(1, Math.round(dimensions.width * scale))
        const targetHeight = Math.max(1, Math.round(dimensions.height * scale))
        bitmap = await decodeToBitmap(file, targetWidth, targetHeight)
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
