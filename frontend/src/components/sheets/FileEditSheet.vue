<script setup>
/**
 * 방의 한글·오피스 파일 "수정" 화면: 방 위를 덮는 전체 화면 시트 (주소는 그대로, 소켓 유지).
 * 편집기는 별도 출처(한글 hwp.clipboardapp.org, 오피스 office.clipboardapp.org)이고
 * cbEdit v1 규약의 postMessage 로만 대화한다 (src/services/editorClient.js).
 * PC 의 한글·오피스는 편집기를 새 탭(window.open)으로 열고, 이 시트는 파일을 건네고 저장본을 받는 길잡이로 남는다.
 *   (2026-12-16: Chrome 은 다른 출처 iframe 에 WebMCP(document.modelContext)를 열지 않아 새 탭이어야 편집기 도구가 보인다)
 *   편집기 탭이 닫히면 시트도 닫는다. 편집기 탭에서 저장하면 saveRequest 에 응답(saveRequestResult)하고 결과를 notice 로 알린다.
 * 글(txt·md·csv)·사진·영상·사인과 휴대폰은 iframe 이다. 방에 올리지 않은 이 기기의 파일(file.local)도 iframe 으로 연다:
 *   "방에 올리기"를 누르기 전에는 아무것도 전송하지 않고, 올린 뒤에는 그 방 파일을 이어서 고친다.
 * 이 시트를 열기 전(수정을 누르기 전)에는 iframe·새 탭도, 편집기 주소로 가는 요청도 없다.
 * 뒤로 가기·Esc·✕ 는 시트만 닫는다. 바뀐 내용이 있으면 닫기 전에 묻는다.
 */
import { ref, computed, watch, onMounted, onBeforeUnmount } from 'vue'
import { useI18n } from 'vue-i18n'
import { useOverlay } from '../../composables/ui/useOverlay'
import { useTheme } from '../../composables/ui/useTheme'
import { editorKindOf, mediaToolOf, markMediaEditSeen, extOf, baseNameOf, savedName, storedNameOf } from '../../utils/editTarget'
import { createEditorClient } from '../../services/editorClient'
import { isPhone } from '../../utils/isPhone'
import { trackEvent } from '../../utils/analytics'
import { createEditMetrics, codeOf, safeExt } from '../../utils/editMetrics'
import { editorLangOf } from '../../utils/editorLang'
import { maxVideoBytes } from '../../utils/blobParts'
import { notificationService } from '../../services/notificationService'

const props = defineProps({
  // 사인(tool='sign')은 파일 없이 새로 만든다 (file=null)
  file: { type: Object, default: null },
  tool: { type: String, default: '' },
  scope: { type: String, default: null },
  // { maxBytes, getBytes(file)=>{name,bytes},  getBlob(file, { onProgress, signal })=>{name,blob}  영상은 메모리에 펼치지 않는다,
  //   replace(current, File, scope)=>Promise<{ ok, next, removed }>  원본 자리에 덮어쓴다 (hwp·office),
  //   saveAs(current, File, scope)=>Promise<{ ok, next, name }>  다른 이름으로 새 파일 (hwp·office),
  //   share(File)=>Promise<{ ok, next, cancelled }>  이 기기의 파일을 처음 방에 올린다 (file.local 일 때만),
  //   add(current|null, File, scope)=>Promise<{ ok }>  원본은 두고 새 파일로 올린다 (사진·영상·사인) } (src/services/editRoom.js)
  hooks: { type: Object, required: true },
  // 잠긴 파일은 복호화 전에는 이름을 모르므로, 방에서 알고 있는 원래 이름을 힌트로 받는다
  nameHint: { type: String, default: '' },
  // 시험용: 가짜 편집기 창구를 끼워 넣는다 ({ getWindow, origin }) => client
  clientFactory: { type: Function, default: null },
  // 'auto'(PC 의 한글·오피스는 새 탭, 그 밖은 iframe. 시험용 clientFactory 가 있으면 iframe) | 'tab' | 'frame'
  openMode: { type: String, default: 'auto' },
  // 측정용 값 (파일 이름은 담지 않는다): { trigger: 'menu'|'name'|'sign_button', roomKind }
  editMeta: { type: Object, default: () => ({}) },
})
const emit = defineEmits(['close'])

