/**
 * 서버 연결(Socket.IO). 웹 socketService 와 같은 접속 방식:
 *  - auth: 저장된 이름표, 기기 힌트, 이 실행의 clientId, 저장된 deviceId, roster 2
 *  - 재연결: 시도 5회·1~5초 간격·시간 초과 10초, 모두 실패하면 30초마다 다시 시도
 *  - 접속·재접속마다 private:join 으로 저장된 입장권을 보내 방에 다시 들어가고, 새 입장권을 저장한다
 */
import { io } from 'socket.io-client'
import { randomUUID } from 'node:crypto'
import os from 'node:os'
import { setRoomTokens, setRoomTokenRefresher, clearRoomTokens } from '../../frontend/src/services/roomTokenStore.js'
import { CliError } from './util.js'
import { terminalModel } from './names.js'
import { userAgentOf } from './ua.js'

const ACK_TIMEOUT_MS = 5000
const RECONNECT_POLL_MS = 30000
const TICKET_REFRESH_MS = 6 * 60 * 60 * 1000
const MAX_TICKETS_PER_JOIN = 10

export class Session {
  /** @param {{server:string, config:import('./config.js').Config, lang:string, log?:(msg:string)=>void}} p */
  constructor({ server, config, lang, log = () => {} }) {
    this.server = server
    this.config = config
    this.lang = lang
    this.log = log
    this.socket = null
    this.registered = null
    this.clientId = randomUUID()
    this.readyHandlers = []
    this.messageHandlers = []
    this.joinedIds = new Set()
    this.badIds = new Set()
    this.everConnected = false
    this.closing = false
    this.pollTimer = null
    this.ticketTimer = null
    this.rooms = []
  }

  get socketId() { return this.socket?.id }
  get connected() { return !!this.socket?.connected }
  get ipRoomId() { return this.registered?.ipRoomId }

  /** 접속이 (다시) 갖춰질 때마다 호출된다. 폴더 공유가 공유자 등록을 다시 보내는 데 쓴다 */
  onReady(fn) { this.readyHandlers.push(fn) }
  /** 방에서 오는 message 이벤트(file-uploaded 등) */
  onMessage(fn) { this.messageHandlers.push(fn) }

  /**
   * 서버에 붙고 registered 를 기다린 뒤 저장된 방(rooms)에 들어간다.
   * @param {Array<{roomId:string, ticket:string, name?:string}>} rooms
   */
  async connect(rooms = []) {
    this.rooms = rooms
    const lang = this.lang
    await new Promise((resolve, reject) => {
      const socket = io(this.server, {
        transports: ['websocket', 'polling'],
        extraHeaders: { 'user-agent': userAgentOf() },
        auth: (cb) => cb({
          identity: this.config.identity,
          hints: { model: terminalModel(lang) },
          clientId: this.clientId,
          deviceId: this.config.deviceId,
          roster: 2
        }),
        reconnection: true,
        reconnectionAttempts: 5,
        reconnectionDelay: 1000,
        reconnectionDelayMax: 5000,
        timeout: 10000
      })
      this.socket = socket
      let settled = false
      const timer = setTimeout(() => {
        if (settled) return
        settled = true
        socket.close()
        reject(new CliError('connect timeout', 'CONNECT_TIMEOUT'))
      }, 15000)
      socket.on('connect_error', (e) => {
        if (settled || this.everConnected) return
        settled = true
        clearTimeout(timer)
        socket.close()
        reject(new CliError(e?.message || 'connect error', 'CONNECT_ERROR'))
      })
      socket.on('registered', (payload) => {
        this.registered = payload
        setRoomTokens(payload)
        if (payload?.identity) this.config.setIdentity(payload.identity)
        if (!settled) { settled = true; clearTimeout(timer); this.everConnected = true; resolve() }
        else void this.afterReconnect()
      })
      socket.on('message', (m) => { for (const fn of this.messageHandlers) { try { fn(m) } catch { /* 핸들러 오류는 접속에 영향 없음 */ } } })
      socket.on('disconnect', (reason) => {
        if (this.closing) return
        this.log(`disconnect: ${reason}`)
        this.onDisconnected?.(reason)
      })
      socket.on('reconnect_failed', () => this.startPolling())
      // 연결 복구(recovery)로 돌아오면 registered 가 오지 않을 수 있다
      socket.on('connect', () => {
        if (!this.everConnected) return
        if (socket.recovered) void this.afterReconnect()
      })
    })
    setRoomTokenRefresher(() => this.requestRoomTokens())
    await this.joinRooms(rooms)
    this.ticketTimer = setInterval(() => { void this.joinRooms(this.rooms).catch(() => {}) }, TICKET_REFRESH_MS)
    this.ticketTimer.unref?.()
  }

