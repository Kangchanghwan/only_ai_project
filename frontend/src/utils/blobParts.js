/**
 * 받은 조각을 ArrayBuffer 하나가 아니라 Blob 으로 모은다. 8MB 마다 Blob 으로 넘겨 이 탭의 메모리에 쌓이지 않게 한다
 * (큰 Blob 은 브라우저가 디스크에 둔다).
 */
const FLUSH = 8 * 1024 * 1024

export function createBlobParts() {
  const blobs = []
  let buf = []
  let size = 0
  const flush = () => { if (buf.length) { blobs.push(new Blob(buf)); buf = []; size = 0 } }
  return {
    push(chunk) { buf.push(chunk); size += chunk.byteLength; if (size >= FLUSH) flush() },
    async finish(type = '') {
      flush()
      const blob = new Blob(blobs, { type })
      // 디스크가 모자라면 만들 때가 아니라 읽을 때 실패한다. 편집기를 열기 전에 끝을 읽어 본다
      try { await blob.slice(-1).arrayBuffer() } catch (e) { throw Object.assign(new Error('blob storage full', { cause: e }), { code: 'NO_SPACE' }) }
      return blob
    },
  }
}

/** 수정할 수 있는 영상 크기. 결과를 디스크에 두는 것을 확인한 크로미엄 계열은 방 한도까지, 그 밖은 2GB */
export const maxVideoBytes = (roomMax, ua = navigator.userAgent) => (/Chrome\//.test(ua) ? roomMax : Math.min(roomMax, 2 * 1024 ** 3))
