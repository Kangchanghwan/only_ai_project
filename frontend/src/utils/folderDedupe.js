/**
 * @file folderDedupe.js
 * @description 폴더 공유: 방에 같은 내용(지문)이 이미 있을 때 올리지 않고 건너뛸지 가르는 규칙 (순수 함수).
 *   브라우저 폴더 공유(useFolderShare)와 터미널(cli)이 같은 규칙을 쓴다.
 */

/**
 * 같은 지문의 방 파일 x 가 "내가 올린 것의 사본"(=건너뛸 이유)인지.
 * - 다른 출처(남의 폴더·낱개 파일)와 내용이 같으면 받기가 저장한 사본으로 본다
 * - 내 폴더 파일과 같아도, 받기가 쓰는 경로 모양(<폴더 이름>/<원래 경로>)으로 끝나면 사본이다.
 *   같은 폴더 안 다른 곳에 둔 진짜 중복은 이 모양이 아니라 그대로 올린다
 * @param {{fileName:string, folderId:string|null}} x 방에 있는 같은 지문의 파일
 * @param {{folderId:string, root:string, relPath:string, relOf:Map<string,string>}} ctx
 *   folderId 내 폴더 ID, root 내 폴더 이름, relPath 올리려는 파일의 폴더 안 경로, relOf 내 폴더가 올린 서버 이름 → 폴더 안 경로
 */
export function isCopyOfOther(x, { folderId, root, relPath, relOf }) {
  if (x.folderId !== folderId) return true
  const orig = relOf.get(x.fileName)
  return !!orig && orig !== relPath && relPath.endsWith(`${root}/${orig}`)
}
