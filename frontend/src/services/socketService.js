import { t } from '../i18n/translate.js'
import { ref } from 'vue'
import { io } from 'socket.io-client'
import { setRoomTokens, setRoomTokenRefresher, clearRoomTokens } from './roomTokenStore'
import { beginInitialLists, initialListRequest, receiveInitialLists } from './initialLists.js'
import { trackEvent } from '../utils/analytics.js'
import { collectClientHints, loadIdentity, saveIdentity, isValidIdentity, getDeviceId } from '../utils/identity.js'

/** 이름표 다시 뽑기 쿨다운 (서버와 같은 3초) */
export const REROLL_COOLDOWN_MS = 3000

/** 이 페이지 로드(탭) 고유 ID. 메모리에만 두어 탭끼리 공유하지 않는다. */
function createClientId() {
  try {
    if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID()
  } catch { /* 폴백 */ }
  try {
    if (globalThis.crypto?.getRandomValues) {
      const b = globalThis.crypto.getRandomValues(new Uint8Array(16))
      return Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('')
    }
  } catch { /* 폴백 */ }
  return `c-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}${Math.random().toString(36).slice(2, 12)}`
}

/** 전체 공유 방이 잘렸을 때 들고 있을 최근 기기 수 (서버 ROSTER_RECENT와 같다) */
export const ROSTER_RECENT = 20
/** 이만큼(ms) 넘게 가려졌다 돌아오면 명단을 다시 받는다 */
const ROSTER_RESYNC_AFTER_HIDDEN_MS = 3000
/** room-snapshot / devices:find ack 대기 시간 */
const ROSTER_ACK_TIMEOUT_MS = 5000

/** 화면이 돌아왔을 때 살아 있는 척하는 연결(좀비)을 가려내는 ack 대기 시간 */
const HEARTBEAT_TIMEOUT_MS = 2500
/** 이 시간 이상 화면이 가려졌다 돌아오면 연결이 살아 있는지 확인한다 */
const HEARTBEAT_AFTER_HIDDEN_MS = 5000

/** pair/private ack 대기 시간 */
const PAIR_ACK_TIMEOUT_MS = 5000
const PENDING_NOTICE_TTL_MS = 5 * 60 * 1000

/** 1:1 연결 서버 이벤트 */
const PAIR_EVENTS = ['pair:incoming', 'pair:accepted', 'pair:signal', 'pair:ended', 'pair:done',
  // 그림 코드 입장(code:*)도 같은 등록 방식을 쓴다. 'connect'는 재연결 뒤 코드를 다시 열 때 쓴다
  'code:incoming', 'code:signal', 'code:request', 'code:end', 'connect',
  // 방 이름 바뀜 알림(암호문)
  'room-name',
  // 내가 보낸 파일을 다른 기기가 받음
  'file-received',
  // 그룹 방 특정 기기 초대 (다른 네트워크 기기 목록에서 "이 방에 초대")
  'group:invite-request', 'group:invite-accepted', 'group:invite-ended', 'group:invite-payload']

/** 룸 토큰 재발급 ack 대기 시간 */
const ROOM_TOKEN_REQUEST_TIMEOUT_MS = 5000

/**
 * Socket.IO 서비스
 *
 * Socket.IO 클라이언트 연결 및 이벤트 관리를 담당하는 싱글톤 서비스입니다.
 * 전체 공유 룸(room-shared)과 IP 격리 룸에 동시 자동 입장합니다.
 */
class SocketService {
  constructor() {
    // 소켓 인스턴스
    this.socket = null

    // 페이지 로드마다 한 번 만드는 클라이언트 인스턴스 ID (재접속해도 동일)
    this.clientId = createClientId()

    // 반응형 상태
    this.isConnected = ref(false)
    this.isOnline = ref(navigator.onLine)
    this.usersInRoom = ref(0)
    this.ipRoomDevices = ref([])
    this.globalRoomDevices = ref([])
    /** 전체 공유 방 총 접속 수 / 목록이 최근 기기만으로 잘렸는지 (잘렸을 때만 UI가 바뀐다) */
    this.globalRoomTotal = ref(0)
    this.globalRoomTruncated = ref(false)
    /** 방별 마지막으로 반영한 명단 순번 { [roomId]: number } */
    this._rosterRevs = {}
    /** 1:1 비공개 방별 접속 기기 { [roomId]: DeviceInfo[] } */
    this.privateRoomDevices = ref({})
    this.connectionError = ref(null)

    // 내 기기 정체성(서버가 할당) / 내 소켓 ID / 다시 뽑기 가능 시각
    this.myIdentity = ref(null)
    this.mySocketId = ref(null)
    this.rerollAvailableAt = ref(0)

    // 룸 ID 상태 (전체 공유 / IP 격리)
    this.globalRoomId = ref(null)
    this.ipRoomId = ref(null)

    // 재연결 관련 상태
    this._isIntentionalDisconnect = false
    this._wasConnected = false
    this._reconnectTimer = null
    // 화면 복귀(resume) 측정/즉시 재연결 상태
    this._hiddenAt = 0
    this._resumeStartedAt = 0
    this._rttSampled = false
    this._closedByPageHide = false

    // 콜백
    this._onReconnectedCallbacks = []
    this._onIpRoomChangedCallbacks = []

    // 1:1 연결 이벤트 리스너 (소켓이 다시 만들어져도 유지)
    this._pairListeners = new Map()

    // 설정
    this.serverUrl = import.meta.env.VITE_SOCKET_URL || 'http://localhost:3001'

    // 재연결 설정 (Socket.IO Best Practice)
    this.reconnectionConfig = {
      reconnection: true,
      reconnectionAttempts: 5,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 5000,
      timeout: 10000
    }

    // 네트워크 이벤트 리스너 등록
    this._boundHandleOnline = () => this._handleOnline()
    this._boundHandleOffline = () => this._handleOffline()
    this._setupNetworkListeners()

    // REST API 룸 토큰이 만료 임박하면 소켓으로 재발급받는다
    setRoomTokenRefresher(() => this.requestRoomTokens())
  }

