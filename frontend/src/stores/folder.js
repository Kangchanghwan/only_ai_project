import { shallowRef, markRaw } from 'vue'
import { defineStore } from 'pinia'

/**
 * 폴더 공유·받기 폴더 저장소: App 이 만든 두 엔진(useFolderShare, useReceiveFolder)을 화면 쪽이 바로 읽는다.
 * 예전에는 App.vue 가 provide 로 내려 주었다. 화면 컴포넌트는 inject 값이 있으면(시험·임베드) 그것을 먼저 쓰고 없으면 이 저장소를 쓴다.
 */
export const useFolderStore = defineStore('folder', () => {
  const folderShare = shallowRef(null)
  const receiveFolder = shallowRef(null)
  const setFolderShare = (v) => { folderShare.value = v ? markRaw(v) : null }
  const setReceiveFolder = (v) => { receiveFolder.value = v ? markRaw(v) : null }
  return { folderShare, receiveFolder, setFolderShare, setReceiveFolder }
})
