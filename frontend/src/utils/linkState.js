/** 연결 상태(roomView.linkState)를 화면 문구 키로 */
export const linkStateKey = (state) =>
  state === 'offline' ? 'pair.statusOffline' : state === 'lost' ? 'pair.statusReconnecting' : 'pair.statusConnecting'
