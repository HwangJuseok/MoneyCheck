// Image preparation for Tesseract: decode (EXIF orientation applied), rescale to a text size Tesseract
// reads well, grayscale, invert dark-mode screenshots, stretch contrast, and optionally binarize
// (Sauvola adaptive or Otsu). Runs on OffscreenCanvas when available.

export type Canvas = HTMLCanvasElement | OffscreenCanvas
type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D

export interface PrepareOptions {
  /** Longest side after scaling (big photos are reduced to this). */
  maxLongSide: number
  /** Images whose shorter side is below this are upscaled (screenshots at 1×). */
  minShortSide: number
  maxUpscale: number
}

export const DEFAULT_PREPARE: PrepareOptions = { maxLongSide: 3000, minShortSide: 800, maxUpscale: 2 }

export interface PreparedImage {
  /** Normalized grayscale (dark text on light background). */
  gray: Canvas
  width: number
  height: number
  /** True when the source was light-on-dark and got inverted. */
  inverted: boolean
  scale: number
}

function makeCanvas(width: number, height: number): Canvas {
  if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(width, height)
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  return canvas
}

function context(canvas: Canvas): Ctx {
  const ctx = canvas.getContext('2d', { willReadFrequently: true }) as Ctx | null
  if (!ctx) throw new Error('2D canvas unavailable')
  return ctx
}

/** Decodes an image file; EXIF orientation is applied. */
export async function decodeImage(file: Blob): Promise<ImageBitmap | HTMLImageElement> {
  try {
    return await createImageBitmap(file, { imageOrientation: 'from-image' })
  } catch {
    const url = URL.createObjectURL(file)
    try {
      const img = new Image()
      img.decoding = 'async'
      img.src = url
      await img.decode()
      return img
    } finally {
      URL.revokeObjectURL(url)
    }
  }
}

export function chooseScale(width: number, height: number, opts: PrepareOptions = DEFAULT_PREPARE): number {
  const long = Math.max(width, height)
  const short = Math.min(width, height)
  let scale = 1
  if (short < opts.minShortSide) scale = Math.min(opts.maxUpscale, opts.minShortSide / short)
  // Cap big photos, but keep the short side of narrow images (tall scroll captures) at least minShortSide.
  if (long * scale > opts.maxLongSide) scale = Math.max(opts.maxLongSide / long, Math.min(scale, opts.minShortSide / short))
  return scale
}

export function prepareImage(source: ImageBitmap | HTMLImageElement, opts: PrepareOptions = DEFAULT_PREPARE): PreparedImage {
  const sw = 'naturalWidth' in source ? source.naturalWidth : source.width
  const sh = 'naturalHeight' in source ? source.naturalHeight : source.height
  const scale = chooseScale(sw, sh, opts)
  const width = Math.max(1, Math.round(sw * scale))
  const height = Math.max(1, Math.round(sh * scale))
  const canvas = makeCanvas(width, height)
  const ctx = context(canvas)
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, width, height)
  ctx.drawImage(source, 0, 0, width, height)

  const image = ctx.getImageData(0, 0, width, height)
  const gray = toGray(image.data)
  const inverted = normalizeGray(gray, centerMedian(gray, width, height))
  writeGray(image, gray)
  ctx.putImageData(image, 0, 0)
  return { gray: canvas, width, height, inverted, scale }
}

/** Binarized copy of a prepared image. */
export function binarize(prepared: PreparedImage, method: 'sauvola' | 'otsu' = 'sauvola'): Canvas {
  const { width, height } = prepared
  const src = context(prepared.gray).getImageData(0, 0, width, height)
  const gray = new Uint8ClampedArray(width * height)
  for (let i = 0; i < gray.length; i++) gray[i] = src.data[i * 4]
  const out = method === 'otsu' ? otsu(gray) : sauvola(gray, width, height)
  const canvas = makeCanvas(width, height)
  const ctx = context(canvas)
  const image = ctx.createImageData(width, height)
  writeGray(image, out)
  ctx.putImageData(image, 0, 0)
  return canvas
}

function toGray(rgba: Uint8ClampedArray): Uint8ClampedArray {
  const gray = new Uint8ClampedArray(rgba.length / 4)
  for (let i = 0, p = 0; i < gray.length; i++, p += 4) {
    gray[i] = (rgba[p] * 299 + rgba[p + 1] * 587 + rgba[p + 2] * 114) / 1000
  }
  return gray
}

function writeGray(image: ImageData, gray: Uint8ClampedArray) {
  const d = image.data
  for (let i = 0, p = 0; i < gray.length; i++, p += 4) {
    d[p] = d[p + 1] = d[p + 2] = gray[i]
    d[p + 3] = 255
  }
}

/** Median of the central half of the image: the paper of a receipt photo, the page of a screenshot. */
export function centerMedian(gray: Uint8ClampedArray, width: number, height: number): number {
  const hist = new Uint32Array(256)
  let n = 0
  for (let y = Math.floor(height / 4); y < Math.ceil((height * 3) / 4); y += 2) {
    for (let x = Math.floor(width / 4); x < Math.ceil((width * 3) / 4); x += 2) {
      hist[gray[y * width + x]]++
      n++
    }
  }
  return n > 0 ? percentile(hist, n, 0.5) : 255
}

