/**
 * @file folderDiff.js
 * @description 폴더 공유: 지난 매니페스트와 이번 스캔을 비교하는 순수 함수.
 *   비교 키는 폴더 안 상대경로. 크기나 수정 시각이 다르면 바뀐 파일로 본다.
 */

/**
 * @param {Object<string, {size:number, lastModified:number, fileName:string}>} prevEntries - 지난번에 올린 파일 (relPath → 정보)
 * @param {Array<{relPath:string, file:{size:number, lastModified:number}}>} scan - 이번 스캔 결과
 * @returns {{add: Array, change: Array, remove: Array<{relPath:string, fileName:string}>}}
 *   add/change 는 scan 항목 그대로, remove 는 지난 매니페스트 항목(relPath, fileName)
 */
export function diffFolder(prevEntries, scan) {
  const prev = prevEntries || {}
  const add = []
  const change = []
  const seen = new Set()
  for (const item of scan || []) {
    seen.add(item.relPath)
    const old = Object.prototype.hasOwnProperty.call(prev, item.relPath) ? prev[item.relPath] : null
    if (!old) add.push(item)
    else if (old.size !== item.file.size || old.lastModified !== item.file.lastModified) change.push(item)
  }
  const remove = []
  for (const relPath of Object.keys(prev)) {
    if (!seen.has(relPath)) remove.push({ relPath, fileName: prev[relPath].fileName })
  }
  return { add, change, remove }
}
