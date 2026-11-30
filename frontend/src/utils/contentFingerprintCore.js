/**
 * 파일 내용 지문 (순수 계산). 8MB 조각마다 SHA-256 → 조각 해시를 이어 붙이고 앞에 파일 크기(8바이트 big-endian)를
 * 붙여 다시 SHA-256 → 64자 hex. 0바이트 파일도 정의된다(크기 0 + 조각 없음). 메모리에는 조각 1개만 올린다.
 * Worker 와 메인 스레드가 같은 함수를 쓴다.
 */
export const FP_CHUNK = 8 * 1024 * 1024

const toHex = (buf) => Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('')

/** @param {Blob} file @returns {Promise<string>} 64자 hex */
export async function computeFingerprint(file) {
  const subtle = globalThis.crypto.subtle
  const size = file.size
  const count = Math.ceil(size / FP_CHUNK)
  const head = new Uint8Array(8)
  new DataView(head.buffer).setBigUint64(0, BigInt(size), false)
  const all = new Uint8Array(8 + count * 32)
  all.set(head, 0)
  for (let i = 0; i < count; i++) {
    const buf = await file.slice(i * FP_CHUNK, Math.min(size, (i + 1) * FP_CHUNK)).arrayBuffer()
    all.set(new Uint8Array(await subtle.digest('SHA-256', buf)), 8 + i * 32)
  }
  return toHex(await subtle.digest('SHA-256', all))
}

/**
 * 조각 단위로 먹이는 지문 계산기 (computeFingerprint 와 같은 값). 메모리에는 최대 FP_CHUNK 만 둔다.
 * @returns {{push:(bytes:Uint8Array)=>Promise<void>, digest:()=>Promise<string>}}
 */
export function createFingerprinter() {
  const subtle = globalThis.crypto.subtle
  const hashes = []
  let buf = new Uint8Array(FP_CHUNK)
  let fill = 0
  let size = 0
  const flush = async () => {
    hashes.push(new Uint8Array(await subtle.digest('SHA-256', buf.subarray(0, fill))))
    fill = 0
  }
  return {
    async push(bytes) {
      let off = 0
      size += bytes.length
      while (off < bytes.length) {
        const n = Math.min(FP_CHUNK - fill, bytes.length - off)
        buf.set(bytes.subarray(off, off + n), fill)
        fill += n; off += n
        if (fill === FP_CHUNK) await flush()
      }
    },
    async digest() {
      if (fill > 0) await flush()
      const all = new Uint8Array(8 + hashes.length * 32)
      new DataView(all.buffer).setBigUint64(0, BigInt(size), false)
      hashes.forEach((h, i) => all.set(h, 8 + i * 32))
      return toHex(await subtle.digest('SHA-256', all))
    }
  }
}

/**
 * 방 안에서만 쓰는 지문: HMAC-SHA256(roomHashKey, fp) hex. 서버는 열쇠를 모르므로 내용을 추측할 수 없다.
 * @param {CryptoKey} hashKey HMAC 서명 키
 * @param {string} fp computeFingerprint 결과
 */
export async function hmacFingerprint(hashKey, fp) {
  const sig = await globalThis.crypto.subtle.sign('HMAC', hashKey, new TextEncoder().encode(fp))
  return toHex(sig)
}
