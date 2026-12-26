import { getFileExtension } from './fileUtils.js'

/**
 * 확장자 → MIME. 잠긴 파일은 풀면 형식 정보가 없어(octet-stream) 이름으로 되살린다.
 * SHAREABLE 은 크로미움이 공유 시트로 넘겨 주는 형식만 담는다. 여기 없는 형식(hwp, zip, docx 등)은 브라우저가 거절한다.
 * 출처: https://developer.mozilla.org/docs/Web/API/Navigator/share#shareable_file_types
 */
const SHAREABLE = {
  avif: 'image/avif', bmp: 'image/bmp', gif: 'image/gif', ico: 'image/x-icon', jfif: 'image/jpeg', jpeg: 'image/jpeg',
  jpg: 'image/jpeg', png: 'image/png', svg: 'image/svg+xml', tif: 'image/tiff', tiff: 'image/tiff', webp: 'image/webp',
  m4v: 'video/mp4', mp4: 'video/mp4', mpeg: 'video/mpeg', mpg: 'video/mpeg', ogv: 'video/ogg', webm: 'video/webm',
  flac: 'audio/flac', m4a: 'audio/x-m4a', mp3: 'audio/mpeg', oga: 'audio/ogg', ogg: 'audio/ogg', opus: 'audio/ogg', wav: 'audio/wav', weba: 'audio/webm',
  css: 'text/css', csv: 'text/csv', htm: 'text/html', html: 'text/html', txt: 'text/plain', pdf: 'application/pdf'
}
const OTHER = { heic: 'image/heic', heif: 'image/heif', mov: 'video/quicktime', avi: 'video/x-msvideo', mkv: 'video/x-matroska' }

/** 크로미움 공유 시트가 받는 형식이면 MIME, 아니면 null */
export const shareableMimeOf = (name) => SHAREABLE[getFileExtension(name || '')] || null

export const mimeOf = (name) => shareableMimeOf(name) || OTHER[getFileExtension(name || '')] || 'application/octet-stream'

/** 휴대폰 갤러리에 들어가는 사진·영상인지 */
export const isPhotoOrVideo = (name) => /^(image|video)\//.test(mimeOf(name)) && !/svg|x-icon/.test(mimeOf(name))
