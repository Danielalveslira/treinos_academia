import { drawContainedImage, drawCroppedImage, encodeCanvasToWebp, rotatedSize } from './imageCropEncode.js'

// 16:9, igual ao card real do feed (ver AdvertisingCreativePreview.jsx/SponsoredAdCard.jsx,
// que já usam width=640/height=360) -- o editor compõe exatamente o que será exibido, sem
// depender de object-fit para "adivinhar" um recorte depois.
export const AD_IMAGE_WIDTH = 640
export const AD_IMAGE_HEIGHT = 360
export const AD_IMAGE_ASPECT = AD_IMAGE_WIDTH / AD_IMAGE_HEIGHT
// Mesmo teto já aplicado em storefrontService.uploadStorefrontImage (IMAGE_TOO_LARGE):
// comprimir aqui não é a validação definitiva, só evita surpresa antes de enviar.
export const AD_IMAGE_MAX_BYTES = 1024 * 1024
// Fundo aplicado no card; os pixels transparentes do arquivo continuam transparentes.
export const AD_IMAGE_NEUTRAL_BACKGROUND = '#e9ecef'

export { rotatedSize }

export function drawAdImageCover(canvas, bitmap, crop, degrees) {
  if (Math.abs(crop.width / crop.height - AD_IMAGE_ASPECT) > 0.02)
    throw new Error('Enquadramento inválido para o espaço publicitário.')
  drawCroppedImage(canvas, bitmap, crop, degrees, AD_IMAGE_WIDTH, AD_IMAGE_HEIGHT)
}

export function drawAdImageContained(canvas, bitmap, degrees) {
  drawContainedImage(
    canvas,
    bitmap,
    degrees,
    AD_IMAGE_WIDTH,
    AD_IMAGE_HEIGHT,
    null
  )
}

export async function encodeAdImage(canvas) {
  return encodeCanvasToWebp(canvas, {
    maxBytes: AD_IMAGE_MAX_BYTES,
    tooLargeMessage: 'A imagem compactada ultrapassou 1 MB. Escolha outra imagem.',
  })
}