function histogram(gray: Uint8ClampedArray): Uint32Array {
  const hist = new Uint32Array(256)
  for (let i = 0; i < gray.length; i++) hist[gray[i]]++
  return hist
}

function percentile(hist: Uint32Array, total: number, p: number): number {
  const target = total * p
  let acc = 0
  for (let v = 0; v < 256; v++) {
    acc += hist[v]
    if (acc >= target) return v
  }
  return 255
}

/**
 * In place: inverts light-on-dark images (dark-mode screenshots) so text is dark on light, then stretches
 * the 1st…99th percentile range to 0…255. Returns true when inverted.
 */
export function normalizeGray(gray: Uint8ClampedArray, background = percentile(histogram(gray), gray.length, 0.5)): boolean {
  let hist = histogram(gray)
  const inverted = background < 110
  if (inverted) {
    for (let i = 0; i < gray.length; i++) gray[i] = 255 - gray[i]
    hist = histogram(gray)
  }
  const lo = percentile(hist, gray.length, 0.01)
  const hi = percentile(hist, gray.length, 0.99)
  if (hi - lo >= 24 && (lo > 0 || hi < 255)) {
    const k = 255 / (hi - lo)
    for (let i = 0; i < gray.length; i++) gray[i] = (gray[i] - lo) * k
  }
  return inverted
}

/** Global Otsu threshold. */
export function otsu(gray: Uint8ClampedArray): Uint8ClampedArray {
  const hist = histogram(gray)
  const total = gray.length
  let sum = 0
  for (let v = 0; v < 256; v++) sum += v * hist[v]
  let sumB = 0
  let wB = 0
  let best = 0
  let threshold = 127
  for (let v = 0; v < 256; v++) {
    wB += hist[v]
    if (wB === 0) continue
    const wF = total - wB
    if (wF === 0) break
    sumB += v * hist[v]
    const mB = sumB / wB
    const mF = (sum - sumB) / wF
    const between = wB * wF * (mB - mF) * (mB - mF)
    if (between > best) {
      best = between
      threshold = v
    }
  }
  const out = new Uint8ClampedArray(total)
  for (let i = 0; i < total; i++) out[i] = gray[i] > threshold ? 255 : 0
  return out
}

/**
 * Sauvola adaptive threshold (T = m · (1 + k · (s / 128 − 1))) with running box sums, so memory stays
 * O(window × width) instead of full integral images.
 */
export function sauvola(gray: Uint8ClampedArray, width: number, height: number, k = 0.2): Uint8ClampedArray {
  const r = Math.max(7, Math.min(30, Math.round(Math.min(width, height) / 60)))
  const out = new Uint8ClampedArray(gray.length)
  const ring = 2 * r + 2
  const rowSum: Float64Array[] = Array.from({ length: ring }, () => new Float64Array(width))
  const rowSq: Float64Array[] = Array.from({ length: ring }, () => new Float64Array(width))
  const colSum = new Float64Array(width)
  const colSq = new Float64Array(width)
  const hCount = new Float64Array(width)
  for (let x = 0; x < width; x++) hCount[x] = Math.min(x + r, width - 1) - Math.max(x - r, 0) + 1

  const horizontal = (y: number) => {
    const slot = y % ring
    const s = rowSum[slot]
    const q = rowSq[slot]
    const base = y * width
    let accS = 0
    let accQ = 0
    for (let x = 0; x <= Math.min(r, width - 1); x++) {
      const v = gray[base + x]
      accS += v
      accQ += v * v
    }
    for (let x = 0; x < width; x++) {
      s[x] = accS
      q[x] = accQ
      const add = x + r + 1
      if (add < width) {
        const v = gray[base + add]
        accS += v
        accQ += v * v
      }
      const remove = x - r
      if (remove >= 0) {
        const v = gray[base + remove]
        accS -= v
        accQ -= v * v
      }
    }
    for (let x = 0; x < width; x++) {
      colSum[x] += s[x]
      colSq[x] += q[x]
    }
  }
  const drop = (y: number) => {
    const slot = y % ring
    const s = rowSum[slot]
    const q = rowSq[slot]
    for (let x = 0; x < width; x++) {
      colSum[x] -= s[x]
      colSq[x] -= q[x]
    }
  }

  for (let y = 0; y <= Math.min(r, height - 1); y++) horizontal(y)
  for (let y = 0; y < height; y++) {
    const vCount = Math.min(y + r, height - 1) - Math.max(y - r, 0) + 1
    const base = y * width
    for (let x = 0; x < width; x++) {
      const n = hCount[x] * vCount
      const mean = colSum[x] / n
      const variance = Math.max(0, colSq[x] / n - mean * mean)
      const t = mean * (1 + k * (Math.sqrt(variance) / 128 - 1))
      out[base + x] = gray[base + x] > t ? 255 : 0
    }
    const next = y + r + 1
    if (next < height) horizontal(next)
    const old = y - r
    if (old >= 0) drop(old)
  }
  return out
}
