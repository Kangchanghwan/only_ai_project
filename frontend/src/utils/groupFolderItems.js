/**
 * @file groupFolderItems.js
 * @description FileGallery의 통합 목록(items)에서 폴더에 속한 파일을 경로별 테두리 묶음으로 만든다.
 *              폴더 데이터(file.folder)가 하나도 없으면 입력 배열을 그대로 돌려준다(화면 변화 0).
 *
 * 규칙
 *  - 하위 폴더는 중첩하지 않는다. 경로마다 별도 테두리(folder-frame)
 *  - 같은 folder.id 의 테두리는 경로 순(사전순)으로 붙는다. 바로 아래 파일이 없는 경로는 테두리를 만들지 않는다
 *  - 묶음 전체는 그 안 가장 최신 파일 시각 기준으로 다른 항목과 섞여 정렬된다(최신 먼저, 동률이면 원래 순서)
 *  - 테두리 안은 최신 먼저
 */

/** 테두리마다 처음 보여 줄 파일 수 */
export const FOLDER_PREVIEW_LIMIT = 5

function comparePath(a, b) {
  const n = Math.min(a.length, b.length)
  for (let i = 0; i < n; i++) {
    if (a[i] < b[i]) return -1
    if (a[i] > b[i]) return 1
  }
  return a.length - b.length
}

function validFolder(item) {
  const f = item && item.kind === 'file' ? item.file?.folder : null
  if (!f || typeof f.id !== 'string' || !f.id) return null
  if (!Array.isArray(f.path) || f.path.length === 0) return null
  return f
}

/**
 * @param {Array<{kind:string, key:string, ts:number, file?:Object}>} items - 최신 먼저 정렬된 통합 목록
 * @returns {Array} 일반 항목은 그대로, 폴더는 { kind:'folder-frame', key, folderId, path, isRoot, showStatus, folder, items, total, latest, ts }
 */
export function groupFolderItems(items) {
  if (!Array.isArray(items) || !items.some(validFolder)) return items

  // entries: { ts, index, item | frames[] }
  const entries = []
  const groups = new Map() // folderId -> { index, paths: Map(pathKey -> {path, items}) , latest }
  items.forEach((item, index) => {
    const f = validFolder(item)
    if (!f) {
      entries.push({ ts: item.ts, index, item })
      return
    }
    let g = groups.get(f.id)
    if (!g) {
      g = { index, paths: new Map(), latest: item.ts }
      groups.set(f.id, g)
      entries.push({ ts: item.ts, index, group: g })
    }
    if (item.ts > g.latest) {
      g.latest = item.ts
      const e = entries.find((x) => x.group === g)
      e.ts = item.ts
    }
    const pk = f.path.join('\u0000')
    let p = g.paths.get(pk)
    if (!p) {
      p = { path: f.path, folder: f, items: [] }
      g.paths.set(pk, p)
    }
    p.items.push(item)
  })

  entries.sort((a, b) => b.ts - a.ts || a.index - b.index)

  const out = []
  for (const e of entries) {
    if (e.item) {
      out.push(e.item)
      continue
    }
    const [folderId] = [...groups.entries()].find(([, g]) => g === e.group)
    const paths = [...e.group.paths.values()].sort((a, b) => comparePath(a.path, b.path))
    paths.forEach((p, i) => {
      const sorted = [...p.items].sort((a, b) => b.ts - a.ts) // Array.sort는 안정 정렬
      out.push({
        kind: 'folder-frame',
        key: `folder:${folderId}:${p.path.join('/')}`,
        folderId,
        path: p.path,
        isRoot: p.path.length === 1,
        // 상태(실시간/오프라인)는 묶음의 첫 테두리에 붙인다(최상위에 직접 파일이 없으면 가장 앞 하위 경로)
        showStatus: i === 0,
        folder: p.folder,
        items: sorted,
        total: sorted.length,
        latest: e.group.latest,
        ts: e.group.latest
      })
    })
  }
  return out
}
