<script setup>
import { useFileRow } from '../../composables/items/useFileRow'
/**
 * 비밀번호로 잠긴 파일 카드.
 * 일반 파일 카드(FileCard)와 같은 칸 구성·크기를 쓴다: 체크박스 · 아이콘 · 이름/메타 2줄 · 주 버튼 · 더보기.
 * 카드 안에 줄을 더하지 않아 어떤 상태에서도 높이가 바뀌지 않는다.
 * - 비밀번호는 "풀기"를 누르면 뜨는 시트(더보기 시트와 같은 스타일)에서 받는다.
 * - 목록에서는 원래 이름 대신 알아볼 수 없는 문자를 보여 준다. 내가 보냈거나 이번 접속에서 푼 파일은 원래 이름.
 * - 메타 줄은 일반 카드와 같은 내용(보낸 사람 · 용량 · 시간)으로 고정해 좁은 화면에서도 줄 수가 같다.
 *   받는 중 진행률은 주 버튼 안의 %와 카드 아래 테두리의 얇은 막대로, 풀린 상태는 열린 자물쇠로 보여 준다.
 *   시트 밖에서 난 오류는 알림 토스트로 띄운다.
 * - 이번 접속에서 비밀번호를 확인했거나 내가 잠근 파일은 "…" → QR로 공유할 수 있다.
 *   QR·링크에는 이 파일의 키가 들어 있어 가진 사람은 비밀번호 없이 받는다 (lockedLink.js).
 * 미리보기·썸네일은 없다.
 */
import { ref, computed, onMounted, onUnmounted, watch, nextTick } from 'vue'
import { useOverlay } from '../../composables/ui/useOverlay'
import { useI18n } from 'vue-i18n'
import { formatFileSize, getFileType } from '../../utils/fileUtils'
import { useRelativeTime } from '../../composables/ui/useRelativeTime'
import SenderLabel from '../devices/SenderLabel.vue'
import ReceivedDevices from './ReceivedDevices.vue'
import { useReceived } from '../../composables/items/useReceived'
import { canShareAsFile, shareRoomFile } from '../../services/nativeShare'
import { socketService } from '../../services/socketService'
import { useScopeAccent } from '../../composables/ui/useScopeAccent'
import { useLockState } from '../../composables/items/useLockState'
import { usePrivateRooms } from '../../composables/room/usePrivateRooms'
import { openLockedFile, createLockedShareLink } from '../../services/lockedDownloader'
import FileQRCodeModal from '../sheets/FileQRCodeModal.vue'
import { r2Service } from '../../services/r2Service.js'
import { runPassive } from '../../services/lockedPassive.js'
import { trackEvent } from '../../utils/analytics'
import { canEditOn, mediaBadgeFor } from '../../utils/editTarget'
import { canConvertToPdf } from '../../utils/convertPdf'
import { isPhone } from '../../utils/isPhone'
import { withVia } from '../../utils/folderMetrics'
import { useNotification } from '../../composables/ui/useNotification'

const { t, locale } = useI18n()
const props = defineProps({
  file: { type: Object, required: true },
  scope: { type: String, default: 'ip' },
  /** 1:1 방에서만 true: 방 키로 지울 수 있어 일괄 삭제 대상으로 고를 수 있다 */
  selectable: { type: Boolean, default: false },
  isSelected: { type: Boolean, default: false },
  /** 모바일 셸 선택 모드: 체크박스를 그린다 */
  selectMode: { type: Boolean, default: false },
  mobile: { type: Boolean, default: false }
})
const emit = defineEmits(['delete-file', 'toggle-selection', 'edit-file', 'convert-pdf', 'copy-image', 'long-press'])
const {
  bg: accentBg,
  text: accentText,
  bgSoft10: accentBgSoft10,
  hoverBorder50: accentHoverBorder50,
  borderL: accentBorderL,
  bgSoft5: accentBgSoft5,
  accentColor
} = useScopeAccent(() => props.scope)
const lockState = useLockState()
const received = useReceived()
const isReceived = computed(() => received.of(props.file).length > 0)
const notification = useNotification()

const { press, markActionClick, onRowKey, onRowClick } = useFileRow(props, emit, { selectable: () => props.selectable })