  _setupNetworkListeners() {
    window.addEventListener('online', this._boundHandleOnline)
    window.addEventListener('offline', this._boundHandleOffline)
    this._boundPageHide = (e) => this._handlePageHide(e)
    this._boundPageShow = (e) => this._handlePageShow(e)
    window.addEventListener('pagehide', this._boundPageHide)
    window.addEventListener('pageshow', this._boundPageShow)
    this._boundVisibility = () => this._handleVisibility()
    document.addEventListener('visibilitychange', this._boundVisibility)
  }

  /** 화면이 가려지거나 돌아올 때: 돌아오면 백오프를 기다리지 않고 바로 다시 붙는다 */
  _handleVisibility() {
    if (document.visibilityState === 'hidden') {
      this._hiddenAt = Date.now()
      return
    }
    if (document.visibilityState === 'visible') {
      const hiddenFor = this._hiddenAt ? Date.now() - this._hiddenAt : 0
      this.resumeNow('visible')
      // 가려진 동안 놓친 room-delta 복구: 3초 넘게 가려졌다 돌아오면 명단을 다시 받는다
      if (hiddenFor >= ROSTER_RESYNC_AFTER_HIDDEN_MS) this.refreshRosters()
    }
  }

  /** ip·전체 공유·참여 중인 비공개 방의 명단 스냅샷을 다시 요청한다 (연결돼 있을 때만, 실패·제한은 조용히 무시) */
  refreshRosters() {
    if (!this.socket?.connected) return
    const ids = [this.ipRoomId.value, this.globalRoomId.value, ...Object.keys(this.privateRoomDevices.value || {})]
    for (const id of new Set(ids)) if (typeof id === 'string' && id) this._requestRoomSnapshot(id)
  }

  /**
   * 앱이 돌아왔을 때(visible/pageshow/online) 끊겨 있으면 즉시 재연결하고, 붙어 있어도 오래 가려졌다면 살아 있는지 확인한다.
   * 같은 소켓 객체를 다시 열어 Socket.IO 연결 복구(recovery)가 이어지게 한다.
   * @returns {'reconnecting'|'checking'|'idle'}
   */
  resumeNow(source = 'visible') {
    if (!this._wasConnected || this._isIntentionalDisconnect || !this.socket) return 'idle'
    if (this.socket.connected) {
      const hiddenFor = this._hiddenAt ? Date.now() - this._hiddenAt : 0
      this._hiddenAt = 0
      if (hiddenFor >= HEARTBEAT_AFTER_HIDDEN_MS) {
        this._resumeStartedAt = Date.now()
        this._heartbeat()
        return 'checking'
      }
      return 'idle'
    }
    this._hiddenAt = 0
    if (!this._resumeStartedAt) this._resumeStartedAt = Date.now()
    console.log(`[SocketService] 앱 복귀(${source}): 연결이 끊겨 있어 즉시 재연결`)
    this.socket.connect()
    return 'reconnecting'
  }

  /** 가벼운 ack 왕복으로 연결 생존을 확인한다. 응답이 없으면 전송 계층을 닫아 즉시 재연결로 넘긴다 */
  _heartbeat() {
    const sock = this.socket
    if (!sock?.connected) return
    sock.timeout(HEARTBEAT_TIMEOUT_MS).emit('room-tokens', (err, payload) => {
      if (!err) {
        // 살아 있었다: 복구가 필요 없으니 측정 시작값을 비운다
        this._resumeStartedAt = 0
        if (payload?.roomTokens) setRoomTokens(payload)
        return
      }
      if (this.socket !== sock) return
      console.log('[SocketService] 하트비트 응답 없음: 연결을 닫고 즉시 재연결')
      try { sock.io.engine?.close() } catch { /* 이미 닫힘 */ }
      setTimeout(() => { if (this.socket === sock && !sock.connected) sock.connect() }, 0)
    })
  }

  /** 페이지를 떠날 때 서버에 바로 알려 유령 기기가 남지 않게 한다 (visibilitychange에서는 끊지 않는다) */
  _handlePageHide(event) {
    // bfcache로 들어가는 것(persisted)은 떠나는 게 아니다: 끊지 않고 두면 돌아올 때 연결 복구가 이어진다
    if (event?.persisted) return
    if (this.socket) {
      this._closedByPageHide = true
      this._stopReconnectPolling()
      this.socket.disconnect()
      this.isConnected.value = false
    }
  }

