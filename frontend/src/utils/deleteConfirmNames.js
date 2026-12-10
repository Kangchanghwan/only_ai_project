/**
 * 선택 삭제 확인 문구용 이름 목록. 잠긴 파일·그룹 방(자동 암호화) 파일은 카드에 보이는 이름(lockState.nameFor)과 같은 이름을 쓰고,
 * 아직 풀지 않아 이름을 모르면 해시 대신 "잠긴 파일"로 부른다.
 * @returns {{known: string[], unknown: number}}
 */
export function deleteConfirmNames(files, nameFor) {
  const known = []
  let unknown = 0
  for (const f of files) {
    const real = f.locked ? nameFor(f.roomId, f.name) : f.name
    if (real) known.push(real)
    else unknown++
  }
  return { known, unknown }
}
