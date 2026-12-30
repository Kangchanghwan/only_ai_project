import { Socket } from 'socket.io';
import { DeviceInfo, DeviceType, Identity, ClientHints } from '../utils/deviceInfo';

export type { DeviceInfo, DeviceType, Identity };

// === 룸 관련 타입 ===

/** 룸 데이터 (기기별 접속 정보, 생성 시간 저장) */
export interface RoomData {
    users: Map<string, DeviceInfo>;
    createdAt: Date;
    cleanupTimer?: ReturnType<typeof setTimeout>;
}

/** 룸 목록 (roomId를 키로 하는 객체) */
export interface Rooms {
    [roomId: string]: RoomData;
}

// === Socket 확장 타입 ===

/** Socket.IO 소켓에 룸 정보 추가 */
export interface ExtendedSocket extends Socket {
    globalRoomId?: string;   // 전체 공유 룸 (room-shared)
    ipRoomId?: string;       // 같은 공인 IP 격리 룸 (room-<iphash>)
}

// === 응답 타입 ===

/** 에러 응답 구조 */
export interface ErrorResponse {
    message: string;
    code?: string;
    timestamp: string;
}

/** 메시지 발행 응답 */
export interface PublishResponse {
    success: boolean;
    /** 실패 이유 (RATE_LIMITED: 소켓당 속도 제한) */
    code?: 'RATE_LIMITED';
    /** text-shared가 대기열에 보관됐으면 만료 시각(epoch ms) */
    expiresAt?: number;
    /** 같은 네트워크 방: expiresAt은 상한이고, 방이 비고 10분 뒤에 지워진다 */
    untilRoomEmpty?: true;
    /** 보관하면서 몫을 넘어 밀려난 보낸 쪽 자신의 textId들 */
    evicted?: string[];
    /** 중계는 했지만 보관하지 않은 이유 (TOO_LARGE: 96KiB 초과, FULL: 서버 보관함 가득) */
    notStored?: 'TOO_LARGE' | 'FULL';
}

// === Socket.IO 이벤트 타입 정의 ===

/** REST API 룸 인증용 토큰 묶음 (roomId → token, 유효 시간 초) */
export interface RoomTokensPayload {
    roomTokens: Record<string, string>;
    roomTokenTtlSec: number;
}

/** registered에 싣는 예고: 바로 이어서 'initial-lists'로 보낼 목록 */
export interface InitialListsAnnouncement {
    texts: string[];
    files?: { roomId: string; limit: number };
}

/** registered 이벤트 페이로드 (두 룸 ID + 룸 토큰) */
export interface RegisteredPayload extends RoomTokensPayload {
    globalRoomId: string;
    ipRoomId: string;
    /** 서버가 이 기기에 할당(또는 보장)한 정체성 — 클라이언트가 저장해 다음 접속에 보낸다 */
    identity?: Identity;
    /** auth.lists를 보낸 클라이언트에게만 (handlers/initialLists.ts) */
    lists?: InitialListsAnnouncement;
}

/** identity:reroll 응답 */
export type RerollResponse =
    | { ok: true; identity: Identity }
    | { ok: false; error: 'cooldown'; retryAfterMs: number }
    | { ok: false; error: 'no-room' };

/** publish 메시지 공유 대상 */
export type PublishTarget = 'global' | 'ip' | (string & {}); // 문자열은 prv- 비공개 방 ID (멤버만 허용)

/** 클라이언트 → 서버 이벤트 */
export interface ClientToServerEvents {
    publish: (
        message: any,
        target: PublishTarget,
        callback?: (error: Error | null, response?: PublishResponse) => void
    ) => void;
    /** 룸 토큰 재발급 요청 */
    'room-tokens': (callback: (payload: RoomTokensPayload) => void) => void;
    /** P2P 연결 사전 점검 시그널링 (같은 IP 룸 소켓에게만 중계) */
    'p2p:signal': (payload: { to: string; data: unknown }) => void;
    /** 이름표(동물+형용사) 다시 뽑기. 소켓당 3초 쿨다운 */
    'identity:reroll': (callback?: (res: RerollResponse) => void) => void;
    /** rev 구멍이 났을 때 자기 방(ip 또는 global)의 스냅샷을 다시 받는다 */
    'room-snapshot': (payload: { roomId: string }, callback: (res: { ok: boolean; snapshot?: unknown }) => void) => void;
    /** 전체 공유 방에서 이름(형용사+동물+번호)으로 기기 찾기. 소켓당 분당 10회 */
    'devices:find': (
        payload: { adj: number; animal: number; suffix?: number },
        callback: (res: { ok: boolean; device?: DeviceInfo; code?: 'INVALID' | 'RATE_LIMITED' | 'NOT_FOUND' }) => void
    ) => void;
    /** 폴더 공유자 등록 (ip 방 전용). 성공하면 방에 { type: 'folder-status', folderId, status: 'live' }가 message로 나간다 */
    'folder-register': (payload: { roomId: string; folderId: string; root: string }, callback?: (res: { success: boolean }) => void) => void;
    'folder-unregister': (payload: { roomId: string; folderId: string }, callback?: (res: { success: boolean }) => void) => void;
    /** 도착 알림 기기 ID 묶기 (접속 중인 기기에는 푸시를 보내지 않는다) */
    'push:bind': (payload: { pid: string }) => void;
}

/** 서버 → 클라이언트 이벤트 */
export interface ServerToClientEvents {
    registered: (payload: RegisteredPayload) => void;
    /** 접속 직후의 첫 목록. ack는 연결 복구 때 옛 목록이 다시 가지 않게 하려고 붙인다 */
    'initial-lists': (
        payload: { texts: Record<string, unknown[]> } | { files: { roomId: string; body: object | null } },
        ack: () => void
    ) => void;
    message: (msg: any) => void;
    'user-left': (userCount: number) => void;
    /** 룸(ip 또는 global)의 접속 기기 목록이 바뀔 때마다 해당 룸의 전체 목록을 브로드캐스트 */
    'room-users': (payload: { roomId: string; devices: DeviceInfo[]; rev?: number; total?: number; truncated?: boolean }) => void;
    /** 명단 증분 (auth.roster === 2 인 소켓만 받는다) */
    'room-delta': (payload:
        | { roomId: string; rev: number; total: number; op: 'add' | 'update'; device: DeviceInfo }
        | { roomId: string; rev: number; total: number; op: 'remove'; socketId: string }) => void;
    'p2p:signal': (payload: { from: string; data: unknown }) => void;
    /** 이 기기의 정체성이 (재)할당됐을 때 */
    identity: (payload: { identity: Identity }) => void;
    error: (error: ErrorResponse) => void;
}

/** 서버 간 이벤트 (Redis 어댑터용, 향후 확장) */
export interface InterServerEvents {
    ping: () => void;
}

/** 소켓에 저장되는 데이터 */
export interface SocketData {
    globalRoomId?: string;
    ipRoomId?: string;
    userId?: string;
    /** 접속 시 sanitize된 클라이언트 힌트 (연결 복구 때 재사용) */
    hints?: ClientHints;
    /** 마지막으로 할당된 정체성 */
    identity?: Identity;
    /** 마지막 다시 뽑기 시각 (epoch ms) */
    lastRerollAt?: number;
    /** 들어가 있는 1:1 비공개 방 ID 목록 (연결 복구 직렬화를 위해 배열) */
    privateRooms?: string[];
    /** 도착 알림(Web Push) 구독 기기 ID. 접속 중인 기기를 푸시 대상에서 빼는 데 쓴다 */
    pushId?: string;
}