  /** bfcache에서 복원되면 다시 접속한다 */
  _handlePageShow(event) {
    if (event?.persisted && this._wasConnected) {
      if (this._closedByPageHide || !this.socket) {
        // pagehide에서 직접 끊었다면 복구할 상태가 없으니 새로 붙는다
        this._closedByPageHide = false
        if (!this.socket?.connected) this._attemptReconnect()
      } else if (!this.socket.connected) {
        this.resumeNow('pageshow')
      } else {
        this.resumeNow('pageshow')
      }
    }
  }

  _handleOnline() {
    console.log('[SocketService] 네트워크 온라인 감지')
    this.isOnline.value = true
    if (!this.socket?.connected && this._wasConnected) {
      // 같은 소켓을 다시 열어 연결 복구를 이어 간다 (소켓이 없을 때만 새로 만든다)
      if (this.socket) this.resumeNow('online')
      else this._attemptReconnect()
    }
  }

  _handleOffline() {
    console.log('[SocketService] 네트워크 오프라인 감지')
    this.isOnline.value = false
  }

  _startReconnectPolling() {
    this._stopReconnectPolling()
    console.log('[SocketService] 재연결 폴링 시작 (30초 간격)')
    this._reconnectTimer = setInterval(() => {
      if (navigator.onLine && !this.socket?.connected && this._wasConnected) {
        console.log('[SocketService] 폴링에서 온라인 감지, 재연결 시도')
        this._attemptReconnect()
      }
    }, 30000)
  }

  _stopReconnectPolling() {
    if (this._reconnectTimer) {
      clearInterval(this._reconnectTimer)
      this._reconnectTimer = null
    }
  }

  /**
   * 기존 소켓을 정리하고 새로 연결합니다 (항상 같은 룸이므로 단순화)
   */
  async _attemptReconnect() {
    if (!this._wasConnected) return

    console.log('[SocketService] 재연결 시도')

    // 기존 소켓 정리
    if (this.socket) {
      this.socket.removeAllListeners()
      this.socket.disconnect()
      this.socket = null
    }

    try {
      await this.connect()
      console.log('[SocketService] 재연결 성공')
      this._stopReconnectPolling()
      this._emitReconnected()
    } catch (connectError) {
      console.error('[SocketService] 재연결 실패:', connectError.message)
    }
  }

  /** 화면 복귀 뒤 다시 붙기까지 걸린 시간을 GA4로 보낸다 (복귀로 시작된 재연결만, 개인정보·내용 없음) */
  _reportReconnect(recovered) {
    if (!this._resumeStartedAt) return
    const ms = Math.max(0, Math.round(Date.now() - this._resumeStartedAt))
    this._resumeStartedAt = 0
    if (ms > 120000) return // 복귀와 상관없는 아주 늦은 재연결은 측정에서 뺀다
    trackEvent('socket_reconnect', { reconnect_ms: ms, recovered: !!recovered })
  }

  /**
   * 재연결 성공 콜백을 등록합니다
   * @param {Function} callback - ({recovered}) => void
   */
  onReconnected(callback) {
    this._onReconnectedCallbacks.push(callback)
    return () => {
      this._onReconnectedCallbacks = this._onReconnectedCallbacks.filter((cb) => cb !== callback)
    }
  }

  /** 복구된 연결에서 같은 네트워크 방이 바뀌었을 때의 콜백: (oldIpRoomId, newIpRoomId) => void */
  onIpRoomChanged(callback) {
    this._onIpRoomChangedCallbacks.push(callback)
    return () => {
      this._onIpRoomChangedCallbacks = this._onIpRoomChangedCallbacks.filter((cb) => cb !== callback)
    }
  }

  _emitIpRoomChanged(oldId, newId) {
    for (const cb of this._onIpRoomChangedCallbacks) {
      try { cb(oldId, newId) } catch (e) { console.error('[SocketService] onIpRoomChanged 콜백 에러:', e) }
    }
  }

  _emitReconnected(recovered = false) {
    this._reportReconnect(recovered)
    this._flushPendingNotices()
    for (const cb of this._onReconnectedCallbacks) {
      try { cb({ recovered }) } catch (e) { console.error('[SocketService] onReconnected 콜백 에러:', e) }
    }
  }

