import { isPhone } from '../utils/isPhone.js'
import { isIOS } from '../utils/isIOS.js'
import { isPhotoOrVideo, mimeOf } from '../utils/fileMime.js'
import { readRoomFile } from './roomFile.js'
import { openShareSheet } from './nativeShare.js'
import { t } from '../i18n/translate.js'

/**
 * 휴대폰에서 고른 사진·영상 여러 개를 ZIP 대신 한 장씩 저장한다 (ZIP은 휴대폰에서 풀어야 하고 갤러리에 안 보인다).
 * - 안드로이드: 한 장씩 내려받는다. 다운로드한 사진은 갤러리에 바로 보인다.
 * - 아이폰·아이패드: 공유 시트의 "이미지 저장"으로 사진 앱에 넣는다. 웹에서 사진 앱에 넣는 유일한 길이다.
 * 한도를 넘거나 다른 형식이 섞이면 지금처럼 ZIP으로 받는다.
 */
export const PHOTO_MAX_COUNT = 30
export const PHOTO_MAX_BYTES = 200 * 1024 * 1024
/** 이어서 저장할 때 띄우는 간격: 브라우저가 앞 저장을 시작할 시간 */
const SAVE_GAP_MS = 400
/** 두 문장 안내라 기본보다 오래 보여 준다 */
const STARTED_MS = 6000

const nameOf = (f) => f.zipName || f.name

export function canSavePhotos(files, { phone = isPhone(), ios = isIOS(), nav = navigator } = {}) {
  if (!phone && !ios) return false
  if (files.length < 2 || files.length > PHOTO_MAX_COUNT) return false
  let total = 0
  for (const f of files) {
    if (!Number.isFinite(f.size) || !isPhotoOrVideo(nameOf(f))) return false
    total += f.size
  }
  if (total > PHOTO_MAX_BYTES) return false
  if (!ios) return true
  try {
    return typeof nav.share === 'function' && !!nav.canShare?.({ files: files.map((f) => new File(['x'], nameOf(f), { type: mimeOf(nameOf(f)) })) })
  } catch {
    return false
  }
}

function saveBlob(blob, name) {
  const href = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = href
  a.download = name
  a.style.display = 'none'
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(href), 60000)
}

/**
 * 안드로이드에서는 브라우저가 "여러 파일을 받을까요?"를 묻고, 허용했는지는 웹에 알려 주지 않는다.
 * 그래서 "저장했어요"가 아니라 "저장을 시작했어요"라고 알린다.
 * @param {(files:Array)=>void} onSaved 저장을 시작한(또는 공유 시트로 넘긴) 파일들
 */
export async function savePhotos(files, { lockState, notification, onSaved = () => {}, ios = isIOS(), read = readRoomFile, save = saveBlob, gapMs = SAVE_GAP_MS }) {
  notification.clearAction()
  const id = `photos-${Date.now()}`
  notification.addUpload(id, t('photoSave.saving', { count: files.length }))
  const ready = []
  const saved = []
  let failed = 0
  for (const [i, file] of files.entries()) {
    try {
      const f = await read(file, { lockState, reason: 'save_photos' })
      if (ios) ready.push(f)
      else {
        save(f, f.name)
        await new Promise((r) => setTimeout(r, gapMs))
      }
      saved.push(file)
    } catch (err) {
      console.error('[photoSaver] 저장 실패:', err?.code || err?.name || err)
      failed += 1
    }
    notification.updateUpload(id, Math.round(((i + 1) / files.length) * 100))
  }
  const failMessage = failed ? t('photoSave.failed', { count: failed }) : ''
  if (failed) {
    notification.failUpload(id, failMessage)
    setTimeout(() => notification.removeUpload(id), 5000)
  } else {
    notification.completeUpload(id)
    setTimeout(() => notification.removeUpload(id), 1500)
  }
  if (saved.length === 0) {
    notification.showError(failMessage)
    return
  }
  const finish = () => {
    if (failed) notification.showError(failMessage)
    else if (ios) notification.showSuccess(t('photoSave.done', { count: saved.length }))
    else notification.showInfo(t('photoSave.started', { count: saved.length }), STARTED_MS)
    onSaved(saved)
  }
  if (!ios) return finish()
  try {
    await openShareSheet(ready, { notification, message: t('photoSave.ready', { count: ready.length }), label: t('photoSave.save'), onShared: finish })
  } catch (err) {
    console.error('[photoSaver] 공유 시트 실패:', err?.name || err)
    notification.showError(t('photoSave.failed', { count: files.length }))
  }
}
