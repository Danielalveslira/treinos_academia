import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  AD_IMAGE_HEIGHT,
  AD_IMAGE_MAX_BYTES,
  AD_IMAGE_WIDTH,
  drawAdImageContained,
  drawAdImageCover,
  encodeAdImage,
} from './adImageCrop.js'

function fakeCanvas() {
  const calls = []
  return {
    calls,
    getContext: () => ({
      clearRect: (...args) => calls.push(['clear', ...args]),
      fillRect: (...args) => calls.push(['fillRect', ...args]),
      translate: (...args) => calls.push(['translate', ...args]),
      rotate: (...args) => calls.push(['rotate', ...args]),
      drawImage: (...args) => calls.push(['draw', ...args]),
      set fillStyle(value) {
        calls.push(['fillStyle', value])
      },
    }),
  }
}

test('cobrir (cover) preenche o quadro 16:9 real do feed, igual ao card publicado', () => {
  const canvas = fakeCanvas()
  drawAdImageCover(canvas, { width: 1200, height: 1200 }, { x: 0, y: 0, width: 1200, height: 675 }, 0)
  assert.equal(canvas.width, AD_IMAGE_WIDTH)
  assert.equal(canvas.height, AD_IMAGE_HEIGHT)
  assert.equal(canvas.calls.at(-1)[0], 'draw')
})

test('imagem completa (contain) nunca corta e preserva pixels transparentes', () => {
  // Fonte quadrada num quadro 16:9: a largura é o limite (640), sobra espaço em cima/embaixo.
  const canvas = fakeCanvas()
  const bitmap = { width: 1000, height: 1000 }
  drawAdImageContained(canvas, bitmap, 0)
  assert.equal(canvas.width, AD_IMAGE_WIDTH)
  assert.equal(canvas.height, AD_IMAGE_HEIGHT)
  assert.equal(canvas.calls.some((c) => c[0] === 'fillRect'), false, 'não substitui transparência por fundo opaco')
  const draw = canvas.calls.at(-1)
  assert.equal(draw[0], 'draw')
  const [, , , , drawnWidth, drawnHeight] = draw
  assert.ok(drawnWidth <= AD_IMAGE_WIDTH + 1e-9 && drawnHeight <= AD_IMAGE_HEIGHT + 1e-9, 'nunca ultrapassa o quadro')
  assert.ok(
    Math.abs(drawnWidth - AD_IMAGE_WIDTH) < 1e-9 || Math.abs(drawnHeight - AD_IMAGE_HEIGHT) < 1e-9,
    'pelo menos uma dimensão encosta exatamente na borda do quadro (ajuste máximo sem cortar)'
  )
})

test('imagem completa recalcula o encaixe depois de girar 90 graus', () => {
  // Fonte bem larga (1600x400): sem girar, a altura é o limite; girada 90°, vira
  // 400x1600 e a LARGURA passa a ser o limite -- a escala deve mudar de verdade.
  const flat = fakeCanvas()
  drawAdImageContained(flat, { width: 1600, height: 400 }, 0)
  const flatDraw = flat.calls.at(-1)
  const rotated = fakeCanvas()
  drawAdImageContained(rotated, { width: 1600, height: 400 }, 90)
  const rotatedDraw = rotated.calls.at(-1)
  assert.notEqual(flatDraw[4], rotatedDraw[4], 'girar muda a escala calculada, não é um no-op')
  assert.ok(rotated.calls.some((c) => c[0] === 'rotate' && Math.abs(c[1] - Math.PI / 2) < 1e-9))
})

test('imagem completa preserva proporções vertical, horizontal e quadrada', () => {
  for (const bitmap of [
    { width: 400, height: 1200 },
    { width: 1200, height: 400 },
    { width: 800, height: 800 },
  ]) {
    const canvas = fakeCanvas()
    drawAdImageContained(canvas, bitmap, 0)
    const draw = canvas.calls.at(-1)
    assert.equal(draw[0], 'draw')
    assert.ok(draw[4] <= AD_IMAGE_WIDTH && draw[5] <= AD_IMAGE_HEIGHT)
    assert.ok(Math.abs(draw[4] / draw[5] - bitmap.width / bitmap.height) < 1e-9)
  }
})

test('codificador da imagem de anúncio aplica o teto de 1 MB do pipeline existente', async () => {
  const qualities = []
  const canvas = {
    toBlob(callback, type, quality) {
      qualities.push(quality)
      callback({ type, size: quality > 0.72 ? 2 * 1024 * 1024 : 700_000 })
    },
  }
  const blob = await encodeAdImage(canvas)
  assert.equal(blob.size, 700_000)
  assert.ok(blob.size <= AD_IMAGE_MAX_BYTES)
})