const HEX = '0123456789abcdef'
const scramble = (n) => Array.from({ length: n }, () => HEX[Math.floor(Math.random() * 16)]).join('')
const placeholderName = scramble(16) + '…'

// idle | checking(비밀번호 확인) | downloading | done
const phase = ref('idle')
const password = ref('')
const showPassword = ref(false)
const message = ref('') // 시트 안 메시지 (틀림·시도 초과 등)
const shaking = ref(false)
const percent = ref(0)
const lockedOut = ref(false)
const revealing = ref('') // 이름 복원 애니메이션 중 표시 문자열
const isPasswordSheetOpen = ref(false)
const isActionsSheetOpen = ref(false)
// 비밀번호 시트·더보기 시트: 뒤로 가기는 맨 위 시트 하나만 닫는다
useOverlay('locked-password', { open: () => isPasswordSheetOpen.value, onClose: () => closePasswordSheet(), esc: false })
useOverlay('locked-actions', { open: () => isActionsSheetOpen.value, onClose: () => closeActionsSheet(), esc: false })
const passwordInput = ref(null)
let revealTimer = null

const knownName = computed(() => lockState.nameFor(props.file.roomId, props.file.name))
const displayName = computed(() => revealing.value || knownName.value || placeholderName)
const isPlain = computed(() => !!revealing.value || !!knownName.value)
const uploadTime = useRelativeTime(() => props.file.created)
const meta = computed(() => ({ size: formatFileSize(props.file.size), time: uploadTime.value }))
const busy = computed(() => phase.value === 'checking' || phase.value === 'downloading')

// 받기가 끝난 직후 몇 초: "저장됨"을 보이고, 실수로 다시 누른 두 번째 받기를 막는다.
// iOS/iPadOS Safari는 100%가 된 뒤에야 자체 "다운로드하겠습니까?" 창을 띄우므로 안내 문구도 함께 보인다.
const SAVED_MS = 6000
const justSaved = ref(false)
let savedTimer = null
const isIosSafari = () => {
  if (typeof navigator === 'undefined') return false
  const ua = navigator.userAgent || ''
  return /iPad|iPhone|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)
}
const showIosHint = ref(false)
function markSaved() {
  justSaved.value = true
  showIosHint.value = isIosSafari()
  if (showIosHint.value) notification.showInfo(t('file.iosSaveHint'), SAVED_MS)
  clearTimeout(savedTimer)
  savedTimer = setTimeout(() => { justSaved.value = false; showIosHint.value = false }, SAVED_MS)
}
onUnmounted(() => clearTimeout(savedTimer))

// 이번 접속에서 같은 비밀번호 묶음(salt)을 이미 풀었거나 내가 잠갔으면 시트 없이 바로 받는다.
// salt는 공개 정보라 meta로 확인한다 (keyring이 비어 있으면 요청하지 않는다).
// 그룹·1:1 방 파일은 모두 방 열쇠로 잠기므로 서버에 묻지 않고, 그 밖의 파일은 한 번 받은 salt를 기억해 다시 묻지 않는다.
const privateRooms = usePrivateRooms()
let alive = true
onUnmounted(() => { alive = false })
const isAlive = () => alive
const hasKey = ref(false)
let checkingKey = false
async function checkKnownKey() {
  if (checkingKey || hasKey.value || lockState.version === 0) return
  const { roomId, name: id } = props.file
  let salt = privateRooms.lockFor(roomId)?.salt || lockState.saltFor(roomId, id)
  if (!salt) {
    checkingKey = true
    try {
      salt = (await runPassive(() => r2Service.lockedMeta(roomId, id), isAlive))?.salt || null
      lockState.rememberSalt(roomId, id, salt)
    } catch {
      /* 확인 실패는 무시: 풀기 버튼을 그대로 보여 준다 */
    } finally {
      checkingKey = false
    }
  }
  hasKey.value = !!(salt && lockState.keyFor(salt))
}
onMounted(checkKnownKey)

