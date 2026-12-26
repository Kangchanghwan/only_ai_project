import { writeImageToClipboard } from '../../utils/clipboardImage.js'
import { readRoomFile } from '../../services/roomFile.js'
/**
 * @composable useClipboard
 * @description 클립보드 관련 기능을 제공하는 컴포저블.
 *              텍스트 및 이미지를 클립보드에 복사하고, 붙여넣기 이벤트에서 이미지를 추출합니다.
 *
 * Vue 3 Best Practice:
 * - 상태가 없는 유틸리티 함수 모음
 * - 명확한 에러 처리
 * - 브라우저 API와의 안전한 상호작용
 */
export function useClipboard() {
  /**
   * 텍스트를 클립보드에 복사합니다.
   *
   * @param {string} text - 복사할 텍스트
   * @returns {Promise<{success: boolean, error?: Error}>} 복사 결과
   */
  async function copyText(text) {
    try {
      await navigator.clipboard.writeText(text)
      return { success: true }
    } catch (err) {
      console.error('텍스트 복사 실패:', err)
      return { success: false, error: err }
    }
  }

  /**
   * 이미지를 클립보드에 복사합니다.
   *
   * 브라우저가 PNG만 받으므로 JPG·WebP 등은 이 기기에서 PNG로 바꿔 넣습니다.
   * 잠긴 파일(비공개 방)은 이 기기에서 풀어서 넣습니다.
   *
   * @param {{name: string, url?: string, roomId?: string, locked?: boolean}} file - 복사할 이미지 파일
   * @param {{lockState?: object}} [opts] 잠긴 파일을 풀 때 필요
   * @returns {Promise<{success: boolean, error?: Error}>} 복사 결과
   */
  async function copyImage(file, { lockState = null } = {}) {
    try {
      await writeImageToClipboard(() => readRoomFile(file, { lockState, reason: 'copy_image' }))
      return { success: true }
    } catch (err) {
      console.error('이미지 복사 실패:', err)
      return { success: false, error: err }
    }
  }

  /**
   * 붙여넣기 이벤트에서 파일을 추출합니다.
   *
   * ClipboardEvent의 clipboardData를 순회하며 모든 파일을 추출합니다.
   * 텍스트 항목은 무시하고 파일만 추출합니다.
   *
   * @param {ClipboardEvent} event - 붙여넣기 이벤트 객체
   * @returns {Array<File>} 추출된 파일 배열
   */
  function extractFilesFromPaste(event) {
    const items = event.clipboardData?.items
    if (!items) return []

    const files = []

    for (let item of items) {
      // getAsFile()은 파일이 있을 때만 File 객체를 반환하고, 텍스트 등은 null 반환
      const file = item.getAsFile()
      if (file) {
        files.push(file)
      }
    }

    return files
  }

  return {
    copyText,
    copyImage,
    extractFilesFromPaste
  }
}
