import { isIOS } from './isIOS.js'

/**
 * 이미지를 클립보드에 PNG로 넣는다.
 * 브라우저는 이미지 가운데 PNG만 클립보드에 쓰게 해 준다(JPG·WebP를 그대로 넣으면 NotAllowedError).
 */
const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]
/** 캔버스 넓이 한도(px). 넘으면 비율을 지키며 줄인다. iOS는 16MP가 넘는 캔버스가 비어 버린다 */
const MAX_AREA = 100 * 1000 * 1000
const MAX_AREA_IOS = 16 * 1024 * 1024
const MAX_SIDE = 16384

async function isPng(blob) {
  const head = new Uint8Array(await blob.slice(0, 8).arrayBuffer())
  return head.length === 8 && PNG_SIGNATURE.every((b, i) => head[i] === b)
}

/** createImageBitmap 이 못 읽는 SVG 등은 <img>로 읽는다 (스크립트는 실행되지 않는다) */
function decodeWithImg(blob) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob)
    const img = new Image()
    const done = (fn, v) => { fn(v); setTimeout(() => URL.revokeObjectURL(url), 1000) }
    img.onload = () => done(resolve, { source: img, width: img.naturalWidth, height: img.naturalHeight })
    img.onerror = () => done(reject, new Error('IMAGE_DECODE_FAILED'))
    img.src = url
  })
}

async function decode(blob) {
  try {
    // 사진을 찍은 방향(EXIF)은 기본값 from-image 로 반영된다
    const bitmap = await createImageBitmap(blob)
    return { source: bitmap, width: bitmap.width, height: bitmap.height }
  } catch {
    return decodeWithImg(blob)
  }
}

export function fitSize(width, height, maxArea) {
  const scale = Math.min(1, Math.sqrt(maxArea / (width * height)), MAX_SIDE / width, MAX_SIDE / height)
  return { width: Math.max(1, Math.floor(width * scale)), height: Math.max(1, Math.floor(height * scale)) }
}

export async function toPng(blob) {
  if (await isPng(blob)) return blob.type === 'image/png' ? blob : new Blob([blob], { type: 'image/png' })
  const { source, width, height } = await decode(blob)
  if (!width || !height) throw new Error('IMAGE_DECODE_FAILED')
  const size = fitSize(width, height, isIOS() ? MAX_AREA_IOS : MAX_AREA)
  const canvas = document.createElement('canvas')
  canvas.width = size.width
  canvas.height = size.height
  canvas.getContext('2d').drawImage(source, 0, 0, size.width, size.height)
  source.close?.()
  const png = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'))
  canvas.width = canvas.height = 0
  if (!png) throw new Error('IMAGE_ENCODE_FAILED')
  return png
}

/**
 * @param {() => Promise<Blob>} getBlob 원본 이미지를 읽는 함수
 * 사파리는 누른 직후에 write 를 불러야 해서, 다 읽을 때까지 기다리지 않고 약속(Promise)으로 넘긴다.
 */
export async function writeImageToClipboard(getBlob) {
  if (typeof ClipboardItem === 'undefined' || !navigator.clipboard?.write) throw new Error('CLIPBOARD_UNSUPPORTED')
  const png = Promise.resolve().then(getBlob).then(toPng)
  png.catch(() => {}) // write 가 먼저 실패해도 처리되지 않은 오류로 남지 않게
  try {
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': png })])
    await png
  } catch {
    // 약속을 받지 않는 옛 브라우저이거나 읽기 실패: 읽기 실패면 여기서 그 오류가 던져진다
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': await png })])
  }
}