  /**
   * 서버에 연결하고 자동으로 공유 룸에 입장합니다
   *
   * @returns {Promise<{globalRoomId: string, ipRoomId: string, users: number}>} 룸 정보
   */
  connect() {
    // 이미 연결되어 있는 경우
    if (this.socket?.connected) {
      console.warn('[SocketService] 이미 소켓에 연결되어 있습니다')
      return Promise.resolve({
        globalRoomId: this.globalRoomId.value,
        ipRoomId: this.ipRoomId.value,
        users: this.usersInRoom.value
      })
    }

    console.log('[SocketService] 서버 연결 시작:', this.serverUrl)

    return new Promise((resolve, reject) => {
      // 처음 붙기까지 걸린 시간을 재기 위해 io() 호출 시각을 적어 둔다
      const connectStartedAt = Date.now()
      let connectReported = false
      // Socket.IO 클라이언트 초기화
      this.socket = io(this.serverUrl, {
        transports: ['websocket', 'polling'],
        // 접속(재접속)마다 저장된 정체성과 기기 힌트를 보낸다. 구버전 백엔드는 auth를 무시한다.
        auth: (cb) => {
          collectClientHints()
            .catch(() => ({}))
            .then((hints) => cb({ identity: loadIdentity(), hints, clientId: this.clientId, deviceId: getDeviceId(), roster: 2, lists: initialListRequest() }))
        },
        ...this.reconnectionConfig
      })

      this._attachPairListeners()

      // 연결 타임아웃 설정
      const connectionTimeout = setTimeout(() => {
        this.connectionError.value = 'Connection timeout'
        reject(Object.assign(new Error(t('errors.connectTimeout')), { code: 'CONNECT_TIMEOUT' }))
      }, this.reconnectionConfig.timeout)

      /**
       * 'registered' 이벤트 핸들러
       * 서버가 공유 룸에 클라이언트를 등록했을 때 발생
       */
      const handleRegistered = (payload) => {
        console.log('[SocketService] 룸 입장 완료:', payload)
        clearTimeout(connectionTimeout)

        const prevIpRoomId = this.ipRoomId.value
        this.globalRoomId.value = payload.globalRoomId
        this.ipRoomId.value = payload.ipRoomId
        this._applyIdentity(payload.identity)
        // REST API용 룸 토큰 (구버전 백엔드는 토큰이 없어 무시된다)
        setRoomTokens(payload)
        // 곧 소켓으로 올 첫 목록 (예고가 없으면 REST로 받는다)
        beginInitialLists(payload.lists)

        this.usersInRoom.value = 1
        this.connectionError.value = null
        this._wasConnected = true

        // 'registered'는 복구된 연결에서 IP 방이 바뀌었을 때 서버가 다시 보내므로 핸들러를 계속 둔다
        const ipChanged = !!prevIpRoomId && prevIpRoomId !== payload.ipRoomId
        if (ipChanged) {
          this.ipRoomDevices.value = []
          delete this._rosterRevs[prevIpRoomId]
          // 복구 없이 새로 등록된 연결은 onReconnected가 목록을 다시 불러오므로 여기서는 복구된 연결만 알린다
          if (this.socket?.recovered) this._emitIpRoomChanged(prevIpRoomId, payload.ipRoomId)
        }
        resolve({ globalRoomId: payload.globalRoomId, ipRoomId: payload.ipRoomId, users: 1 })
      }

      // 연결 성공 이벤트
      this.socket.on('connect', () => {
        console.log('[SocketService] 연결 성공, Socket ID:', this.socket.id)
        this.mySocketId.value = this.socket.id
        this.isConnected.value = true
        this.connectionError.value = null
        if (!connectReported) {
          connectReported = true
          trackEvent('socket_connect', { connect_ms: Math.max(0, Date.now() - connectStartedAt) })
        }

        // Socket.IO 자동 재연결 성공 시 처리
        if (this._wasConnected) {
          if (this.socket.recovered) {
            console.log('[SocketService] 연결 복구 완료 (recovery)')
            this._stopReconnectPolling()
            this._emitReconnected(true)
          } else {
            console.log('[SocketService] 자동 재연결 성공 (recovery 없음)')
            this.socket.once('registered', (payload) => {
              // 복구 없이 새로 등록되면 서버가 토큰을 새로 준다
              setRoomTokens(payload)
              this._applyIdentity(payload.identity)
              this._stopReconnectPolling()
              this._emitReconnected(false)
            })
          }
        }
      })

      // 연결 해제 이벤트
      this.socket.on('disconnect', (reason) => {
        console.log('[SocketService] 연결 해제됨, 이유:', reason)
        this.isConnected.value = false

        if (reason === 'io server disconnect') {
          console.warn('[SocketService] 서버에서 연결을 종료했습니다')
        }
      })

      // 연결 에러 이벤트
      this.socket.on('connect_error', (error) => {
        console.error('[SocketService] 연결 오류:', error.message)
        this.isConnected.value = false
        this.connectionError.value = error.message

        clearTimeout(connectionTimeout)
        reject(error)
      })

      // 재연결 시도 이벤트
      this.socket.on('reconnect_attempt', (attemptNumber) => {
        console.log(`[SocketService] 재연결 시도 ${attemptNumber}/${this.reconnectionConfig.reconnectionAttempts}`)
      })

      // 재연결 실패 이벤트
      this.socket.on('reconnect_failed', () => {
        console.error('[SocketService] 재연결 실패: 최대 시도 횟수 초과')
        this.connectionError.value = t('errors.serverConnectFailed')

        if (this._wasConnected) {
          console.log('[SocketService] 네트워크 복구 대기 시작')
          this._startReconnectPolling()
        }
      })

      // 자동 룸 입장 이벤트 리스너 등록
      this.socket.on('registered', handleRegistered)
      this.socket.on('initial-lists', (payload, ack) => {
        receiveInitialLists(payload)
        if (typeof ack === 'function') ack()
      })

      // 다시 뽑기 결과 등 서버가 정체성을 (재)할당했을 때
      this.socket.on('identity', (payload) => this._applyIdentity(payload?.identity))

      // 룸(ip/global)의 접속 기기 목록 갱신 — payload.roomId로 어느 룸인지 분기한다
      this.socket.on('room-users', (payload) => this._applyRoomUsers(payload))
      // 명단 증분 (rev 순서대로 적용, 구멍이 나면 스냅샷을 다시 받는다)
      this.socket.on('room-delta', (payload) => this._applyRoomDelta(payload))
    })
  }

