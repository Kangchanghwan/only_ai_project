import { computeFingerprint } from './contentFingerprintCore.js'

self.onmessage = async (e) => {
  const { id, file } = e.data || {}
  try {
    self.postMessage({ id, fp: await computeFingerprint(file) })
  } catch (err) {
    self.postMessage({ id, error: String(err?.message || err) })
  }
}
