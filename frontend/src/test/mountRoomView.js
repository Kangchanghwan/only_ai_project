import { mount } from '@vue/test-utils'
import { useRoomViewStore, roomViewDefaults } from '../stores/roomView'

const MOVED = Object.keys(roomViewDefaults())
const split = (props = {}) => {
  const kept = {}, moved = {}
  for (const [k, v] of Object.entries(props)) (MOVED.includes(k) ? moved : kept)[k] = v
  return { kept, moved }
}

/**
 * RoomScreenView 시험용 마운트: 연결·기기·방·1:1 값은 props 가 아니라 저장소(roomView)에 있으므로,
 * 시험이 넘기는 props 중 그 값들은 저장소에 넣고 나머지만 props 로 넘긴다. setProps 도 같은 식으로 나눈다.
 */
export function mountRoomView(component, options = {}) {
  const { kept, moved } = split(options.props)
  const store = useRoomViewStore()
  store.setView({ ...roomViewDefaults(), ...moved })
  const w = mount(component, { ...options, props: kept })
  const orig = w.setProps.bind(w)
  w.setProps = async (p) => {
    const s = split(p)
    store.setView(s.moved)
    return orig(s.kept)
  }
  return w
}
