import { UnsupportedImageError } from './imageCompression.js'

export function rotatedSize(width, height, degrees) {
  return degrees % 180 === 0 ? { width, height } : { width: height, height: width }
}

// react-easy-crop reports pixels in the rotated image's bounding box. Draws only that
// rectangle into an output canvas of the given size, never a full-size rotated canvas.
// Shared by the avatar editor (square output) and the ad image editor (16:9 output) --
// see avatarCrop.js and adImageCrop.js.
export function drawCroppedImage(canvas, bitmap, crop, degrees, outWidth, outHeight) {
  if (!crop || crop.width <= 0 || crop.height <= 0)
    throw new UnsupportedImageError('Recorte inválido.')
  const rotated = rotatedSize(bitmap.width, bitmap.height, degrees)
  const scale = outWidth / crop.width
  canvas.width = outWidth
  canvas.height = outHeight
  const context = canvas.getContext('2d')
  if (!context) throw new UnsupportedImageError('Não foi possível processar a imagem.')
  context.clearRect(0, 0, outWidth, outHeight)
  context.translate(
    -crop.x * scale + (rotated.width * scale) / 2,
    -crop.y * scale + (rotated.height * scale) / 2
  )
  context.rotate((degrees * Math.PI) / 180)
  context.drawImage(
    bitmap,
    (-bitmap.width * scale) / 2,
    (-bitmap.height * scale) / 2,
    bitmap.width * scale,
    bitmap.height * scale
  )
}

// Mostra a imagem inteira, sem cortar nenhuma borda: a imagem (já rotacionada) é
// encaixada inteira no quadro de saída, centralizada, com o fundo neutro preenchendo
// qualquer sobra nas laterais ou em cima/embaixo -- nunca distorce nem estica.
export function drawContainedImage(canvas, bitmap, degrees, outWidth, outHeight, background) {
  const rotated = rotatedSize(bitmap.width, bitmap.height, degrees)
  const scale = Math.min(outWidth / rotated.width, outHeight / rotated.height)
  canvas.width = outWidth
  canvas.height = outHeight
  const context = canvas.getContext('2d')
  if (!context) throw new UnsupportedImageError('Não foi possível processar a imagem.')
  context.clearRect(0, 0, outWidth, outHeight)
  if (background) {
    context.fillStyle = background
    context.fillRect(0, 0, outWidth, outHeight)
  }
  context.translate(outWidth / 2, outHeight / 2)
  context.rotate((degrees * Math.PI) / 180)
  context.drawImage(
    bitmap,
    (-bitmap.width * scale) / 2,
    (-bitmap.height * scale) / 2,
    bitmap.width * scale,
    bitmap.height * scale
  )
}

export async function encodeCanvasToWebp(
  canvas,
  { maxBytes, qualities = [0.84, 0.72, 0.6, 0.46, 0.32], tooLargeMessage }
) {
  for (const quality of qualities) {
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/webp', quality))
    if (!blob || blob.type !== 'image/webp') {
      throw new UnsupportedImageError(
        'Seu navegador não suporta WebP. Atualize-o e tente novamente.'
      )
    }
    if (blob.size <= maxBytes) return blob
  }
  throw new UnsupportedImageError(
    tooLargeMessage ||
      `A imagem compactada ultrapassou ${Math.round(maxBytes / (1024 * 1024))} MB. Escolha outra imagem.`
  )
}