  /** room-users 전체 목록 반영 (rev/total/truncated는 새 서버만 보낸다) */
  _applyRoomUsers({ roomId, devices, rev, total, truncated }) {
    if (!Array.isArray(devices)) return
    if (roomId === this.ipRoomId.value) {
      this.ipRoomDevices.value = devices
    } else if (roomId === this.globalRoomId.value) {
      this.globalRoomDevices.value = devices
      this.globalRoomTotal.value = typeof total === 'number' ? total : devices.length
      this.globalRoomTruncated.value = truncated === true
    } else if (typeof roomId === 'string' && roomId.startsWith('prv-')) {
      this.privateRoomDevices.value = { ...this.privateRoomDevices.value, [roomId]: devices }
      return
    } else {
      return
    }
    if (typeof rev === 'number') this._rosterRevs[roomId] = rev
    else delete this._rosterRevs[roomId]
  }

  /** room-delta 한 건 반영 */
  _applyRoomDelta({ roomId, rev, total, truncated, op, device, socketId }) {
    const isIp = roomId === this.ipRoomId.value
    const isGlobal = roomId === this.globalRoomId.value
    if (!isIp && !isGlobal) return
    const last = this._rosterRevs[roomId]
    if (typeof rev !== 'number') return
    if (typeof last === 'number' && rev <= last) return
    if (typeof last !== 'number' || rev > last + 1) {
      this._requestRoomSnapshot(roomId)
      return
    }
    this._rosterRevs[roomId] = rev
    const current = isIp ? this.ipRoomDevices.value : this.globalRoomDevices.value
    let next = current
    if (op === 'add' && device) {
      next = [...current.filter((d) => d.socketId !== device.socketId), device]
    } else if (op === 'remove') {
      next = current.filter((d) => d.socketId !== socketId)
    } else if (op === 'update' && device) {
      next = current.map((d) => (d.socketId === device.socketId ? device : d))
    }
    if (isIp) {
      this.ipRoomDevices.value = next
      return
    }
    // 서버가 기준 인원을 넘었다고 알리면 잘린 모드로 바꾼다 (내려올 때는 서버가 전체 스냅샷을 다시 보낸다)
    if (truncated === true) this.globalRoomTruncated.value = true
    if (this.globalRoomTruncated.value && next.length > ROSTER_RECENT) {
      const me = this.mySocketId.value
      const sorted = [...next].sort((a, b) => (b.joinedAt || 0) - (a.joinedAt || 0))
      const kept = sorted.slice(0, ROSTER_RECENT)
      const mine = me && !kept.some((d) => d.socketId === me) ? sorted.find((d) => d.socketId === me) : null
      next = mine ? [...kept, mine] : kept
    }
    this.globalRoomDevices.value = next
    if (typeof total === 'number') this.globalRoomTotal.value = total
  }

  /** rev 구멍이 났을 때 그 방의 스냅샷으로 교체한다 */
  _requestRoomSnapshot(roomId) {
    if (!this.socket?.connected) return
    this.socket.emit('room-snapshot', { roomId }, (res) => {
      if (res?.ok && res.snapshot) this._applyRoomUsers(res.snapshot)
    })
  }

  /** 등록해 둔 pair 리스너와 pair:done 토큰 병합을 현재 소켓에 붙인다 */
  _attachPairListeners() {
    if (!this.socket) return
    this.socket.on('pair:done', (payload) => this._mergePairToken(payload))
    for (const [event, set] of this._pairListeners) {
      for (const fn of set) this.socket.on(event, fn)
    }
  }

  /** pair:done의 룸 토큰을 기존 ip/global 토큰을 지우지 않고 합친다 */
  _mergePairToken(payload) {
    if (!payload?.roomId || !payload.roomToken) return
    setRoomTokens({ roomTokens: { [payload.roomId]: payload.roomToken }, roomTokenTtlSec: payload.roomTokenTtlSec })
  }

  /**
   * pair 이벤트 리스너 등록 (pair:incoming|accepted|signal|ended|done). 소켓 연결 전에도 등록할 수 있다.
   * @returns {() => void} 해제 함수
   */
  onPair(event, callback) {
    if (!PAIR_EVENTS.includes(event)) throw new Error('unknown pair event: ' + event)
    if (!this._pairListeners.has(event)) this._pairListeners.set(event, new Set())
    this._pairListeners.get(event).add(callback)
    this.socket?.on(event, callback)
    return () => this.offPair(event, callback)
  }

  offPair(event, callback) {
    this._pairListeners.get(event)?.delete(callback)
    this.socket?.off(event, callback)
  }

  /**
   * ack가 있는 이벤트를 보낸다. 5초 안에 응답이 없거나 연결이 없으면 {ok:false, code:'TIMEOUT'}.
   * @returns {Promise<object>}
   */
  emitWithAck(event, payload) {
    return new Promise((resolve) => {
      if (!this.socket?.connected) {
        resolve({ ok: false, code: 'TIMEOUT' })
        return
      }
      const timer = setTimeout(() => resolve({ ok: false, code: 'TIMEOUT' }), PAIR_ACK_TIMEOUT_MS)
      this.socket.emit(event, payload, (res) => {
        clearTimeout(timer)
        resolve(res && typeof res === 'object' ? res : { ok: false, code: 'BAD_ACK' })
      })
    })
  }

