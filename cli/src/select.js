/** `get` 이 받을 파일을 고르는 규칙 (순수 함수) */

export const rowPath = (r) => (r.folderPath ? `${r.folderPath.join('/')}/${r.name}` : r.name)

/** 이름·번호 선택 → 행 (같은 이름이 여럿이면 모두) */
export function selectRows(rows, selectors, all) {
  if (all) return { picked: rows, missing: [] }
  const picked = []
  const missing = []
  for (const s of selectors) {
    let hit = []
    if (/^\d+$/.test(s) && rows[Number(s) - 1]) hit = [rows[Number(s) - 1]]
    else hit = rows.filter((r) => r.name === s || rowPath(r) === s || r.id === s)
    if (!hit.length) missing.push(s)
    for (const r of hit) if (!picked.includes(r)) picked.push(r)
  }
  return { picked, missing }
}
