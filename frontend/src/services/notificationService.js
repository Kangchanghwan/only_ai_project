import { ref } from 'vue'
import { nextEta } from '../utils/transferEta.js'

/**
 * 알림 서비스
 *
 * 애플리케이션 전역에서 사용할 수 있는 알림 기능을 제공하는 싱글톤 서비스입니다.
 * Best Practice: 전역 상태 관리를 위한 서비스 레이어 패턴
 */
class NotificationService {
  constructor() {
    // 반응형 상태: 현재 표시 중인 알림 메시지
    this.notification = ref(null)

    // 버튼이 달린 알림: { message, label, run } (한 번 더 눌러야 하는 일: 공유 시트 열기 등)
    this.action = ref(null)
    this.actionTimer = null

    // 업로드 진행률 상태: Map<uploadId, { fileName, percent, status, error }>
    this.uploads = ref(new Map())

    // 기본 설정
    this.defaultDuration = 3000 // 3초
    this.currentTimer = null
  }

  /**
   * 업로드를 추가합니다
   * @param {string} uploadId - 업로드 고유 ID
   * @param {string} fileName - 파일명
   */
  addUpload(uploadId, fileName, { cancellable = false, convert = false } = {}) {
    this.uploads.value.set(uploadId, {
      fileName,
      // PDF로 변환: 변환 중 → 올리는 중 두 단계를 한 카드에 보여 준다
      convert,
      convertDone: false,
      percent: 0,
      status: 'uploading',
      error: null,
      cancellable
    })
    // Map의 변경을 감지하기 위해 새 Map으로 교체
    this.uploads.value = new Map(this.uploads.value)
  }

  /**
   * 업로드 진행률을 업데이트합니다
   * @param {string} uploadId - 업로드 고유 ID
   * @param {number} percent - 진행률 (0-100)
   */
  updateUpload(uploadId, percent, extra) {
    const upload = this.uploads.value.get(uploadId)
    if (upload) {
      upload.percent = percent
      // 남은 시간 (초, 아직 모르면 null)
      const eta = nextEta(upload.etaMark, percent)
      upload.etaMark = eta.mark
      upload.etaSec = eta.etaSec
      // 잠금 업로드: { locked: true, encPercent } (잠그는 진행률)
      if (extra?.locked) {
        upload.locked = true
        upload.encPercent = extra.encPercent ?? 0
      }
      if (extra?.convertDone) upload.convertDone = true
      this.uploads.value = new Map(this.uploads.value)
    }
  }

  /**
   * 업로드를 완료 상태로 변경합니다
   * @param {string} uploadId - 업로드 고유 ID
   */
  completeUpload(uploadId) {
    const upload = this.uploads.value.get(uploadId)
    if (upload) {
      upload.status = 'completed'
      upload.cancellable = false
      upload.percent = 100
      this.uploads.value = new Map(this.uploads.value)
    }
  }

  /**
   * 업로드를 실패 상태로 변경합니다
   * @param {string} uploadId - 업로드 고유 ID
   * @param {string} error - 에러 메시지
   */
  failUpload(uploadId, error, { retryable = false } = {}) {
    const upload = this.uploads.value.get(uploadId)
    if (upload) {
      upload.status = 'failed'
      upload.cancellable = false
      upload.error = error
      upload.retryable = retryable
      this.uploads.value = new Map(this.uploads.value)
    }
  }

  /**
   * 업로드를 목록에서 제거합니다
   * @param {string} uploadId - 업로드 고유 ID
   */
  removeUpload(uploadId) {
    this.uploads.value.delete(uploadId)
    this.uploads.value = new Map(this.uploads.value)
  }

  /**
   * 모든 업로드를 제거합니다
   */
  clearAllUploads() {
    this.uploads.value = new Map()
  }

  /**
   * 알림을 표시합니다
   *
   * Vue 3 Best Practice:
   * - ref를 사용한 반응형 상태 관리
   * - 타이머 정리로 메모리 누수 방지
   *
   * @param {string} message - 표시할 메시지
   * @param {number} duration - 표시 시간 (밀리초, 기본값: 3000)
   */
  showNotification(message, duration = this.defaultDuration) {
    // 이전 타이머가 있으면 클리어
    if (this.currentTimer) {
      clearTimeout(this.currentTimer)
      this.currentTimer = null
    }

    // 메시지 설정
    this.notification.value = message
    console.log('[NotificationService] 알림 표시:', message)

    // 자동 숨김 타이머 설정
    this.currentTimer = setTimeout(() => {
      this.hideNotification()
    }, duration)
  }

  /**
   * 알림을 즉시 숨깁니다
   */
  hideNotification() {
    this.notification.value = null

    if (this.currentTimer) {
      clearTimeout(this.currentTimer)
      this.currentTimer = null
    }

    console.log('[NotificationService] 알림 숨김')
  }

  /**
   * 버튼이 달린 알림을 띄운다. 누르면 run 을 그 자리에서(사용자 동작 안에서) 부른다
   */
  showAction(message, label, run, duration = 30000) {
    this.hideNotification()
    this.clearAction()
    this.action.value = { message, label, run }
    this.actionTimer = setTimeout(() => { this.action.value = null }, duration)
  }

  /** 버튼 알림을 치운다 (새 공유를 시작했거나 오류를 보여야 할 때) */
  clearAction() {
    clearTimeout(this.actionTimer)
    this.action.value = null
  }

  runAction() {
    const a = this.action.value
    this.clearAction()
    return a?.run()
  }

  /**
   * 성공 알림을 표시합니다
   *
   * @param {string} message - 표시할 메시지
   * @param {number} duration - 표시 시간 (밀리초)
   */
  showSuccess(message, duration) {
    this.showNotification(`✓ ${message}`, duration)
  }

  /**
   * 에러 알림을 표시합니다
   *
   * @param {string} message - 표시할 메시지
   * @param {number} duration - 표시 시간 (밀리초, 에러는 기본 5초)
   */
  showError(message, duration = 5000) {
    this.clearAction()
    this.showNotification(`✗ ${message}`, duration)
  }

  /**
   * 정보 알림을 표시합니다
   *
   * @param {string} message - 표시할 메시지
   * @param {number} duration - 표시 시간 (밀리초)
   */
  showInfo(message, duration) {
    this.showNotification(`ℹ ${message}`, duration)
  }
}

// 싱글톤 인스턴스 생성 및 export
export const notificationService = new NotificationService()