const MAX_EDIT_BYTES = 200 * 1024 * 1024 // 브라우저 메모리 보호
const MAX_TEXT_BYTES = 20 * 1024 * 1024 // 글 편집기가 버벅이지 않는 크기
const MEDIA_EXPORT_TIMEOUT = 10 * 60 * 1000 // 영상 변환은 오래 걸린다 (진행률이 오면 다시 센다)
const sizeLabel = (mb) => (mb >= 1024 ? `${Math.floor(mb / 1024)}GB` : `${mb}MB`)
const SAVE_KEY = /Mac|iPhone|iPad/i.test(globalThis.navigator?.platform || '') ? '⌘S' : 'Ctrl+S'
const STR = {
  ko: { loading: '편집기를 불러오는 중…', slow: '처음 한 번은 시간이 걸려요', fileBusy: '파일을 받는 중…', fail: '편집기를 열지 못했습니다.', failFile: '파일을 불러오지 못했습니다.', tooBig: (mb) => `파일이 커서 이 화면에서 수정할 수 없어요 (최대 ${sizeLabel(mb)})`, localNote: '이 기기에만 있어요', share: '방에 올리기', shareOk: '방에 올렸어요: ', localSaved: '내려받았어요. 방에 보내려면 저장 ▾ › 방에 올리기', close: '닫기', save: '저장 ▾', up: '저장 (원본 덮어쓰기)', saveAs2: '다른 이름으로 방에 저장', askName: '방에 저장할 새 파일 이름', copySuffix: '_수정', dl: '내려받기', dlHwp: 'HWP로 내려받기', dlHwpx: 'HWPX로 내려받기', changed: '변경됨', confirm: '저장하지 않은 변경이 있습니다. 닫으면 사라집니다. 닫을까요?', upping: '저장하는 중…', upok: '저장했습니다: ', upfail: '저장하지 못했습니다.', keep: '원본을 지우지 못해 둘 다 남았어요: ', lockOff: '이 파일의 비밀번호 확인이 끝나지 않아 저장할 수 없어요. 닫고 다시 열어 주세요.', exfail: '저장할 내용을 만들지 못했습니다.', saveAs: (e) => `${e}로 저장됩니다`, engineDown: '편집기가 멈췄습니다. 닫고 다시 열어 주세요.', upNew: '방에 새 파일로 올리기', upNewOk: '새 파일로 올렸습니다: ', working: (p) => (p == null ? '처리 중…' : `처리 중 ${p}%`), signTitle: '사인', tabOpen: '편집기를 새 탭에서 열었어요', tabHint: `편집기 탭에서 고친 뒤 저장(${SAVE_KEY} 또는 파일 메뉴의 저장)하면 이 방의 원본이 바뀝니다. 이 탭은 닫지 마세요.`, tabGuide: `고친 뒤 ${SAVE_KEY}를 누르면 방에 있는 파일에 저장돼요. 원래 탭은 닫지 마세요.`, tabDirty: `아직 방에 저장되지 않았어요. 다 고치면 ${SAVE_KEY}를 누르세요.`, tabSaved: (n) => `방에 저장했어요: ${n}. 다 고쳤으면 이 탭을 닫아도 돼요.`, tabLost: (n) => `저장하지 않고 편집기를 닫아서 방의 파일은 그대로예요: ${n}`, bigHint: '내려받아 원래 쓰던 프로그램으로 고친 뒤, 이 방에 다시 올려 주세요.', bigHintLocal: '원래 쓰던 프로그램으로 고친 뒤 방에 올려 주세요.', bigDone: '내려받았어요. 고친 뒤 이 방에 다시 올려 주세요.', bigGet: '내려받기', tabGo: '편집기 탭으로 가기', tabBlocked: '브라우저가 새 탭을 막았어요. 아래 버튼을 눌러 편집기를 여세요.', tabOpenBtn: '편집기 열기', leaveWarn: '편집기 탭에 저장하지 않은 변경이 있습니다.' },
  en: { loading: 'Loading the editor…', slow: 'The first time takes a while', fileBusy: 'Fetching the file…', fail: 'Could not open the editor.', failFile: 'Could not load the file.', tooBig: (mb) => `This file is too large to edit on this screen (max ${sizeLabel(mb)})`, localNote: 'Only on this device', share: 'Upload to the room', shareOk: 'Uploaded to the room: ', localSaved: 'Downloaded. To send it, choose Save ▾ › Upload to the room', close: 'Close', save: 'Save ▾', up: 'Save (overwrite original)', saveAs2: 'Save to room as…', askName: 'New file name to save in the room', copySuffix: '_edited', dl: 'Download', dlHwp: 'Download as HWP', dlHwpx: 'Download as HWPX', changed: 'Modified', confirm: 'You have unsaved changes. They will be lost if you close. Close anyway?', upping: 'Saving…', upok: 'Saved: ', upfail: 'Could not save.', keep: 'Could not remove the original, so both remain: ', lockOff: 'The password for this file is not confirmed, so it cannot be saved. Close and open it again.', exfail: 'Could not prepare the file to save.', saveAs: (e) => `Will be saved as ${e}`, engineDown: 'The editor stopped. Close and open it again.', upNew: 'Upload to the room as a new file', upNewOk: 'Uploaded as a new file: ', working: (p) => (p == null ? 'Working…' : `Working ${p}%`), signTitle: 'Signature', tabOpen: 'The editor is open in a new tab', tabHint: `Edit in the editor tab and save (${SAVE_KEY} or File > Save) to replace the original in this room. Keep this tab open.`, tabGuide: `Press ${SAVE_KEY} to save your edits to the file in the room. Keep the original tab open.`, tabDirty: `Not saved to the room yet. Press ${SAVE_KEY} when you are done.`, tabSaved: (n) => `Saved to the room: ${n}. You can close this tab when you are done.`, tabLost: (n) => `The editor was closed without saving, so the file in the room is unchanged: ${n}`, bigHint: 'Download it, edit it in the app you normally use, then upload it to this room again.', bigHintLocal: 'Edit it in the app you normally use, then upload it to the room.', bigDone: 'Downloaded. Edit it, then upload it to this room again.', bigGet: 'Download', tabGo: 'Go to the editor tab', tabBlocked: 'The browser blocked the new tab. Press the button below to open the editor.', tabOpenBtn: 'Open the editor', leaveWarn: 'The editor tab has unsaved changes.' },
}
const i18n = useI18n()
const s = computed(() => (String(i18n.locale?.value ?? '').startsWith('ko') ? STR.ko : STR.en))