  startPolling() {
    if (this.pollTimer || this.closing) return
    this.pollTimer = setInterval(() => {
      if (this.socket?.connected || this.closing) {
        clearInterval(this.pollTimer)
        this.pollTimer = null
        return
      }
      this.socket?.connect()
    }, RECONNECT_POLL_MS)
    this.pollTimer.unref?.()
  }

  async afterReconnect() {
    if (this.pollTimer) { clearInterval(this.pollTimer); this.pollTimer = null }
    this.onReconnected?.()
    try { await this.joinRooms(this.rooms) } catch { /* 다음 주기에 다시 */ }
    for (const fn of this.readyHandlers) { try { await fn() } catch { /* 핸들러 오류는 접속에 영향 없음 */ } }
  }

  emitAck(event, payload, timeoutMs = ACK_TIMEOUT_MS) {
    return new Promise((resolve) => {
      if (!this.socket?.connected) return resolve({ ok: false, code: 'TIMEOUT' })
      const timer = setTimeout(() => resolve({ ok: false, code: 'TIMEOUT' }), timeoutMs)
      const cb = (res) => { clearTimeout(timer); resolve(res && typeof res === 'object' ? res : { ok: false, code: 'BAD_ACK' }) }
      if (payload === undefined) this.socket.emit(event, cb)
      else this.socket.emit(event, payload, cb)
    })
  }

  /** publish: 서버 ack 를 기다린다 (속도 제한 등은 {success:false, code}) */
  publish(message, target) {
    return new Promise((resolve) => {
      if (!this.socket?.connected) return resolve({ success: false, code: 'TIMEOUT' })
      const timer = setTimeout(() => resolve({ success: true, timeout: true }), ACK_TIMEOUT_MS)
      this.socket.emit('publish', message, target, (error, response) => {
        clearTimeout(timer)
        if (error) return resolve({ success: false, code: 'PUBLISH_ERROR' })
        resolve(response && typeof response === 'object' ? response : { success: true })
      })
    })
  }

  async requestRoomTokens() {
    const res = await new Promise((resolve, reject) => {
      if (!this.socket?.connected) return reject(new Error('not connected'))
      const timer = setTimeout(() => reject(new Error('token timeout')), ACK_TIMEOUT_MS)
      this.socket.emit('room-tokens', (payload) => { clearTimeout(timer); resolve(payload) })
    })
    return res
  }

  /**
   * 입장권으로 방에 (다시) 들어간다. 받은 새 입장권을 저장하고 방 토큰을 합친다.
   * @returns {Promise<{ok:boolean, rooms:Array, invalid:string[], full:string[]}>}
   */
  async joinTickets(tickets) {
    const out = { ok: true, rooms: [], invalid: [], full: [] }
    for (let i = 0; i < tickets.length; i += MAX_TICKETS_PER_JOIN) {
      const res = await this.emitAck('private:join', { tickets: tickets.slice(i, i + MAX_TICKETS_PER_JOIN) })
      if (!res?.ok) { out.ok = false; return out }
      for (const r of Array.isArray(res.rooms) ? res.rooms : []) {
        if (!r || typeof r.roomId !== 'string') continue
        out.rooms.push(r)
        if (r.roomToken) setRoomTokens({ roomTokens: { [r.roomId]: r.roomToken }, roomTokenTtlSec: r.roomTokenTtlSec })
        this.joinedIds.add(r.roomId)
      }
      for (const t of Array.isArray(res.invalid) ? res.invalid : []) out.invalid.push(t)
      for (const id of Array.isArray(res.full) ? res.full : []) out.full.push(id)
    }
    return out
  }

  /** 저장된 방들에 들어간다. 새 입장권은 설정에 저장하고, 만료된 방은 badIds 에 표시한다 */
  async joinRooms(rooms) {
    const list = rooms.filter((r) => r.ticket)
    if (list.length === 0) return
    const res = await this.joinTickets(list.map((r) => r.ticket))
    for (const r of res.rooms) this.config.updateTicket(r.roomId, r.ticket)
    const ok = new Set(res.rooms.map((r) => r.roomId))
    for (const r of list) {
      if (ok.has(r.roomId)) this.badIds.delete(r.roomId)
      else if (res.invalid.includes(r.ticket)) { this.badIds.add(r.roomId); this.log(`ticket expired: ${r.roomId}`) }
    }
  }

  async close() {
    this.closing = true
    clearInterval(this.pollTimer)
    clearInterval(this.ticketTimer)
    this.socket?.removeAllListeners?.()
    this.socket?.close()
    clearRoomTokens()
  }
}