// 1:1 방의 파일: 방 키가 이미 keyring에 있으므로 이름을 자동으로 풀어 보여 준다(받기는 하지 않음)
let autoRevealing = false
async function autoRevealName() {
  if (autoRevealing || knownName.value || !privateRooms.has(props.file.roomId)) return
  autoRevealing = true
  try {
    const { roomId, name: id } = props.file
    await runPassive(async () => {
      if (!knownName.value) await openLockedFile({ roomId, id, lockState, download: false })
    }, isAlive)
  } catch {
    /* 실패하면 기존처럼 알아볼 수 없는 문자열로 둔다 */
  } finally {
    autoRevealing = false
  }
}
onMounted(autoRevealName)
// 목록을 다시 읽어도 카드는 그대로 남는다. 앞서 실패한 확인·이름 풀기는 목록이 새로 오거나 열쇠가 늘 때 다시 해 본다
watch([() => lockState.version, () => props.file], () => { checkKnownKey(); autoRevealName() })

// 삭제는 지울 수 있는 증명이 있을 때만: 내가 올린 파일(삭제 키) 또는 이번 접속에서 같은 비밀번호를 확인한 경우
const canDelete = computed(() =>
  !!lockState.deleteKeyFor(props.file.roomId, props.file.name) || hasKey.value || phase.value === 'done'
)
// QR 공유: 이 파일의 키를 풀 수 있을 때만 (내가 잠갔거나 이번 접속에서 같은 비밀번호를 확인)
const canShareQR = computed(() => hasKey.value || phase.value === 'done')
const qrFile = ref(null)
const isQRModalOpen = ref(false)
const qrPreparing = ref(false)
// 주 버튼: 바로 받을 수 있으면 "받기", 아니면 "풀기"
const canReceiveDirectly = computed(() => phase.value === 'done' || !!knownName.value || hasKey.value)

/** 원래 이름이 한 글자씩 돌아오는 연출 (실제로 풀린 직후에만) */
function reveal(name) {
  clearInterval(revealTimer)
  const reduce = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  if (reduce) { revealing.value = ''; return }
  const chars = [...name]
  const started = Date.now()
  const duration = 600
  revealTimer = setInterval(() => {
    const p = Math.min(1, (Date.now() - started) / duration)
    const k = Math.floor(chars.length * p)
    revealing.value = chars.slice(0, k).join('') + scramble(chars.length - k)
    if (p >= 1) {
      clearInterval(revealTimer)
      revealing.value = ''
    }
  }, 40)
}

function shake() {
  shaking.value = false
  requestAnimationFrame(() => { shaking.value = true })
}

async function openPasswordSheet() {
  message.value = lockedOut.value ? t('lock.lockedOut') : ''
  isPasswordSheetOpen.value = true
  await nextTick()
  passwordInput.value?.focus()
}

function closePasswordSheet() {
  if (phase.value === 'checking') return
  isPasswordSheetOpen.value = false
  password.value = ''
  showPassword.value = false
}

function handlePasswordBackdrop(event) {
  if (event.target === event.currentTarget) closePasswordSheet()
}

/** 주 버튼 */
function handlePrimary() {
  if (busy.value) return
  if (canReceiveDirectly.value) {
    // 방금 받은 직후 다시 누르면 확인을 거친다 (iOS 다운로드 창을 못 보고 다시 누르는 경우)
    if (justSaved.value && !window.confirm(t('file.saveAgainConfirm'))) return
    open()
  } else {
    openPasswordSheet()
  }
}