const fileName0 = props.nameHint || props.file?.name || ''
const mediaTool = props.tool === 'sign' || !props.file ? 'sign' : mediaToolOf(fileName0) // 'photo' | 'video' | 'sign' | null
const kind = mediaTool ? 'media' : editorKindOf(fileName0) // 'hwp' | 'office' | 'text' | 'media'
const isMedia = kind === 'media'
// 수정 기능 측정 (edit_*). media_edit_open / media_edit_save 는 2026-12-17 이후 지운다 (edit_open / edit_save 로 대체)
const metrics = createEditMetrics({
  kind: mediaTool || kind,
  fileName: fileName0,
  size: props.file?.size,
  locked: !!props.file?.locked,
  roomKind: props.editMeta?.roomKind,
  trigger: props.editMeta?.trigger || (mediaTool === 'sign' ? 'sign_button' : 'menu'),
})
const phoneDevice = isPhone()
const maxBytes = mediaTool === 'video' ? maxVideoBytes(props.hooks.maxBytes) : kind === 'text' ? MAX_TEXT_BYTES : MAX_EDIT_BYTES
const ORIGINS = {
  hwp: import.meta.env.VITE_HWP_EDITOR_ORIGIN || 'https://hwp.clipboardapp.org',
  office: import.meta.env.VITE_OFFICE_EDITOR_ORIGIN || 'https://office.clipboardapp.org',
  media: import.meta.env.VITE_MEDIA_EDITOR_ORIGIN || 'https://media.clipboardapp.org',
  text: import.meta.env.VITE_MEDIA_EDITOR_ORIGIN || 'https://media.clipboardapp.org', // txt·md·csv 는 미디어 편집기의 글 화면이 연다 (저장은 문서처럼 원본에 덮어쓴다)
}
const origin = String(ORIGINS[kind]).replace(/\/+$/, '')
const { currentTheme } = useTheme()
const initialTheme = currentTheme.value === 'light' ? 'light' : 'dark'
// 편집기 화면 언어는 브라우저 언어가 아니라 사이트 화면 언어를 따른다 (office 는 전체 언어, hwp/media 는 ko/en)
const langParam = editorLangOf(kind, i18n.locale?.value)
// device=phone 이면 한글·오피스 편집기는 도구줄을 숨기고 글자 고치기만 되는 휴대폰 텍스트 모드로 열린다
const frameSrc = `${origin}/?embed=cs&theme=${initialTheme}` + (isMedia ? `&tool=${mediaTool}` : kind === 'text' ? '&tool=text' : '') + `&device=${phoneDevice ? 'phone' : 'desktop'}&lang=${langParam}`
// PC 의 한글·오피스는 새 탭으로 연다 (openMode 'auto' 에서 시험용 clientFactory 가 있으면 예전 iframe 경로)
// 이 기기의 파일은 파일 고르기 창을 거쳐 오므로 새 탭을 열면 팝업 차단에 걸린다 → iframe
const useTab = !props.file?.local && !isMedia && kind !== 'text' && !phoneDevice && (props.openMode === 'tab' || (props.openMode === 'auto' && !props.clientFactory))

const name = ref(fileName0 || (isMedia && mediaTool === 'sign' ? s.value.signTitle : ''))
// 덮어쓴 뒤의 "지금 파일" (잠긴 파일·확장자 변환은 저장할 때 새 항목이 생기고 원본은 지운다)
let current = props.file
const isLocal = ref(!!props.file?.local) // 아직 방에 올리지 않은 이 기기의 파일
const phase = ref((props.file?.size || 0) > maxBytes ? 'error' : 'loading') // loading | ready | error
const errorText = ref('')
const tooBigText = () => s.value.tooBig(maxBytes / 1024 / 1024)
const tooBig = phase.value === 'error'
// 크기 때문에 못 여는 문서·표: 내려받아 고치고 다시 올리는 길을 안내한다 (사진·영상은 예전처럼 안내만)
const oversize = ref(tooBig)
const bigGet = ref('') // '' | 'busy' | 'done' | 'fail'
const bigPct = ref(null)
async function downloadOriginal() {
  if (bigGet.value === 'busy') return
  bigGet.value = 'busy'
  bigPct.value = null
  try {
    const got = await props.hooks.getBlob(current, { signal: aborter.signal, onProgress: (p) => { bigPct.value = p } })
    if (gone) return
    triggerDownload(got.blob, got.name || name.value)
    bigGet.value = 'done'
  } catch {
    bigGet.value = 'fail'
  }
}
const stepText = ref('')
const dirty = ref(false)
const barMsg = ref('')
const menuOpen = ref(false)
const busy = ref(false)
const chrome = ref(null)
const frameEl = ref(null)

let client = null
let msgTimer = null
let unsubs = []
let popup = null // 새 탭 경로의 편집기 창
let popupTimer = null
const tabBlocked = ref(false)

