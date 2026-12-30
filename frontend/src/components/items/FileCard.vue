<script setup>
import { lazyComponent } from '../../utils/lazyComponent'
import { useDialogFocus } from '../../composables/ui/useDialogFocus'
import { useFileRow } from '../../composables/items/useFileRow'
import { ref, computed, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { formatFileSize, getFileType } from '../../utils/fileUtils'
import { useRelativeTime } from '../../composables/ui/useRelativeTime'
import { r2Service } from '../../services/r2Service'
const FileQRCodeModal = lazyComponent(() => import('../sheets/FileQRCodeModal.vue'))
import { useShownOnce } from '../../composables/ui/useShownOnce'
import SenderLabel from '../devices/SenderLabel.vue'
import ReceivedDevices from './ReceivedDevices.vue'
import { useReceived } from '../../composables/items/useReceived'
import { useNotification } from '../../composables/ui/useNotification'
import { canShareAsFile, shareRoomFile } from '../../services/nativeShare'
import FileTypeIcon from '../icons/FileTypeIcon.vue'
import { trackEvent } from '../../utils/analytics'
import { canEditOn, mediaBadgeFor } from '../../utils/editTarget'
import { canConvertToPdf } from '../../utils/convertPdf'
import { isPhone } from '../../utils/isPhone'
import { trackStoreFallback } from '../../utils/storeFallback'
import { useScopeAccent } from '../../composables/ui/useScopeAccent'

const { t, locale } = useI18n()
const notification = useNotification()
const received = useReceived()
const isReceived = computed(() => received.of(props.file).length > 0)

const props = defineProps({
  file: {
    type: Object,
    required: true
  },
  isSelected: {
    type: Boolean,
    default: false
  },
  scope: {
    type: String,
    default: 'ip'
  },
  /** 모바일 셸: 평소에는 행을 눌러도 선택되지 않고, 선택 모드에서만 눌러 고른다(길게 누르면 선택 모드) */
  mobile: { type: Boolean, default: false },
  selectMode: { type: Boolean, default: false }
})

const emit = defineEmits(['copy-image', 'toggle-selection', 'download-file', 'delete-file', 'edit-file', 'convert-pdf', 'long-press'])

const {
  bg: accentBg,
  borderL: accentBorderL,
  bgSoft10: accentBgSoft10,
  bgSoft5: accentBgSoft5,
  hoverBorder50: accentHoverBorder50,
  accentColor
} = useScopeAccent(() => props.scope)

// QR 모달 상태 관리
const isQRModalOpen = ref(false)

// Web Share API 지원 여부
const canShare = ref(typeof navigator !== 'undefined' && !!navigator.share)

// 파일 메타데이터 계산
const fileMetadata = computed(() => {
  const type = getFileType(props.file.name)
  return {
    type: type,
    isImage: type === 'image',
    size: formatFileSize(props.file.size)
  }
})
const uploadTime = useRelativeTime(() => props.file.created)

// 이미지 미리보기: 원본(최대 수십 MB) 대신 업로드 시 생성된 썸네일(thumbs/…jpg)을 쓰고,
// 썸네일이 없으면(구버전 업로드·생성 실패) 원본으로 한 번만 폴백한다.
const thumbFailed = ref(false)
// 원본까지 못 불러오면(또는 썸네일만 시도하다 실패) 깨진 이미지 대신 파일 형식 아이콘을 보여 준다
const imageBroken = ref(false)
const imgLoaded = ref(false)

watch(() => `${props.file.roomId}::${props.file.name}`, () => {
  thumbFailed.value = false
  imageBroken.value = false
  imgLoaded.value = false
})
// 목록을 다시 읽어도 카드는 그대로 남으므로, 실패했던 미리보기만 새 목록이 올 때 다시 불러 본다
watch(() => props.file, () => {
  if (!thumbFailed.value && !imageBroken.value) return
  thumbFailed.value = false
  imageBroken.value = false
  imgLoaded.value = false
})

// 원본이 이 크기보다 크면 썸네일 실패 시 원본으로 폴백하지 않고 아이콘을 보여준다
// (큰 원본을 미리보기로 내려받거나 presigned를 남발하지 않기 위함).
const MAX_ORIGINAL_PREVIEW_BYTES = 5 * 1024 * 1024

const showImagePreview = computed(() => {
  if (!fileMetadata.value.isImage || imageBroken.value) return false
  if (!thumbFailed.value) return true
  return (props.file.size || 0) <= MAX_ORIGINAL_PREVIEW_BYTES
})

const previewSrc = computed(() => {
  if (thumbFailed.value) return props.file.url
  if (props.file.thumbUrl) return props.file.thumbUrl
  if (props.file.roomId) return r2Service.getThumbUrl(props.file.roomId, props.file.name)
  return props.file.url
})

// 읽혔어도 그림이 비어 있으면(200이지만 이미지가 아님, naturalWidth 0) 실패로 본다
function handleThumbLoad(event) {
  if ((event?.target?.naturalWidth ?? 1) > 0) imgLoaded.value = true
  else handleThumbError()
}

function handleThumbError() {
  imgLoaded.value = false
  if (!thumbFailed.value && previewSrc.value !== props.file.url) {
    thumbFailed.value = true
    if (showImagePreview.value) trackStoreFallback('preview', props.file.size, 'thumb_failed')
  } else {
    imageBroken.value = true
  }
}

const { press, markActionClick, onRowKey, onRowClick } = useFileRow(props, emit, { selectable: () => true })

function handleDownload(event) {
  event.stopPropagation()
  emit('download-file', props.file)
}

function handleDelete(event) {
  event.stopPropagation()
  emit('delete-file', props.file)
}

function openQRModal(event) {
  event.stopPropagation()
  isQRModalOpen.value = true
  trackEvent('qr_open', { qr_type: 'file' })
}

function closeQRModal() {
  isQRModalOpen.value = false
}

// 모바일 더보기 액션 시트 상태 관리
const isActionsSheetOpen = ref(false)
const actionsSheetEl = ref(null)

function openActionsSheet(event) {
  event.stopPropagation()
  isActionsSheetOpen.value = true
}

function closeActionsSheet() {
  isActionsSheetOpen.value = false
}
// 열면 첫 항목으로 포커스, Esc로 닫기, 닫으면 ⋯ 버튼으로 포커스 복귀 (공통 처리)
useDialogFocus(() => isActionsSheetOpen.value, () => actionsSheetEl.value, closeActionsSheet)

function handleActionsSheetBackdropClick(event) {
  if (event.target === event.currentTarget) {
    closeActionsSheet()
  }
}

function handleSheetShare(event) {
  handleShare(event)
  closeActionsSheet()
}

function handleSheetQR(event) {
  openQRModal(event)
  closeActionsSheet()
}

function handleSheetCopy() {
  emit('copy-image', props.file)
  closeActionsSheet()
}

function handleSheetDownload(event) {
  handleDownload(event)
  closeActionsSheet()
}

// 한글·오피스 파일(폰 제외)은 이름을 누르면 수정이 열린다 (행의 나머지 부분은 기존처럼 선택 토글)
const phone = isPhone()
const canEdit = computed(() => canEditOn(props.file.name, phone))
const showNewBadge = computed(() => canEdit.value && mediaBadgeFor(props.file.name))
const editLabel = computed(() => (String(locale?.value ?? '').startsWith('ko') ? '수정' : 'Edit'))
function handleSheetEdit() {
  emit('edit-file', props.file, 'menu')
  closeActionsSheet()
}

const canConvert = computed(() => canConvertToPdf(props.file.name))
function handleSheetConvert() {
  emit('convert-pdf', props.file)
  closeActionsSheet()
}

function handleSheetDelete(event) {
  handleDelete(event)
  closeActionsSheet()
}

async function handleShare(event) {
  event.stopPropagation()
  // 사진·문서는 파일 그대로 넘긴다. 형식·크기 때문에 안 되면 링크를 넘긴다
  if (canShareAsFile(props.file.name, props.file.size)) {
    await shareRoomFile(props.file, { notification, onShared: () => trackEvent('file_native_share', { kind: 'file' }) })
    return
  }
  if (navigator.share) {
    try {
      await navigator.share({
        title: props.file.name,
        url: props.file.url
      })
      trackEvent('file_native_share', { kind: 'link' })
    } catch (e) {
      // 사용자가 공유 취소 시 무시
    }
  }
}
const qrModalShown = useShownOnce(() => isQRModalOpen.value) // 처음 열 때 QR 모달 코드를 불러온다
</script>

<template>
  <!-- 행 전체 클릭으로 복사하지 않는다. 받기(primary)와 더보기(복사/QR/공유/삭제)를 명시 버튼으로 둔다. -->
  <div
    class="group file-row min-h-[62px] sm:min-h-[70px] flex flex-nowrap items-center gap-1.5 p-2 sm:gap-3 sm:p-3 rounded-none border bg-surface transition-colors duration-200 cursor-pointer select-none"
    :class="[isSelected ? (mobile ? 'border-ink outline outline-2 outline-ink -outline-offset-2' : 'border-ink file-row-selected') : 'border-border', mobile ? 'cursor-default' : '']"
    :data-selected="isSelected ? 'true' : undefined"
    :role="mobile && selectMode ? 'checkbox' : undefined"
    :aria-checked="mobile && selectMode ? (isSelected ? 'true' : 'false') : undefined"
    :aria-label="mobile && selectMode ? t('file.selectFile', { name: file.name }) : undefined"
    :tabindex="mobile && selectMode ? 0 : undefined"
    @keydown="onRowKey"
    @click.capture="markActionClick"
    @click="onRowClick"
    v-on="mobile ? { pointerdown: press.onPointerdown, pointermove: press.onPointermove, pointerup: press.onPointerup, pointercancel: press.onPointercancel, pointerleave: press.onPointerleave, contextmenu: (e) => e.preventDefault() } : {}"
  >
    <input
      v-if="!mobile"
      type="checkbox"
      class="sr-only"
      :checked="isSelected"
      :aria-label="t('file.selectFile', { name: file.name })"
      data-testid="row-select"
      @change="emit('toggle-selection', file)"
      @keydown.enter.prevent="emit('toggle-selection', file)"
    />
    <!-- 썸네일 칸: 선택돼도 그대로 둔다. 선택 표시는 행 테두리를 두껍게 하는 것뿐 -->
    <div class="relative w-8 h-8 sm:w-10 sm:h-10 shrink-0" data-testid="select-tile">
        <!-- 형식 아이콘을 먼저 보여 주고, 이미지가 실제로 읽힌 뒤에만 그 위를 덮는다 (오류·빈 이미지면 아이콘 그대로) -->
        <div
          v-if="!showImagePreview || !imgLoaded"
          class="w-8 h-8 sm:w-10 sm:h-10 rounded-none flex items-center justify-center"
          :class="accentBgSoft10"
          data-testid="file-type-icon"
        >
          <FileTypeIcon :name="file.name" :mime="file.type" :title="fileMetadata.type" />
        </div>
        <img
          v-if="showImagePreview"
          :src="previewSrc"
          :alt="imgLoaded ? file.name : ''"
          loading="lazy"
          decoding="async"
          width="40"
          height="40"
          class="w-8 h-8 sm:w-10 sm:h-10 rounded-none object-cover"
          :class="imgLoaded ? '' : 'absolute inset-0 opacity-0'"
          @load="handleThumbLoad"
          @error="handleThumbError"
        />
      <span v-if="mobile && selectMode" class="absolute inset-0 flex items-center justify-center rounded-none bg-ink text-on-ink transition-opacity duration-[120ms] motion-reduce:transition-none pointer-events-none" :class="isSelected ? 'opacity-100' : 'opacity-0'" data-testid="select-check" aria-hidden="true">
        <svg class="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="5 12.5 10 17.5 19 7" /></svg>
      </span>
    </div>

    <!-- 파일명(ellipsis, 전체는 title) + 2행 "보낸 사람 · 용량 · 시간" (시간은 한 번만) -->
    <div class="file-info flex-1 min-w-0">
      <p class="file-name text-sm font-medium text-text-primary truncate m-0" :title="file.name" data-testid="file-name">{{ file.name }}</p>
      <p class="file-meta flex flex-nowrap items-center gap-x-1 whitespace-nowrap truncate text-xs text-text-secondary mt-0.5 m-0 min-w-0 overflow-hidden" data-testid="file-meta">
        <SenderLabel v-if="file.uploader" :sender="file.uploader" :received-count="received.of(file).length" class="shrink min-w-0" />
        <span v-if="file.uploader" aria-hidden="true">·</span>
        <span class="whitespace-nowrap" :class="{ 'shrink-0': isReceived }">{{ fileMetadata.size }}</span>
        <span aria-hidden="true">·</span>
        <span class="whitespace-nowrap" :class="{ 'min-w-0 truncate': isReceived }">{{ uploadTime }}</span>
      </p>
    </div>

    <!-- 액션 영역: 좁은 폭에서는 정보 영역 아래 줄 오른쪽으로 내려가 메타를 가리지 않는다 -->
    <div class="file-actions flex items-center gap-1.5 sm:gap-2 shrink-0 ml-auto" :class="{ invisible: mobile && selectMode }" data-testid="file-actions">
    <!-- 받기 (primary) -->
    <button
      type="button"
      class="download-btn shrink-0 min-h-[44px] min-w-[44px] px-3 sm:px-4 rounded-none bg-ink text-on-ink text-sm font-extrabold inline-flex items-center justify-center gap-1"
      :aria-label="`${t('file.receive')}: ${file.name}`"
      data-testid="file-receive"
      @click="handleDownload"
    >
      <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
        <polyline points="7 10 12 15 17 10" />
        <line x1="12" y1="15" x2="12" y2="3" />
      </svg>
      <span class="hidden sm:inline">{{ t('file.receive') }}</span>
    </button>

    <!-- 더보기 (복사/QR/공유/삭제) -->
    <button
      type="button"
      class="more-btn shrink-0 w-11 h-11 flex items-center justify-center rounded-none border border-border bg-background text-text-primary"
      :title="t('file.moreActions')"
      :aria-label="t('file.moreActions')"
      aria-haspopup="dialog"
      @click="openActionsSheet"
    >
      <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
        <circle cx="5" cy="12" r="2" />
        <circle cx="12" cy="12" r="2" />
        <circle cx="19" cy="12" r="2" />
      </svg>
    </button>
    </div>

    <Teleport to="body">
      <FileQRCodeModal v-if="qrModalShown" :file="file" :is-open="isQRModalOpen" @close="closeQRModal" />
    </Teleport>

    <Teleport to="body">
      <Transition name="sheet">
        <div
          v-if="isActionsSheetOpen"
          ref="actionsSheetEl"
          class="file-actions-sheet fixed inset-0 bg-black/70 z-50 flex items-end sm:items-center sm:justify-center"
          role="dialog"
          aria-modal="true"
          :aria-label="file.name"
          @click="handleActionsSheetBackdropClick"
          @keydown.esc="closeActionsSheet"
        >
          <div class="w-full sm:w-80 bg-surface rounded-none p-2 pb-[calc(env(safe-area-inset-bottom)+0.5rem)]" @click.stop>
            <p class="px-4 py-2 text-xs text-text-secondary truncate m-0">{{ file.name }}</p>
            <ReceivedDevices :devices="received.of(file)" />
            <button
              v-if="canEdit"
              class="sheet-edit w-full flex items-center gap-3 px-4 min-h-[48px] rounded-none hover:bg-black/5 text-text-primary"
              data-testid="sheet-edit-file"
              @click="handleSheetEdit"
            >
              <svg class="w-5 h-5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>
              <span class="text-sm font-medium">{{ editLabel }}</span>
              <span v-if="showNewBadge" class="ml-1 px-1.5 text-[10px] font-extrabold bg-ink text-on-ink" data-testid="edit-new-badge">{{ t('file.newFeature') }}</span>
            </button>
            <button
              v-if="fileMetadata.isImage"
              class="sheet-copy w-full flex items-center gap-3 px-4 min-h-[48px] rounded-none hover:bg-black/5 text-text-primary"
              @click="handleSheetCopy"
            >
              <svg class="w-5 h-5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect width="8" height="4" x="8" y="2" rx="1" ry="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/></svg>
              <span class="text-sm font-medium">{{ t('file.copyImage') }}</span>
            </button>
            <button
              v-if="canShare"
              class="sheet-share w-full flex items-center gap-3 px-4 min-h-[48px] rounded-none hover:bg-black/5 text-text-primary"
              @click="handleSheetShare"
            >
              <svg class="w-5 h-5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 7h10v10"/><path d="M7 17 17 7"/></svg>
              <span class="text-sm font-medium">{{ t('file.share') }}</span>
            </button>
            <button
              class="sheet-qr w-full flex items-center gap-3 px-4 min-h-[48px] rounded-none hover:bg-black/5 text-text-primary"
              @click="handleSheetQR"
            >
              <svg class="w-5 h-5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect width="5" height="5" x="3" y="3" rx="1"/><rect width="5" height="5" x="16" y="3" rx="1"/><rect width="5" height="5" x="3" y="16" rx="1"/><path d="M21 16h-3a2 2 0 0 0-2 2v3"/><path d="M21 21v.01"/><path d="M12 7v3a2 2 0 0 1-2 2H7"/><path d="M3 12h.01"/><path d="M12 3h.01"/><path d="M12 16v.01"/><path d="M16 12h1"/><path d="M21 12v.01"/><path d="M12 21v-1"/></svg>
              <span class="text-sm font-medium">{{ t('room.qrShareTitle') }}</span>
            </button>
            <button
              v-if="canConvert"
              class="sheet-convert-pdf w-full flex items-center gap-3 px-4 min-h-[48px] rounded-none hover:bg-black/5 text-text-primary"
              data-testid="sheet-convert-pdf"
              @click="handleSheetConvert"
            >
              <svg class="w-5 h-5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><path d="M14 3v6h6"/><path d="M9 15h6"/></svg>
              <span class="text-sm font-medium">{{ t('file.convertPdf') }}</span>
            </button>
            <button
              class="sheet-download w-full flex items-center gap-3 px-4 min-h-[48px] rounded-none hover:bg-black/5 text-text-primary"
              @click="handleSheetDownload"
            >
              <svg class="w-5 h-5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 15V3"/><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m7 10 5 5 5-5"/></svg>
              <span class="text-sm font-medium">{{ t('file.download') }}</span>
            </button>
            <button
              class="sheet-delete w-full flex items-center gap-3 px-4 min-h-[48px] rounded-none hover:bg-red-500/10 text-red-500"
              @click="handleSheetDelete"
            >
              <svg class="w-5 h-5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>
              <span class="text-sm font-medium">{{ t('file.delete') }}</span>
            </button>
          </div>
        </div>
      </Transition>
    </Teleport>
  </div>
</template>

<style scoped>
.sheet-enter-active,
.sheet-leave-active {
  transition: opacity 0.2s ease;
}
.sheet-enter-from,
.sheet-leave-to {
  opacity: 0;
}
.sheet-enter-active > div,
.sheet-leave-active > div {
  transition: transform 0.2s ease;
}
.sheet-enter-from > div,
.sheet-leave-to > div {
  transform: translateY(100%);
}
</style>
