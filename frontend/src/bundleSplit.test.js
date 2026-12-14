import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

// 첫 화면에 필요 없는 코드가 시작 번들(index)에 정적으로 들어오지 않도록 지키는 소스 검사
const read = (p) => readFileSync(resolve(__dirname, p), 'utf8')

describe('시작 번들 분리 (성능)', () => {
  it('p2pProbe·zipDownloader 는 정적으로 불러오지 않는다', () => {
    expect(read('composables/app/useConnection.js')).not.toMatch(/import \{[^}]*\} from '[^']*p2pProbe/)
    expect(read('composables/devices/useNextTimeHint.js')).not.toMatch(/p2pProbe/)
    expect(read('composables/items/useMultiDownload.js')).not.toMatch(/^import .*zipDownloader/m)
  })
  it('탭·시트·잠금 카드는 defineAsyncComponent 로 불러온다', () => {
    expect(read('components/mobile/MobileShell.vue')).toMatch(/defineAsyncComponent\(\(\) => import\('\.\/SettingsTab\.vue'\)\)/)
    expect(read('components/mobile/MobileShell.vue')).toMatch(/defineAsyncComponent\(\(\) => import\('\.\/RoomsTab\.vue'\)\)/)
    expect(read('components/items/FileGallery.vue')).toMatch(/defineAsyncComponent\(\(\) => import\('\.\/LockedFileCard\.vue'\)\)/)
    expect(read('components/items/FileCard.vue')).toMatch(/defineAsyncComponent\(\(\) => import\('\.\.\/sheets\/FileQRCodeModal\.vue'\)\)/)
    expect(read('components/room/RoomScreenView.vue')).toMatch(/defineAsyncComponent\(\(\) => import\('\.\.\/sheets\/PhoneConnectSheet\.vue'\)\)/)
    expect(read('App.vue')).not.toMatch(/^import .*sheets\/.*Sheet\.vue/m)
  })
})