// 상단 바에 보이고, 새 탭 경로면 편집기 탭에도 같은 문구를 알린다(Clipboard Share 화면이 안 보이므로)
let gone = false // 닫혔거나 언마운트됨
const aborter = new AbortController() // 닫으면 받던 영상을 멈춘다
const setMsg = (m, inTab = m) => {
  barMsg.value = m; clearTimeout(msgTimer)
  if (m && !/…$/.test(m)) {
    msgTimer = setTimeout(() => { barMsg.value = '' }, 6000)
    if (useTab) client?.notice?.(inTab, [s.value.upfail, s.value.exfail, s.value.lockOff].includes(m) ? 'error' : 'info')
  }
}
// 여는 중에 사용자가 닫으면 기다리던 요청이 모두 실패로 끝난다. 이건 오류가 아니므로 세지 않는다 (edit_close 에 closed_loading 과 기다린 시간으로 남는다)
const fail = (text, stage, code) => { if (gone) return; phase.value = 'error'; errorText.value = text; metrics.fail(stage || 'load', code) }
const shownError = computed(() => (tooBig ? tooBigText() : errorText.value))

const barStyle = computed(() => {
  const c = chrome.value
  if (!c) return {}
  const st = {}
  if (c.bg) st['--bar-bg'] = c.bg
  if (c.fg) st['--bar-fg'] = c.fg
  if (c.border) st['--bar-bd'] = c.border
  return st
})

const origExt = extOf(name.value)
const progressPct = ref(null)
const working = ref(false)
const downloadItems = computed(() => {
  if (kind !== 'hwp') return [{ key: 'orig', label: s.value.dl, format: null }]
  const hwp = { key: 'hwp', label: s.value.dlHwp, format: 'hwp' }
  const hwpx = { key: 'hwpx', label: s.value.dlHwpx, format: 'hwpx' }
  return origExt === 'hwpx' ? [hwpx, hwp] : [hwp, hwpx] // 원래 형식이 위
})

async function boot() {
  try {
    if (mediaTool === 'sign') { // 파일 없이 새로 만들기: ready 만 기다린다
      try { await client.whenReady() } catch (e) { return fail(s.value.fail, 'load', codeOf(e)) }
      dirty.value = false
      phase.value = 'ready'
      metrics.ready()
      return
    }
    const f = mediaTool === 'video'
      ? props.hooks.getBlob(props.file, { signal: aborter.signal, onProgress: (p) => { if (phase.value === 'loading') stepText.value = `${s.value.fileBusy} ${p}%` } })
      : props.hooks.getBytes(props.file)
    stepText.value = s.value.fileBusy
    const ready = client.whenReady()
    ready.catch(() => {}) // 아래 await 에서 처리한다
    f.catch(() => {})
    let got
    try { got = await f } catch (e) { return fail(s.value.failFile, 'fetch', codeOf(e)) }
    if ((got.blob?.size ?? got.bytes.byteLength) > maxBytes) { oversize.value = true; return fail(tooBigText(), 'too_large', 'SIZE') }
    name.value = got.name || name.value
    stepText.value = ''
    try { await ready } catch (e) { return fail(s.value.fail, 'load', codeOf(e)) }
    try {
      const data = got.blob && !client.takesBlob() ? await got.blob.arrayBuffer() : got.blob || got.bytes
      got = null // 편집기에 넘긴 뒤에는 쥐고 있지 않는다
      await client.open(name.value, data)
    } catch (e) { return fail(s.value.fail, 'open', codeOf(e)) }
    dirty.value = false
    phase.value = 'ready'
    metrics.ready()
    if (useTab) client?.notice?.(s.value.tabGuide, 'info') // 사용자는 편집기 탭을 보고 있어 이 시트의 안내를 못 본다
  } catch (e) {
    fail(s.value.fail, 'load', codeOf(e))
  }
}

const livePopup = () => (popup && !popup.closed ? popup : null)
/** 편집기 새 탭을 연다. 사용자 클릭 직후(수정 → 시트 마운트)라 팝업 차단에 걸리지 않는다. 막히면 false */
function openEditorTab() {
  if (livePopup()) { popup.focus(); return true }
  let w = null
  try { w = window.open(frameSrc, '_blank') } catch { w = null }
  if (!w) { tabBlocked.value = true; return false }
  popup = w
  tabBlocked.value = false
  clearInterval(popupTimer)
  popupTimer = setInterval(() => { if (popup && popup.closed) { clearInterval(popupTimer); if (dirty.value && !busy.value) notificationService.showInfo(s.value.tabLost(name.value), 8000); finish() } }, 800) // 편집기 탭을 닫으면 시트도 닫는다
  return true
}
function focusEditorTab() { livePopup()?.focus() }
function retryOpenTab() { if (openEditorTab()) boot() }
// 편집기 탭에 저장 안 한 변경이 있는데 이 탭을 닫거나 새로고침하려 하면 브라우저가 묻게 한다
function onBeforeUnload(e) {
  if (useTab && dirty.value && livePopup()) { e.preventDefault(); e.returnValue = s.value.leaveWarn; return s.value.leaveWarn }
}