  /** 도착 알림 기기 ID를 이 소켓에 묶는다 (접속 중인 기기에는 푸시를 보내지 않게). 연결 전이면 조용히 무시 */
  pushBind(pid) {
    if (this.socket?.connected) this.socket.emit('push:bind', { pid })
  }

  /** pair:invite|respond|signal|confirm|cancel 전송 (pairing.js의 socket 어댑터 emit) */
  pairEmit(event, payload) {
    return this.emitWithAck(event, payload)
  }

  /**
   * 방 이름(방 키로 암호화한 암호문)을 서버에 올린다. 서버는 암호문만 보관하고 방 구성원에게 전한다.
   * @param {string} roomId
   * @param {{v:1, iv:string, ct:string}} enc
   * @param {number} [at] 다시 올리는 경우 원래 수정 시각
   * @returns {Promise<{ok: boolean, at?: number, stale?: boolean, code?: string}>}
   */
  async renameRoom(roomId, enc, at) {
    const res = await this.emitWithAck('private:rename', { roomId, enc, ...(typeof at === 'number' ? { at } : {}) })
    if (!res || res.ok === false) return { ok: false, code: res?.code || 'FAILED' }
    return { ok: true, at: res.at, stale: res.stale === true }
  }

  /** 1:1 연결 끊기 */
  leavePrivate(roomId) {
    return this.emitWithAck('private:leave', { roomId })
  }

  /**
   * 그룹 방 만들기 (서버가 방 ID를 만들고 나를 첫 멤버로 넣는다). 성공하면 방 토큰·접속 기기를 반영한다.
   * @returns {Promise<{ok: true, roomId: string, ticket: string, devices: Array}|{ok: false, code: string}>}
   */
  async createPrivate() {
    const res = await this.emitWithAck('private:create', {})
    if (!res || res.ok === false || typeof res.roomId !== 'string') return { ok: false, code: res?.error || res?.code || 'FAILED' }
    this._mergePairToken(res)
    const devices = Array.isArray(res.devices) ? res.devices : []
    this.privateRoomDevices.value = { ...this.privateRoomDevices.value, [res.roomId]: devices }
    return { ok: true, roomId: res.roomId, ticket: res.ticket, devices }
  }

  /**
   * 그룹 방 초대 입장권(짧은 만료) 요청. 멤버만 받을 수 있다.
   * @returns {Promise<{ok: true, ticket: string, expiresAt: number}|{ok: false, code: string}>}
   */
  async invitePrivate(roomId) {
    const res = await this.emitWithAck('private:invite', { roomId })
    if (!res || res.ok === false || typeof res.ticket !== 'string') return { ok: false, code: res?.error || res?.code || 'FAILED' }
    return { ok: true, ticket: res.ticket, expiresAt: res.expiresAt }
  }

  /**
   * 저장된 입장권으로 1:1 방에 다시 들어간다 (최대 10개씩). 등록(registered)/재연결 뒤에 부른다.
   * 성공하면 방 토큰을 합치고 방별 접속 기기를 반영한다.
   * @param {string[]} tickets
   * @returns {Promise<{ok: boolean, rooms?: Array, invalid?: string[], code?: string}>}
   */
  async joinPrivate(tickets) {
    const list = (Array.isArray(tickets) ? tickets : []).filter((x) => typeof x === 'string' && x)
    if (list.length === 0) return { ok: true, rooms: [], invalid: [] }
    const rooms = []
    const invalid = []
    const full = []
    // 그룹 방 정원이 찬 방(방 기록은 지우면 안 된다). 있을 때만 결과에 `full`을 넣는다
    const result = () => ({ ok: true, rooms, invalid, ...(full.length ? { full } : {}) })
    for (let i = 0; i < list.length; i += 10) {
      const res = await this.emitWithAck('private:join', { tickets: list.slice(i, i + 10) })
      if (!res?.ok) return rooms.length || invalid.length || full.length ? result() : { ok: false, code: res?.code || 'FAILED' }
      for (const r of Array.isArray(res.rooms) ? res.rooms : []) {
        if (!r || typeof r.roomId !== 'string') continue
        rooms.push(r)
        this._mergePairToken(r)
        if (Array.isArray(r.devices)) {
          this.privateRoomDevices.value = { ...this.privateRoomDevices.value, [r.roomId]: r.devices }
        }
      }
      for (const t of Array.isArray(res.invalid) ? res.invalid : []) invalid.push(t)
      for (const id of Array.isArray(res.full) ? res.full : []) if (typeof id === 'string') full.push(id)
    }
    return result()
  }

  /**
   * 서버가 승인 신호에 실어 보낸 입장 결과(그림 코드 승인)를 반영한다. private:join 응답의 방 항목과 같은 모양이다.
   * @returns {{roomId: string, ticket: string, devices: Array}|null} 반영한 방 항목 (모양이 틀리면 null)
   */
  applyJoinedEntry(entry) {
    if (!entry || typeof entry.roomId !== 'string' || typeof entry.ticket !== 'string') return null
    this._mergePairToken(entry)
    const devices = Array.isArray(entry.devices) ? entry.devices : []
    this.privateRoomDevices.value = { ...this.privateRoomDevices.value, [entry.roomId]: devices }
    return { roomId: entry.roomId, ticket: entry.ticket, devices, ...(entry.name ? { name: entry.name } : {}) }
  }

