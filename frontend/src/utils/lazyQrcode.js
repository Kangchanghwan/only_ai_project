// qrcode 라이브러리를 실제로 QR을 그릴 때만 불러오는 얇은 래퍼 (초기 번들에서 제외)
let loader = null

function load() {
  if (!loader) {
    loader = import('qrcode')
      .then((mod) => mod.default || mod)
      .catch((err) => { loader = null; throw err })
  }
  return loader
}

const QRCode = {
  async toDataURL(...args) {
    return (await load()).toDataURL(...args)
  },
  async toCanvas(...args) {
    return (await load()).toCanvas(...args)
  }
}

export default QRCode