function setup() {
  const make = props.clientFactory || ((o) => createEditorClient(o))
  client = make({ getWindow: () => (useTab ? livePopup() : frameEl.value?.contentWindow || null), origin, ...(isMedia ? { timeouts: { export: MEDIA_EXPORT_TIMEOUT } } : {}) })
  if (isMedia) { markMediaEditSeen(); trackEvent('media_edit_open', { tool: mediaTool }) }
  unsubs.push(
    client.on('ready', (d) => { if (d?.chrome) chrome.value = d.chrome }),
    client.on('chrome', (d) => { if (d?.chrome) chrome.value = d.chrome }),
    client.on('progress', (d) => {
      // pct 없음 = 편집기가 만들기를 끝냈거나 멈췄다 (0%가 아니다). 저장 중이면 저장 쪽이 표시를 맡는다
      if (d?.pct == null) { progressPct.value = null; if (!busy.value) working.value = false; return }
      const p = Number(d.pct); progressPct.value = Number.isFinite(p) ? Math.max(0, Math.min(100, Math.round(p))) : null; working.value = !busy.value || progressPct.value !== 100 ? true : working.value
    }),
    client.on('dirty', (d) => {
      if (useTab && d?.dirty && !dirty.value && phase.value === 'ready' && !busy.value) client?.notice?.(s.value.tabDirty, 'info') // 고치기 시작할 때마다 한 번 (저장하면 다시 센다)
      dirty.value = !!d?.dirty; if (d?.dirty && phase.value === 'ready') metrics.change()
    }),
    client.on('saveRequest', (d) => { // 편집기 안 Ctrl/Cmd+S·파일 메뉴 저장 = 덮어쓰기 저장. 새 탭 편집기는 id 를 붙여 응답을 기다린다(없으면 '원래 탭이 닫혔다' 안내)
      if (d && typeof d.id === 'string') client?.reply?.('saveRequest', d.id, true)
      if (phase.value !== 'ready') return
      // 아직 방에 올리지 않은 파일: 저장 단축키로 몰래 전송하지 않는다. 영상의 "만들어서 방에 올리기" 버튼(via: 'button')은 그대로 올린다
      if (isLocal.value && (!isMedia || d?.via === 'key')) downloadAs(null, true)
      else uploadToRoom('shortcut')
    }),
    client.on('shareText', async (d) => { // OCR 결과를 방에 텍스트로 보낸다. 결과를 편집기에 돌려준다
      let ok = false
      try { ok = !!(await props.hooks.shareText?.(String(d?.text ?? ''), props.scope)) } catch { ok = false }
      if (ok) trackEvent('media_edit_save', { tool: 'ocr', method: 'text' })
      else metrics.fail('share_text', 'FAILED')
      client?.reply?.('shareText', d?.id, ok)
    }),
    client.on('canShareFrame', (d) => { client?.reply?.('canShareFrame', d?.id, mediaTool === 'video' && !isLocal.value) }), // 이 기기의 영상은 장면을 내려받기만 한다
    client.on('shareFrame', async (d) => { // 영상에서 꺼낸 프레임(PNG)을 방에 새 파일로 올린다. 편집 중인 변경은 그대로 둔다
      let ok = false
      try { ok = await addFrame(d) } catch (e) { metrics.fail('upload', codeOf(e)) }
      client?.reply?.('shareFrame', d?.id, ok)
    }),
    client.on('error', (d) => { fail(s.value.engineDown, 'engine', codeOf(d)) }),
  )
  if (useTab && !openEditorTab()) return // 막히면 버튼(retryOpenTab)을 누를 때 boot 한다
  boot()
}

// 앱 테마가 바뀌면 편집기에도 알린다
watch(currentTheme, (v) => {
  if (client && phase.value === 'ready') client.setTheme(v === 'light' ? 'light' : 'dark').catch(() => {})
})

function triggerDownload(buf, filename, mime) {
  const url = URL.createObjectURL(new Blob([buf], { type: mime || 'application/octet-stream' }))
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 60000)
}

async function exportDoc(format) {
  const r = await client.export(format)
  const ext = String(r.ext || '').replace(/^\./, '').toLowerCase()
  return { data: r.blob || r.bytes, ext: ext || origExt, mime: r.mime }
}
// 저장 실패 측정: 잠금 키를 모르면 lock, 그 밖의 실패는 upload (코드만)
function failUpload(r) {
  if (r && r.code === 'LOCK') metrics.fail('lock', 'LOCK')
  else metrics.fail('upload', codeOf(r, 'FAILED'))
}
const converted = (ext) => (kind === 'office' && ext && ext !== origExt ? s.value.saveAs(ext) + ' · ' : '')

const pad2 = (n) => String(n).padStart(2, '0')
function mediaOutName(ext) {
  if (mediaTool === 'sign') {
    const d = new Date()
    return `signature-${d.getFullYear()}${pad2(d.getMonth() + 1)}${pad2(d.getDate())}-${pad2(d.getHours())}${pad2(d.getMinutes())}.${ext || 'png'}`
  }
  return `${baseNameOf(name.value)}-edited.${ext || origExt}`
}

