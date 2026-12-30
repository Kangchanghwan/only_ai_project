/**
 * 혼자서 먼저 보낸 것: 같은 네트워크에 받을 기기가 아직 없을 때 내가 올린 글·파일.
 * 글은 sender, 파일은 uploader에 보낸 사람이 들어 있다.
 */
import { sameIdentity } from './identity'

/** 내가 보낸 항목인지. 보낸 사람을 모르면 내 것으로 치지 않는다 */
export function isMyItem(item, myIdentity) {
  const from = item?.sender || item?.uploader
  return !!from && !!myIdentity && sameIdentity(from.identity, myIdentity)
}

/** 항목이 하나 이상이고 모두 내가 보낸 것인지 */
export function allMine(items, myIdentity) {
  return items.length > 0 && items.every((x) => isMyItem(x, myIdentity))
}