/** 받기: 비밀번호가 있으면 그것으로, 없으면 이번 접속에서 확인한 키로 */
async function open(pw) {
  if (busy.value || lockedOut.value) return
  message.value = ''
  phase.value = 'checking'
  percent.value = 0
  try {
    await openLockedFile({
      roomId: props.file.roomId,
      id: props.file.name,
      password: pw || undefined,
      lockState,
      onName: (name) => {
        // 비밀번호가 맞았다 → 시트를 닫고 카드에서 진행률을 보여 준다
        phase.value = 'downloading'
        isPasswordSheetOpen.value = false
        password.value = ''
        showPassword.value = false
        reveal(name)
      },
      onProgress: (p) => { percent.value = p }
    })
    phase.value = 'done'
    percent.value = 0
    markSaved()
    socketService.notifyReceived([props.file])
    trackEvent('locked_download_complete', withVia({ size_mb: Math.round((props.file.size || 0) / 1024 / 1024) }, [props.file]))
  } catch (err) {
    phase.value = 'idle'
    percent.value = 0
    const code = err?.code
    if (code === 'NEED_PASSWORD') {
      // 이번 접속에서 이 비밀번호 묶음을 푼 적이 없다 → 시트로 묻는다
      hasKey.value = false
      openPasswordSheet()
    } else if (code === 'WRONG_PASSWORD') {
      if (err.remaining === 0) lockedOut.value = true
      message.value = typeof err.remaining === 'number'
        ? t('lock.wrongPassword', { count: err.remaining })
        : t('lock.wrongPasswordNoCount')
      if (!isPasswordSheetOpen.value) openPasswordSheet()
      shake()
    } else if (code === 'LOCKED_OUT') {
      lockedOut.value = true
      message.value = t('lock.lockedOut')
      if (!isPasswordSheetOpen.value) notification.showError(t('lock.lockedOut'))
    } else {
      const text = code === 'LOCK_TOO_LARGE_FOR_DEVICE'
        ? t('lock.tooLargeForDevice', { size: '500MB' })
        : (err?.status === 404 || code === 'LOCKED_NOT_FOUND')
          ? t('lock.errors.notFound')
          : t('lock.errors.downloadFailed')
      if (isPasswordSheetOpen.value) message.value = text
      else notification.showError(text)
    }
  }
}

function submitPassword() {
  if (!password.value || phase.value === 'checking') return
  open(password.value)
}

function openActionsSheet(event) {
  event?.stopPropagation()
  isActionsSheetOpen.value = true
}

function closeActionsSheet() {
  isActionsSheetOpen.value = false
}

function handleActionsBackdrop(event) {
  if (event.target === event.currentTarget) closeActionsSheet()
}

async function handleSheetQR() {
  if (qrPreparing.value) return
  qrPreparing.value = true
  try {
    const link = await createLockedShareLink({ roomId: props.file.roomId, id: props.file.name, lockState })
    qrFile.value = link
    closeActionsSheet()
    isQRModalOpen.value = true
    trackEvent('qr_open', { qr_type: 'locked' })
  } catch (err) {
    closeActionsSheet()
    notification.showError(
      err?.code === 'NEED_PASSWORD' ? t('lock.qrNeedKey')
        : (err?.status === 404 || err?.code === 'LOCKED_NOT_FOUND') ? t('lock.errors.notFound')
          : t('lock.qrFailed')
    )
  } finally {
    qrPreparing.value = false
  }
}

// 수정: 원래 이름을 이미 알고(푼 상태) 바로 받을 수 있을 때만, 폰 제외. 풀기는 App의 기존 복호화 경로를 쓴다
const phone = isPhone()
const canEdit = computed(() => canEditOn(knownName.value, phone) && canReceiveDirectly.value)
const showNewBadge = computed(() => canEdit.value && mediaBadgeFor(knownName.value))
const editLabel = computed(() => (String(locale?.value ?? '').startsWith('ko') ? '수정' : 'Edit'))
function handleSheetEdit() {
  closeActionsSheet()
  emit('edit-file', props.file, 'menu')
}

const canConvert = computed(() => canConvertToPdf(knownName.value) && canReceiveDirectly.value)
function handleSheetConvert() {
  closeActionsSheet()
  emit('convert-pdf', props.file)
}

// 원래 이름을 알고 바로 받을 수 있을 때만: 이 기기에서 풀어 클립보드·공유 시트로 넘긴다
const canCopy = computed(() => getFileType(knownName.value || '') === 'image' && canReceiveDirectly.value)
function handleSheetCopy() {
  closeActionsSheet()
  emit('copy-image', props.file)
}
// 링크는 열쇠가 들어 있어 따로 QR 메뉴로 주고, 공유는 파일을 넘길 수 있을 때만 보인다
const canShare = computed(() => canReceiveDirectly.value && canShareAsFile(knownName.value, props.file.size))
function handleSheetShare() {
  closeActionsSheet()
  shareRoomFile(props.file, { lockState, notification, onShared: () => trackEvent('file_native_share', { kind: 'locked' }) })
}

function handleSheetDelete() {
  closeActionsSheet()
  emit('delete-file', props.file)
}

onUnmounted(() => clearInterval(revealTimer))
</script>