// 사진·영상·사인: 원본은 두고 방에 새 파일로 올린다
async function addToRoom(how) {
  if (busy.value) return
  menuOpen.value = false
  busy.value = true
  working.value = true
  progressPct.value = null
  setMsg(s.value.working(null))
  try {
    let out
    try { out = await exportDoc(undefined) } catch (e) { metrics.fail('export', codeOf(e)); setMsg(s.value.exfail); return }
    const up = mediaOutName(out.ext)
    const f = new File([out.data], up, { type: out.mime || 'application/octet-stream' })
    if (f.size > props.hooks.maxBytes) { metrics.fail('upload', 'TOO_LARGE'); setMsg(s.value.upfail); return }
    setMsg(s.value.upping)
    const r = isLocal.value ? await props.hooks.share(f) : await props.hooks.add(current, f, props.scope)
    if (r?.cancelled) { setMsg(''); return }
    if (r && r.ok) {
      setMsg((isLocal.value ? s.value.shareOk : s.value.upNewOk) + up)
      trackEvent('media_edit_save', { tool: mediaTool, method: 'room' })
      metrics.save('add', how, false)
      try { await client.markSaved(); dirty.value = false } catch { /* 표시만 */ }
    } else {
      failUpload(r)
      setMsg(r && r.code === 'LOCK' ? s.value.lockOff : s.value.upfail)
    }
  } catch (e) {
    metrics.fail('upload', codeOf(e))
    setMsg(s.value.upfail)
  } finally {
    busy.value = false
    working.value = false
  }
}

async function addFrame(d) {
  if (mediaTool !== 'video' || !(d?.bytes instanceof ArrayBuffer) || !d.bytes.byteLength) return false
  const up = String(d.name || '').replace(/[\\/]/g, '_') || `${baseNameOf(name.value)}_frame.png`
  const f = new File([d.bytes], up, { type: 'image/png' })
  if (f.size > props.hooks.maxBytes) { metrics.fail('upload', 'TOO_LARGE'); return false }
  const r = await props.hooks.add(current, f, props.scope)
  if (!r?.ok) { failUpload(r); return false }
  trackEvent('media_edit_save', { tool: 'frame', method: 'room' })
  metrics.save('frame', 'menu', false)
  return true
}

async function saveAsToRoom() {
  if (busy.value) return
  menuOpen.value = false
  let out
  busy.value = true
  try { out = await exportDoc(undefined) } catch (e) { metrics.fail('export', codeOf(e)); setMsg(s.value.exfail); busy.value = false; return }
  busy.value = false
  const ext = out.ext || extOf(name.value)
  const typed = window.prompt(s.value.askName, `${baseNameOf(name.value)}${s.value.copySuffix}.${ext}`)
  if (typed == null || !String(typed).trim()) return
  const typedBase = String(typed).trim().replace(new RegExp(`\\.${ext}$`, 'i'), '')
  const up = storedNameOf(`${typedBase}.${ext}`)
  busy.value = true
  setMsg(s.value.upping)
  try {
    const f = new File([out.data], up, { type: out.mime || 'application/octet-stream' })
    if (f.size > props.hooks.maxBytes) { metrics.fail('upload', 'TOO_LARGE'); setMsg(s.value.upfail); return }
    const r = await props.hooks.saveAs(current, f, props.scope)
    if (r && r.ok) {
      metrics.save('save_as', 'menu', !!ext && safeExt(ext) !== safeExt(origExt))
      // 이후 덮어쓰기는 새로 만든 파일을 대상으로 한다
      if (r.next) current = r.next
      name.value = r.name || up
      setMsg(s.value.upok + (r.name || up))
      try { await client.markSaved(); dirty.value = false } catch { /* 표시만 */ }
    } else {
      failUpload(r)
      setMsg(r && r.code === 'LOCK' ? s.value.lockOff : s.value.upfail)
    }
  } catch (e) {
    metrics.fail('upload', codeOf(e))
    setMsg(s.value.upfail)
  } finally {
    busy.value = false
  }
}

// 덮어쓰기 저장. how: 'shortcut'(편집기 안 Ctrl/Cmd+S) | 그 외(메뉴 클릭, 클릭 이벤트가 넘어올 수 있다)는 menu
async function uploadToRoom(how) {
  how = how === 'shortcut' ? 'shortcut' : 'menu'
  if (isMedia) return addToRoom(how)
  if (busy.value) return
  menuOpen.value = false
  busy.value = true
  setMsg(s.value.upping)
  try {
    let out
    try { out = await exportDoc(undefined) } catch (e) { metrics.fail('export', codeOf(e)); setMsg(s.value.exfail); return }
    const note = converted(out.ext)
    if (note) setMsg(note + s.value.upping)
    const up = savedName(name.value, out.ext)
    const f = new File([out.data], up, { type: out.mime || 'application/octet-stream' })
    if (f.size > props.hooks.maxBytes) { metrics.fail('upload', 'TOO_LARGE'); setMsg(s.value.upfail); return }
    const first = isLocal.value
    const r = first ? await props.hooks.share(f) : await props.hooks.replace(current, f, props.scope)
    if (r?.cancelled) { setMsg(''); return }
    if (r && r.ok) {
      if (first && r.next) isLocal.value = false // 이제부터는 방 파일을 덮어쓴다
      metrics.save(first ? 'add' : 'overwrite', how, !!out.ext && safeExt(out.ext) !== safeExt(origExt))
      if (r.next) current = r.next
      const saved = note + (first ? s.value.shareOk : r.removed === false ? s.value.keep : s.value.upok) + up
      setMsg(saved, r.removed === false ? saved : note + s.value.tabSaved(up))
      try { await client.markSaved(); dirty.value = false } catch { /* 표시만 */ }
    } else {
      failUpload(r)
      setMsg(r && r.code === 'LOCK' ? s.value.lockOff : s.value.upfail)
    }
  } catch (e) {
    metrics.fail('upload', codeOf(e))
    setMsg(s.value.upfail)
  } finally {
    busy.value = false
  }
}

