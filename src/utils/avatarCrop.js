import { UnsupportedImageError } from './imageCompression.js'
import { drawCroppedImage, encodeCanvasToWebp, rotatedSize } from './imageCropEncode.js'

export const AVATAR_SIZE = 320
export const AVATAR_MAX_BYTES = 1024 * 1024

export { rotatedSize }

// react-easy-crop reports pixels in the rotated image's bounding box. Draw only
// that rectangle into the small output canvas, avoiding a full-size rotated canvas.
export function drawAvatarCrop(canvas, bitmap, crop, degrees) {
  if (!crop || crop.width <= 0 || crop.height <= 0 || Math.abs(crop.width - crop.height) > 2)
    throw new UnsupportedImageError('Recorte inválido.')
  drawCroppedImage(canvas, bitmap, crop, degrees, AVATAR_SIZE, AVATAR_SIZE)
}

export async function encodeAvatarCrop(canvas) {
  return encodeCanvasToWebp(canvas, {
    maxBytes: AVATAR_MAX_BYTES,
    tooLargeMessage: 'A imagem compactada ultrapassou 1 MB. Escolha outra foto.',
  })
}