  /** pairing.js에 주입할 소켓 어댑터 */
  getPairAdapter() {
    return {
      emit: (event, payload) => this.pairEmit(event, payload),
      on: (event, fn) => this.onPair(event, fn),
      off: (event, fn) => this.offPair(event, fn)
    }
  }

  /** codeJoin.js에 주입할 소켓 어댑터 (code:open|join|signal|confirmed|fail|decide|cancel|close 전송) */
  getCodeAdapter() {
    return {
      emit: (event, payload) => this.emitWithAck(event, payload),
      on: (event, fn) => this.onPair(event, fn),
      off: (event, fn) => this.offPair(event, fn)
    }
  }

  /** 서버가 할당한 정체성을 상태에 반영하고 30일간 저장한다 (구버전 백엔드는 identity가 없다) */
  _applyIdentity(identity) {
    if (!isValidIdentity(identity)) return
    this.myIdentity.value = identity
    saveIdentity(identity)
  }

  /** 서버가 중계 메시지에 붙이는 sender와 같은 모양의 내 정보 (내가 보낸 항목 표시용) */
  getSelfSender() {
    const me = [...this.ipRoomDevices.value, ...this.globalRoomDevices.value].find(
      (d) => d.socketId === this.mySocketId.value
    )
    if (!me?.identity) {
      // 내 줄이 목록에 아직 없어도(명단이 늦거나 잘려도) 내 이름표로 보낸 사람을 만든다: 내가 올린 파일이 목록에서 빠지지 않게 한다
      const id = this.myIdentity.value
      return id && isValidIdentity(id) && this.mySocketId.value ? { socketId: this.mySocketId.value, identity: id } : undefined
    }
    const { socketId, identity, deviceLabel, browser, model } = me
    return { socketId, identity, deviceLabel, browser, ...(model ? { model } : {}) }
  }

  /**
   * 이름표(동물+형용사)를 다시 뽑는다. 서버 쿨다운(3초)을 로컬에서도 미리 적용한다.
   * @returns {Promise<{ok:boolean, identity?:object, error?:string}>}
   */
  rerollIdentity() {
    return new Promise((resolve) => {
      if (!this.socket?.connected || this._rerolling || Date.now() < this.rerollAvailableAt.value) {
        resolve({ ok: false, error: 'cooldown' })
        return
      }
      // 서버 결과대로만 화면을 바꾼다: 쿨다운은 서버가 받아 준 뒤(이름이 바뀐 뒤)에 시작하고,
      // 서버가 쿨다운으로 거절하면(이름 그대로) 그 시각부터 다시 센다. 응답을 기다리는 동안 겹쳐 누르는 것은 막는다
      this._rerolling = true
      const timer = setTimeout(() => { this._rerolling = false; resolve({ ok: false, error: 'timeout' }) }, 5000)
      this.socket.emit('identity:reroll', (res) => {
        clearTimeout(timer)
        this._rerolling = false
        if (res?.ok) {
          this._applyIdentity(res.identity)
          this.rerollAvailableAt.value = Date.now() + REROLL_COOLDOWN_MS
        } else if (res?.error === 'cooldown' || res?.error === 'COOLDOWN') {
          this.rerollAvailableAt.value = Date.now() + REROLL_COOLDOWN_MS
        }
        resolve(res || { ok: false, error: 'unsupported' })
      })
    })
  }

  /**
   * 메시지를 서버로 전송합니다.
   * @param {Object} message - 전송할 메시지
   * @param {'global'|'ip'|string} target - 공유 대상 룸 ('prv-' 로 시작하는 비공개 roomId 허용)
   */
  publishMessage(message, target) {
    if (!this.socket?.connected) {
      console.error('[SocketService] 소켓이 연결되지 않았습니다')
      throw new Error('Socket not connected')
    }
    console.log('[SocketService] 메시지 전송:', message, 'target:', target)
    this.socket.emit('publish', message, target)
  }

  /**
   * 파일 올림·삭제처럼 "놓치면 다른 기기 목록이 어긋나는" 알림용 발행.
   * 끊겨 있거나(파일 선택창·백그라운드로 소켓이 죽은 경우) 서버 응답이 없으면 보관했다가 다시 붙은 뒤 보낸다.
   * 받는 쪽은 같은 알림을 두 번 받아도 결과가 같다(addFile 중복 무시, 삭제는 멱등).
   */
  publishNotice(message, target) {
    if (!this.socket?.connected) {
      this._queueNotice(message, target)
      return 'queued'
    }
    const sock = this.socket
    sock.timeout(PAIR_ACK_TIMEOUT_MS).emit('publish', message, target, (timeoutErr) => {
      if (!timeoutErr) return
      // 응답이 없다: 죽은 연결일 수 있다. 보관해 두고 살아 있는지 확인한다(죽었으면 재연결 뒤 보낸다)
      this._queueNotice(message, target)
      this._heartbeat()
      setTimeout(() => { if (this.socket?.connected) this._flushPendingNotices() }, 1500)
    })
    return 'sent'
  }