async function downloadAs(format, hint = false) {
  if (busy.value) return
  menuOpen.value = false
  busy.value = true
  if (isMedia) { working.value = true; progressPct.value = null; setMsg(s.value.working(null)) }
  try {
    const out = await exportDoc(format || undefined)
    metrics.exported(origExt, out.ext)
    triggerDownload(out.data, isMedia ? mediaOutName(out.ext) : `${baseNameOf(name.value) || 'document'}.${out.ext}`, out.mime)
    if (isMedia) { setMsg(hint ? s.value.localSaved : ''); trackEvent('media_edit_save', { tool: mediaTool, method: 'download' }) }
    const note = converted(out.ext)
    if (note) setMsg(note.replace(/ · $/, ''))
    if (hint) setMsg(note + s.value.localSaved)
    try { await client.markSaved(); dirty.value = false } catch { /* 표시만 */ }
  } catch (e) {
    metrics.fail('export', codeOf(e))
    setMsg(s.value.exfail)
  } finally {
    busy.value = false
    working.value = false
  }
}

// 닫기/뒤로 가기: 변경이 있으면 확인
const confirmLeave = () => !dirty.value || window.confirm(s.value.confirm)
function requestClose() {
  if (!confirmLeave()) return
  finish()
}
// 뒤로 가기: 오버레이 스택이 맨 위일 때 부른다. 변경이 있어 사용자가 취소하면 false 로 닫기를 거부해 시트에 머문다
function onBack() {
  if (!confirmLeave()) return false
  finish()
}
let finished = false
function finish() {
  if (finished) return
  finished = gone = true
  metrics.close(dirty.value, phase.value === 'loading')
  clearInterval(popupTimer)
  if (useTab) { try { livePopup()?.close() } catch { /* 이미 닫힘 */ } }
  emit('close')
}
useOverlay('file-edit', { open: () => true, onClose: requestClose, onBack, esc: false })
function onKey(e) {
  if (e.key !== 'Escape') return
  if (menuOpen.value) menuOpen.value = false
  else requestClose()
}

onMounted(() => {
  document.addEventListener('keydown', onKey)
  if (useTab) window.addEventListener('beforeunload', onBeforeUnload)
  metrics.open()
  if (tooBig) metrics.fail('too_large', 'SIZE')
  else setup()
})
onBeforeUnmount(() => {
  gone = true
  aborter.abort()
  document.removeEventListener('keydown', onKey)
  window.removeEventListener('beforeunload', onBeforeUnload)
  clearInterval(popupTimer)
  clearTimeout(msgTimer)
  unsubs.forEach((u) => u())
  client?.destroy()
})
</script>

<template>
  <div class="fe-root" role="dialog" aria-modal="true" :aria-label="name" data-testid="edit-sheet">
    <div class="fe-bar" :style="barStyle" data-testid="edit-bar">
      <span class="fe-name" :title="name" data-testid="edit-name">{{ name }}</span>
      <span v-if="dirty" class="fe-dot" data-testid="edit-dirty">{{ s.changed }}</span>
      <span class="fe-msg" role="status" data-testid="edit-msg">{{ working && isMedia ? s.working(progressPct) : barMsg || (isLocal ? s.localNote : '') }}</span>
      <div class="fe-actions">
        <button v-if="phase === 'ready'" type="button" class="fe-g" aria-haspopup="menu" :aria-expanded="menuOpen" data-testid="edit-save" @click="menuOpen = !menuOpen">{{ s.save }}</button>
        <button type="button" class="fe-g fe-gi" :aria-label="s.close" :title="s.close" data-testid="edit-close" @click="requestClose">✕</button>
      </div>
      <div v-if="menuOpen" class="fe-menu" role="menu" data-testid="edit-menu">
        <button type="button" role="menuitem" class="fe-primary-item" data-testid="edit-upload" :disabled="busy" @click="uploadToRoom">{{ isLocal ? s.share : isMedia ? s.upNew : s.up }}</button>
        <button v-if="!isMedia && !isLocal" type="button" role="menuitem" data-testid="edit-saveas" :disabled="busy" @click="saveAsToRoom">{{ s.saveAs2 }}</button>
        <button v-for="it in downloadItems" :key="it.key" type="button" role="menuitem" :data-testid="'edit-dl-' + it.key" :disabled="busy" @click="downloadAs(it.format)">{{ it.label }}</button>
      </div>
    </div>

    <div class="fe-body">
      <iframe
        v-if="!tooBig && !useTab"
        ref="frameEl"
        class="fe-frame"
        :src="frameSrc"
        :title="name"
        allow="clipboard-read; clipboard-write; fullscreen; tools"
        data-testid="edit-frame"
      ></iframe>
      <div v-if="useTab && phase !== 'error'" class="fe-cover" role="status" data-testid="edit-tab">
        <template v-if="tabBlocked">
          <p class="fe-cover-t">{{ s.tabBlocked }}</p>
          <button type="button" class="fe-btn" data-testid="edit-tab-open" @click="retryOpenTab">{{ s.tabOpenBtn }}</button>
        </template>
        <template v-else>
          <span v-if="phase === 'loading'" class="fe-spin" aria-hidden="true"></span>
          <p class="fe-cover-t">{{ phase === 'loading' ? s.loading : s.tabOpen }}</p>
          <p v-if="stepText" class="fe-cover-s">{{ stepText }}</p>
          <p v-if="phase === 'ready'" class="fe-cover-s fe-tab-hint">{{ s.tabHint }}</p>
          <button type="button" class="fe-btn" data-testid="edit-tab-go" @click="focusEditorTab">{{ s.tabGo }}</button>
        </template>
      </div>
      <div v-else-if="phase === 'loading'" class="fe-cover" role="status" data-testid="edit-loading">
        <span class="fe-spin" aria-hidden="true"></span>
        <p class="fe-cover-t">{{ s.loading }}</p>
        <p v-if="kind === 'office'" class="fe-cover-s">{{ s.slow }}</p>
        <p v-if="stepText" class="fe-cover-s">{{ stepText }}</p>
      </div>
      <div v-else-if="phase === 'error'" class="fe-cover" role="alert" data-testid="edit-error">
        <p class="fe-cover-t">{{ shownError }}</p>
        <template v-if="oversize && !isMedia">
          <p class="fe-cover-s fe-tab-hint" data-testid="edit-big-hint">{{ isLocal ? s.bigHintLocal : bigGet === 'done' ? s.bigDone : bigGet === 'fail' ? s.failFile : s.bigHint }}</p>
          <button v-if="!isLocal" type="button" class="fe-btn" data-testid="edit-big-download" :disabled="bigGet === 'busy'" @click="downloadOriginal">{{ bigGet === 'busy' ? `${s.fileBusy}${bigPct == null ? '' : ` ${bigPct}%`}` : s.bigGet }}</button>
        </template>
        <button type="button" class="fe-btn" :class="{ 'fe-btn-2': oversize && !isMedia && !isLocal }" data-testid="edit-error-close" @click="requestClose">{{ s.close }}</button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.fe-root { position: fixed; inset: 0; z-index: 70; display: flex; flex-direction: column; background: var(--color-surface); color: var(--color-text-primary); border: 0; border-radius: 0; }