<template>
  <div
    class="group file-row min-h-[62px] sm:min-h-[70px] relative overflow-hidden flex flex-nowrap items-center gap-1.5 p-2 sm:gap-3 sm:p-3 rounded-none border bg-surface transition-colors duration-200"
    :class="[isSelected ? (mobile ? 'border-ink outline outline-2 outline-ink -outline-offset-2' : 'border-ink file-row-selected') : 'border-border', selectable ? 'cursor-pointer select-none' : '']"
    :data-selected="isSelected ? 'true' : undefined"
    :role="mobile && selectMode && selectable ? 'checkbox' : undefined"
    :aria-checked="mobile && selectMode && selectable ? (isSelected ? 'true' : 'false') : undefined"
    :aria-label="mobile && selectMode && selectable ? t('file.selectFile', { name: isPlain ? displayName : t('lock.lockedFile') }) : undefined"
    :tabindex="mobile && selectMode && selectable ? 0 : undefined"
    @keydown="onRowKey"
    data-testid="locked-file"
    @click.capture="markActionClick"
    @click="onRowClick"
    v-on="mobile ? { pointerdown: press.onPointerdown, pointermove: press.onPointermove, pointerup: press.onPointerup, pointercancel: press.onPointercancel, pointerleave: press.onPointerleave } : {}"
  >
    <input
      v-if="selectable && !mobile"
      type="checkbox"
      class="sr-only"
      :checked="isSelected"
      :aria-label="t('file.selectFile', { name: isPlain ? displayName : t('lock.lockedFile') })"
      data-testid="row-select"
      @change="emit('toggle-selection', file)"
      @keydown.enter.prevent="emit('toggle-selection', file)"
    />
    <!-- 아이콘 칸: 자물쇠 (풀리면 열린 자물쇠). 선택 표시는 행 테두리만 두껍게 -->
    <div class="relative w-8 h-8 sm:w-10 sm:h-10 shrink-0" data-testid="select-tile">
        <div
          class="w-8 h-8 sm:w-10 sm:h-10 rounded-none flex items-center justify-center"
          :class="[accentBgSoft10, accentText]"
          :title="phase === 'done' ? t('lock.unlockedHere') : t('lock.lockedFile')"
          data-testid="locked-icon"
          :data-state="phase === 'done' ? 'open' : 'locked'"
        >
          <svg v-if="phase === 'done'" class="lock-svg" viewBox="0 0 24 24"><rect x="5" y="11" width="14" height="9" rx="2" /><path d="M8 11V8a4 4 0 0 1 7.5-2" /></svg>
          <svg v-else class="lock-svg" viewBox="0 0 24 24"><rect x="5" y="11" width="14" height="9" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></svg>
          <span v-if="mobile && selectMode && selectable" class="absolute inset-0 flex items-center justify-center rounded-none bg-ink text-on-ink transition-opacity duration-[120ms] motion-reduce:transition-none pointer-events-none" :class="isSelected ? 'opacity-100' : 'opacity-0'" data-testid="select-check" aria-hidden="true">
        <svg class="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="5 12.5 10 17.5 19 7" /></svg>
      </span>
    </div>
    </div>

    <!-- 이름 + 2행 "보낸 사람 · 용량 · 시간(상태)" — 일반 카드와 같은 순서 -->
    <div class="file-info flex-1 min-w-0">
      <p
        class="file-name text-sm font-medium truncate m-0"
        :class="[isPlain ? 'text-text-primary' : 'text-text-secondary']"
       
        :title="isPlain ? displayName : t('lock.hiddenName')"
        data-testid="locked-name"
      >{{ displayName }}</p>
      <p class="file-meta flex flex-nowrap items-center gap-x-1 whitespace-nowrap truncate text-xs text-text-secondary mt-0.5 m-0 min-w-0 overflow-hidden" data-testid="locked-meta">
        <!-- 좁은 화면에서는 보낸 사람·용량이 잘리지 않게 뺀다 (왼쪽 자물쇠 그림이 같은 뜻) -->
        <span v-if="isPlain" data-testid="locked-lock-tag" class="max-sm:hidden shrink-0 inline-flex items-center border border-ink text-ink text-[10px] leading-4 font-bold px-1 rounded-[2px] whitespace-nowrap">{{ t('lock.tag') }}</span>
        <SenderLabel v-if="file.uploader" :sender="file.uploader" :received-count="received.of(file).length" class="shrink min-w-0" />
        <span v-if="file.uploader" aria-hidden="true">·</span>
        <span class="whitespace-nowrap" :class="{ 'shrink-0': isReceived }">{{ meta.size }}</span>
        <span aria-hidden="true">·</span>
        <span class="whitespace-nowrap" :class="{ 'min-w-0 truncate': isReceived }">{{ meta.time }}</span>
      </p>
    </div>

    <!-- 액션 영역: 일반 카드와 같은 버튼 2개 -->
    <div class="file-actions flex items-center gap-1.5 sm:gap-2 shrink-0 ml-auto" :class="{ invisible: mobile && selectMode && selectable }" data-testid="file-actions">
      <button
        type="button"
        class="download-btn shrink-0 min-h-[44px] min-w-[44px] px-3 sm:px-4 rounded-none text-on-accent text-sm font-extrabold inline-flex items-center justify-center gap-1"
        :class="[accentBg, { 'opacity-50': lockedOut && !canReceiveDirectly }]"
        :disabled="busy || (lockedOut && !canReceiveDirectly)"
        :aria-label="busy ? (phase === 'checking' ? t('lock.checking') : t('lock.decrypting', { percent })) : `${canReceiveDirectly ? t('file.receive') : t('lock.unlock')}: ${isPlain ? displayName : t('lock.lockedFile')}`"
        data-testid="locked-open"
        @click="handlePrimary"
      >
        <span v-if="busy" class="tabular-nums" role="status" data-testid="locked-progress-label">{{ phase === 'checking' ? '…' : percent + '%' }}</span>
        <svg v-else-if="justSaved" xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" data-testid="locked-saved-check"><polyline points="20 6 9 17 4 12" /></svg>
        <svg v-else-if="canReceiveDirectly" xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
          <polyline points="7 10 12 15 17 10" />
          <line x1="12" y1="15" x2="12" y2="3" />
        </svg>
        <svg v-else xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <rect x="5" y="11" width="14" height="9" rx="2" />
          <path d="M8 11V8a4 4 0 0 1 7.5-2" />
        </svg>
        <span v-if="!busy" :class="justSaved ? '' : 'hidden sm:inline'" :data-testid="justSaved ? 'locked-saved-label' : undefined">{{ justSaved ? t('file.saved') : canReceiveDirectly ? t('file.receive') : t('lock.unlock') }}</span>
      </button>

      <button
        type="button"
        class="more-btn shrink-0 w-11 h-11 flex items-center justify-center rounded-none border border-border bg-background text-text-primary"
        :title="t('file.moreActions')"
        :aria-label="t('file.moreActions')"
        aria-haspopup="dialog"
        data-testid="locked-more"
        @click="openActionsSheet"
      >
        <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <circle cx="5" cy="12" r="2" />
          <circle cx="12" cy="12" r="2" />
          <circle cx="19" cy="12" r="2" />
        </svg>
      </button>
    </div>

    <!-- 받는 중: 카드 높이를 바꾸지 않도록 아래 테두리에 겹쳐 그리는 얇은 막대 -->
    <div
      v-if="phase === 'downloading'"
      class="absolute left-0 bottom-0 h-0.5 transition-[width] duration-100 ease-linear"
      :class="accentBg"
      :style="{ width: percent + '%' }"
      aria-hidden="true"
      data-testid="locked-progress"
    ></div>

    <!-- 비밀번호 시트 (더보기 시트와 같은 스타일) -->
    <Teleport to="body">
      <Transition name="sheet">
        <div
          v-if="isPasswordSheetOpen"
          class="fixed inset-0 bg-black/70 z-50 flex items-end sm:items-center sm:justify-center"
          role="dialog"
          aria-modal="true"
          :aria-label="t('lock.sheetTitle')"
          data-testid="locked-password-sheet"
          @click="handlePasswordBackdrop"
          @keydown.esc="closePasswordSheet"
        >
          <form
            class="w-full sm:w-80 bg-surface rounded-none p-4 pb-[calc(env(safe-area-inset-bottom)+1rem)]"
            :class="{ shake: shaking }"
            @submit.prevent="submitPassword"
            @animationend="shaking = false"
            @click.stop
          >
            <p class="text-sm font-semibold text-text-primary m-0">{{ t('lock.sheetTitle') }}</p>
            <p class="flex items-center gap-x-1 text-xs text-text-secondary mt-1 mb-3 m-0 min-w-0 overflow-hidden">
              <span class="whitespace-nowrap">{{ t('lock.lockedFile') }}</span>
              <span aria-hidden="true">·</span>
              <span class="whitespace-nowrap">{{ meta.size }}</span>
              <template v-if="file.uploader">
                <span aria-hidden="true">·</span>
                <SenderLabel :sender="file.uploader" class="shrink min-w-0" />
              </template>
            </p>
            <div class="flex items-center min-h-[44px] rounded-none border border-border bg-background pl-3 pr-1">
              <input
                ref="passwordInput"
                v-model="password"
                :type="showPassword ? 'text' : 'password'"
                autocomplete="off"
                data-1p-ignore
                data-lpignore="true"
                data-bwignore
                :placeholder="t('lock.passwordPlaceholder')"
                :aria-label="t('lock.passwordPlaceholder')"
                :disabled="lockedOut || phase === 'checking'"
                class="flex-1 min-w-0 bg-transparent text-sm text-text-primary outline-none"
                data-testid="locked-password"
              />
              <button
                type="button"
                class="shrink-0 px-2 min-h-[36px] text-xs text-text-secondary"
                :aria-pressed="showPassword"
                @click="showPassword = !showPassword"
              >{{ showPassword ? t('lock.hidePassword') : t('lock.showPassword') }}</button>
            </div>
            <p class="text-xs text-red-500 min-h-[18px] mt-1.5 m-0" role="status" data-testid="locked-message">{{ message }}</p>
            <div class="flex gap-2 justify-end mt-2">
              <button
                type="button"
                class="min-h-[44px] px-5 rounded-none border-2 border-ink text-ink hover:bg-tint text-sm font-bold"
                :disabled="phase === 'checking'"
                @click="closePasswordSheet"
              >{{ t('notification.cancel') }}</button>
              <button
                type="submit"
                class="min-h-[44px] px-5 rounded-none text-on-accent text-sm font-extrabold disabled:opacity-50"
                :class="accentBg"
                :disabled="!password || lockedOut || phase === 'checking'"
                data-testid="locked-submit"
              >{{ phase === 'checking' ? t('lock.checking') : t('lock.unlock') }}</button>
            </div>
          </form>
        </div>
      </Transition>
    </Teleport>

    <FileQRCodeModal
      v-if="qrFile"
      :file="qrFile"
      :is-open="isQRModalOpen"
      :scan-text="t('lock.qrScan')"
      :hint="t('lock.qrHint')"
      error-correction-level="M"
      link-type="locked"
      @close="isQRModalOpen = false"
    />

    <!-- 더보기 시트: QR(키가 있을 때), 지울 수 있으면 "삭제", 아니면 안내 한 줄 -->
    <Teleport to="body">
      <Transition name="sheet">
        <div
          v-if="isActionsSheetOpen"
          class="file-actions-sheet fixed inset-0 bg-black/70 z-50 flex items-end sm:items-center sm:justify-center"
          role="dialog"
          aria-modal="true"
          :aria-label="isPlain ? displayName : t('lock.lockedFile')"
          data-testid="locked-actions-sheet"
          @click="handleActionsBackdrop"
          @keydown.esc="closeActionsSheet"
        >
          <div class="w-full sm:w-80 bg-surface rounded-none p-2 pb-[calc(env(safe-area-inset-bottom)+0.5rem)]" @click.stop>
            <p class="px-4 py-2 text-xs text-text-secondary truncate m-0">{{ isPlain ? displayName : t('lock.lockedFile') }}</p>
            <ReceivedDevices :devices="received.of(file)" />
            <button
              v-if="canEdit"
              class="sheet-edit w-full flex items-center gap-3 px-4 min-h-[48px] rounded-none hover:bg-black/5 text-text-primary"
              data-testid="locked-edit-file"
              @click="handleSheetEdit"
            >
              <svg class="w-5 h-5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>
              <span class="text-sm font-medium">{{ editLabel }}</span>
              <span v-if="showNewBadge" class="ml-1 px-1.5 text-[10px] font-extrabold bg-ink text-on-ink" data-testid="edit-new-badge">{{ t('file.newFeature') }}</span>
            </button>
            <button
              v-if="canCopy"
              class="sheet-copy w-full flex items-center gap-3 px-4 min-h-[48px] rounded-none hover:bg-black/5 text-text-primary"
              data-testid="locked-copy-image"
              @click="handleSheetCopy"
            >
              <svg class="w-5 h-5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect width="8" height="4" x="8" y="2" rx="1" ry="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/></svg>
              <span class="text-sm font-medium">{{ t('file.copyImage') }}</span>
            </button>
            <button
              v-if="canShare"
              class="sheet-share w-full flex items-center gap-3 px-4 min-h-[48px] rounded-none hover:bg-black/5 text-text-primary"
              data-testid="locked-share"
              @click="handleSheetShare"
            >
              <svg class="w-5 h-5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 7h10v10"/><path d="M7 17 17 7"/></svg>
              <span class="text-sm font-medium">{{ t('file.share') }}</span>
            </button>
            <button
              v-if="canConvert"
              class="sheet-convert-pdf w-full flex items-center gap-3 px-4 min-h-[48px] rounded-none hover:bg-black/5 text-text-primary"
              data-testid="locked-convert-pdf"
              @click="handleSheetConvert"
            >
              <svg class="w-5 h-5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><path d="M14 3v6h6"/><path d="M9 15h6"/></svg>
              <span class="text-sm font-medium">{{ t('file.convertPdf') }}</span>
            </button>
            <button
              v-if="canShareQR"
              class="sheet-qr w-full flex items-center gap-3 px-4 min-h-[48px] rounded-none hover:bg-black/5 text-text-primary disabled:opacity-60"
              :disabled="qrPreparing"
              data-testid="locked-qr"
              @click="handleSheetQR"
            >
              <svg class="w-5 h-5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect width="5" height="5" x="3" y="3"/><rect width="5" height="5" x="16" y="3"/><rect width="5" height="5" x="3" y="16"/><path d="M21 16h-3a2 2 0 0 0-2 2v3"/><path d="M21 21v.01"/><path d="M12 7v3a2 2 0 0 1-2 2H7"/><path d="M12 3h.01"/><path d="M12 16v.01"/><path d="M16 12h1"/><path d="M21 12v.01"/></svg>
              <span class="text-sm font-medium">{{ qrPreparing ? t('lock.qrPreparing') : t('room.qrShareTitle') }}</span>
            </button>
            <button
              v-if="canDelete"
              class="sheet-delete w-full flex items-center gap-3 px-4 min-h-[48px] rounded-none hover:bg-red-500/10 text-red-500"
              data-testid="locked-delete"
              @click="handleSheetDelete"
            >
              <svg class="w-5 h-5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>
              <span class="text-sm font-medium">{{ t('file.delete') }}</span>
            </button>
            <p v-else class="px-4 py-3 text-sm text-text-secondary m-0" data-testid="locked-delete-note">{{ t('lock.errors.deleteForbidden') }}</p>
          </div>
        </div>
      </Transition>
    </Teleport>
  </div>
</template>

<style scoped>
.lock-svg {
  width: 18px;
  height: 18px;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.8;
  stroke-linecap: round;
  stroke-linejoin: round;
}
.sheet-enter-active,
.sheet-leave-active {
  transition: opacity 0.2s ease;
}
.sheet-enter-from,
.sheet-leave-to {
  opacity: 0;
}
.sheet-enter-active > *,
.sheet-leave-active > * {
  transition: transform 0.2s ease;
}
.sheet-enter-from > *,
.sheet-leave-to > * {
  transform: translateY(100%);
}
.shake {
  animation: lock-shake 0.35s;
}
@keyframes lock-shake {
  20%, 60% { transform: translateX(-5px); }
  40%, 80% { transform: translateX(5px); }
}
@media (prefers-reduced-motion: reduce) {
  .shake { animation: none; }
}
</style>