  /** 받기를 시작한 파일을 서버에 알린다. 서버는 그 파일을 보낸 기기에만 전하고 저장하지 않는다. 못 보내면 버린다 */
  notifyReceived(files) {
    if (!this.socket?.connected) return
    const byRoom = new Map()
    for (const f of files || []) {
      if (!f?.roomId || !f.name || f.roomId === this.globalRoomId.value) continue
      byRoom.set(f.roomId, [...(byRoom.get(f.roomId) || []), f.name])
    }
    for (const [roomId, fileNames] of byRoom) this.socket.emit('file-received', { roomId, fileNames: fileNames.slice(0, 200) })
  }

  _queueNotice(message, target) {
    this._pendingNotices = this._pendingNotices || []
    this._pendingNotices.push({ message, target, at: Date.now() })
    if (this._pendingNotices.length > 100) this._pendingNotices.shift()
  }

  _flushPendingNotices() {
    const list = this._pendingNotices || []
    this._pendingNotices = []
    if (list.length === 0) return
    const now = Date.now()
    for (const n of list) {
      if (now - n.at > PENDING_NOTICE_TTL_MS) continue
      if (!this.socket?.connected) { this._pendingNotices.push(n); continue }
      this.socket.emit('publish', n.message, n.target)
    }
  }

  /**
   * 메시지를 보내고 서버 응답(ack)을 기다린다. 텍스트 보관 결과(만료 시각, 보관 안 한 이유,
   * 밀려난 내 보관분)와 속도 제한(code: RATE_LIMITED)을 알 수 있다.
   * 5초 안에 응답이 없으면 {success: true, timeout: true} (보낸 것으로 본다).
   * @returns {Promise<{success: boolean, code?: string, expiresAt?: number, evicted?: string[], notStored?: string, timeout?: boolean}>}
   */
  publishWithAck(message, target) {
    if (!this.socket?.connected) {
      console.error('[SocketService] 소켓이 연결되지 않았습니다')
      return Promise.reject(new Error('Socket not connected'))
    }
    return new Promise((resolve) => {
      const sentAt = Date.now()
      this.socket.timeout(PAIR_ACK_TIMEOUT_MS).emit('publish', message, target, (timeoutErr, error, response) => {
        if (timeoutErr) return resolve({ success: true, timeout: true })
        // 세션당 한 번만 ack 왕복 시간을 잰다 (내용·대상 정보 없음)
        if (!this._rttSampled) {
          this._rttSampled = true
          trackEvent('msg_rtt', { msg_rtt_ms: Math.max(0, Date.now() - sentAt) })
        }
        if (error) return resolve({ success: false, code: 'PUBLISH_ERROR' })
        resolve(response && typeof response === 'object' ? response : { success: true })
      })
    })
  }

  /**
   * 소켓으로 룸 토큰 재발급을 요청합니다.
   * @returns {Promise<{roomTokens: Record<string,string>, roomTokenTtlSec: number}>}
   */
  requestRoomTokens() {
    return new Promise((resolve, reject) => {
      if (!this.socket?.connected) {
        reject(new Error('Socket not connected'))
        return
      }
      const timer = setTimeout(() => reject(Object.assign(new Error(t('errors.tokenTimeout')), { code: 'TOKEN_TIMEOUT' })), ROOM_TOKEN_REQUEST_TIMEOUT_MS)
      this.socket.emit('room-tokens', (payload) => {
        clearTimeout(timer)
        resolve(payload)
      })
    })
  }

  on(event, callback) {
    if (!this.socket) {
      console.error('[SocketService] 소켓이 초기화되지 않았습니다')
      return
    }
    this.socket.on(event, callback)
  }

  off(event, callback) {
    if (!this.socket) {
      console.error('[SocketService] 소켓이 초기화되지 않았습니다')
      return
    }
    this.socket.off(event, callback)
  }

  disconnect() {
    this._isIntentionalDisconnect = true
    this._stopReconnectPolling()

    if (this.socket) {
      console.log('[SocketService] 소켓 연결 해제 중 (의도적)')

      this.socket.disconnect()
      this.socket = null

      this.isConnected.value = false
      this.usersInRoom.value = 0
      this.ipRoomDevices.value = []
      this.globalRoomDevices.value = []
      this.globalRoomTotal.value = 0
      this.globalRoomTruncated.value = false
      this._rosterRevs = {}
      this.privateRoomDevices.value = {}
      this.mySocketId.value = null
      this.connectionError.value = null
      this.globalRoomId.value = null
      this.ipRoomId.value = null
      this._wasConnected = false
      clearRoomTokens()

      console.log('[SocketService] 소켓 연결 해제 완료')
    }

    this._isIntentionalDisconnect = false
  }

  destroy() {
    this._stopReconnectPolling()
    window.removeEventListener('online', this._boundHandleOnline)
    window.removeEventListener('offline', this._boundHandleOffline)
    window.removeEventListener('pagehide', this._boundPageHide)
    window.removeEventListener('pageshow', this._boundPageShow)
    document.removeEventListener('visibilitychange', this._boundVisibility)
    this._onReconnectedCallbacks = []
    this._onIpRoomChangedCallbacks = []
    this.disconnect()
  }
}

// 싱글톤 인스턴스 생성 및 export
export const socketService = new SocketService()