/* 상단 바 32px: 편집기가 알려준 메뉴줄 색(--bar-*)으로 칠해 이음새를 없앤다. 오기 전에는 앱 테마 토큰 */
.fe-bar { --bar-bg: var(--color-surface); --bar-fg: var(--color-text-primary); --bar-bd: var(--color-border); position: relative; display: flex; align-items: center; gap: 8px; height: 32px; flex: none; padding: 0 6px 0 10px; background: var(--bar-bg); color: var(--bar-fg); border-bottom: 1px solid var(--bar-bd); font-size: 13px; white-space: nowrap; }
.fe-name { flex: 0 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; font-size: 13px; }
.fe-dot { display: inline-flex; align-items: center; gap: 5px; font-size: 12px; opacity: 0.75; flex: none; }
.fe-dot::before { content: ''; width: 7px; height: 7px; background: var(--color-primary); }
.fe-msg { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; font-size: 12px; opacity: 0.75; }
.fe-actions { display: flex; gap: 2px; margin-left: auto; flex: none; }
.fe-g { height: 28px; padding: 0 8px; border: 0; border-radius: 0; background: transparent; color: inherit; font: inherit; cursor: pointer; }
.fe-gi { width: 28px; padding: 0; }
.fe-g:hover, .fe-menu button:hover:not(:disabled) { background: color-mix(in srgb, currentColor 10%, transparent); }
.fe-menu { position: absolute; right: 6px; top: calc(100% + 1px); z-index: 5; display: flex; flex-direction: column; min-width: 170px; background: var(--bar-bg); color: var(--bar-fg); border: 2px solid var(--color-ink); border-radius: 0; }
.fe-menu button { height: 34px; padding: 0 12px; border: 0; background: transparent; color: inherit; font: inherit; text-align: left; cursor: pointer; }
.fe-menu button:disabled { opacity: 0.5; cursor: default; }
.fe-primary-item { font-weight: 700; }
.fe-body { position: relative; flex: 1; min-height: 0; }
.fe-frame { position: absolute; inset: 0; width: 100%; height: 100%; border: 0; background: var(--color-surface); }
.fe-cover { position: absolute; inset: 0; z-index: 2; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 8px; padding: 16px; text-align: center; background: var(--color-surface); }
.fe-cover-t { margin: 0; font-size: 14px; font-weight: 700; }
.fe-cover-s { margin: 0; font-size: 12px; color: var(--color-text-secondary); }
.fe-tab-hint { max-width: 420px; line-height: 1.5; }
.fe-spin { width: 24px; height: 24px; border: 3px solid var(--color-border); border-top-color: var(--color-ink); border-radius: 50%; animation: fe-rot 0.8s linear infinite; }
@keyframes fe-rot { to { transform: rotate(360deg); } }
.fe-btn { min-height: 44px; margin-top: 8px; padding: 0 20px; border: 2px solid var(--color-ink); border-radius: 0; background: var(--color-ink); color: var(--color-on-ink); font: inherit; font-size: 14px; font-weight: 800; cursor: pointer; }
.fe-btn:hover { opacity: 0.9; }
.fe-btn:disabled { opacity: 0.6; cursor: default; }
.fe-btn-2 { margin-top: 0; background: transparent; color: var(--color-ink); }
</style>
