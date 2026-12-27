import { Rooms, RoomData } from '../types';
import { DeviceInfo } from '../utils/deviceInfo';
import { StorageService } from '../services/StorageService';
import { deleteUploadersForRoom } from '../utils/uploaderStore';
import { deleteContentHashesForRoom } from '../utils/contentHashStore';
import { clearRoomFolders } from '../utils/folderStore';
import { isPrivateRoomId } from '../utils/privateRoom';
import { getTextQueue, isIpTextRoom } from '../utils/textQueue';
import logger from '../utils/logger';
import { maskRoomId } from '../utils/logRedact';

/** 고정 룸 ID */
export const SHARED_ROOM_ID = 'room-shared';

/** 기본 grace period: 10분 (ms) */
const DEFAULT_GRACE_PERIOD_MS = 10 * 60 * 1000;

/**
 * 룸 관리 클래스
 * - 단일 공유 룸 관리
 * - 사용자 입장/퇴장 및 기기 정보 추적 (socketId → DeviceInfo)
 * - 빈 룸은 grace period 후 자동 삭제
 * - 통계 조회
 */
export class RoomManager {
    private rooms: Rooms = {};
    private storageService: StorageService;
    private gracePeriodMs: number;

    constructor(storageService?: StorageService, gracePeriodMs?: number) {
        this.storageService = storageService || new StorageService();
        this.gracePeriodMs = gracePeriodMs ?? DEFAULT_GRACE_PERIOD_MS;
    }

    /** 공유 룸 ID 반환 */
    getSharedRoomId(): string {
        return SHARED_ROOM_ID;
    }

    /** 새 룸 생성 */
    createRoom(roomId: string): void {
        if (!this.rooms[roomId]) {
            this.rooms[roomId] = {
                users: new Map(),
                createdAt: new Date()
            };
        }
    }

    /** 룸에 사용자 추가 (룸이 없으면 자동 생성, 삭제 타이머 취소) */
    addUserToRoom(roomId: string, socketId: string, deviceInfo: DeviceInfo): number {
        if (!this.rooms[roomId]) {
            this.createRoom(roomId);
        }

        // 예약된 삭제 타이머가 있으면 취소 (재입장 시 삭제 중단)
        if (this.rooms[roomId].cleanupTimer) {
            clearTimeout(this.rooms[roomId].cleanupTimer);
            delete this.rooms[roomId].cleanupTimer;
            logger.info(`Cancelled cleanup timer for room ${maskRoomId(roomId)} (user rejoined)`);
        }

        this.rooms[roomId].users.set(socketId, deviceInfo);
        return this.rooms[roomId].users.size;
    }

    /** 룸에서 사용자 제거 (빈 룸은 grace period 후 자동 삭제) */
    async removeUserFromRoom(roomId: string, socketId: string): Promise<number> {
        if (!this.rooms[roomId]) {
            return 0;
        }

        this.rooms[roomId].users.delete(socketId);

        // 빈 룸: grace period 후 삭제 스케줄링
        if (this.rooms[roomId].users.size <= 0) {
            logger.info(`Room ${maskRoomId(roomId)} is empty. Scheduling cleanup in ${this.gracePeriodMs / 1000}s`);

            // 이미 예약된 타이머가 있으면 먼저 취소한다 (중복 호출 시 타이머가 새어 중복 정리되는 것을 막는다)
            if (this.rooms[roomId].cleanupTimer) clearTimeout(this.rooms[roomId].cleanupTimer);
            this.rooms[roomId].cleanupTimer = setTimeout(() => {
                this._cleanupRoom(roomId);
            }, this.gracePeriodMs);

            return 0;
        }

        return this.rooms[roomId].users.size;
    }

    /**
     * 서버 재시작 뒤 복원한 방(아무도 없음)에 정리 타이머를 건다. 유예 시간 안에 아무도 들어오지 않으면 삭제된다.
     * 이미 사람이 있거나 타이머가 있는 방은 건드리지 않는다.
     */
    scheduleEmptyRoomCleanup(roomId: string): void {
        this.createRoom(roomId);
        const room = this.rooms[roomId];
        if (room.users.size > 0 || room.cleanupTimer) return;
        room.cleanupTimer = setTimeout(() => {
            this._cleanupRoom(roomId);
        }, this.gracePeriodMs);
    }

    /** 실제 룸 삭제 로직 (타이머 만료 후 실행) */
    private async _cleanupRoom(roomId: string): Promise<void> {
        // 타이머 만료 시점에 사용자가 재입장했으면 삭제하지 않음
        if (this.rooms[roomId] && this.rooms[roomId].users.size > 0) {
            return;
        }

        // 1:1 비공개 방은 상대가 나중에 받을 수 있도록 파일을 지우지 않는다 (잠금 버킷 수명 주기로 정리)
        if (!isPrivateRoomId(roomId)) {
            const result = await this.storageService.deleteRoomFiles(roomId);
            if (result.success) {
                logger.info(`Deleted ${result.deletedCount} files for room ${maskRoomId(roomId)}`);
            } else {
                logger.error(`Failed to delete files for room ${maskRoomId(roomId)}: ${result.error}`);
            }
        }

        // 같은 네트워크 방은 파일과 함께 보관 텍스트도 지운다 (1:1 방은 1일 보관, 전체 공유는 10분 만료)
        if (isIpTextRoom(roomId)) getTextQueue().clearRoom(roomId);

        // 파일을 지운 방만 그 파일의 업로더·지문·폴더 기록을 함께 지운다.
        // 비공개 방(1:1·그룹)은 파일이 남으므로 기록도 남긴다: 지우면 다시 들어온 기기에서 '나'·보낸 사람 표시와
        // 폴더 묶음이 사라진다. 이 기록들은 24시간 TTL과 파일 삭제 때 따로 지워진다.
        if (!isPrivateRoomId(roomId)) {
            deleteUploadersForRoom(roomId);
            deleteContentHashesForRoom(roomId);
            clearRoomFolders(roomId);
        }
        delete this.rooms[roomId];
    }

    /** 모든 방의 삭제 타이머 취소 (graceful shutdown용) */
    cancelAllTimers(): void {
        for (const roomId of Object.keys(this.rooms)) {
            if (this.rooms[roomId].cleanupTimer) {
                clearTimeout(this.rooms[roomId].cleanupTimer);
                delete this.rooms[roomId].cleanupTimer;
            }
        }
        logger.info('All cleanup timers cancelled');
    }

    /** 룸의 현재 사용자 수 조회 */
    getRoomUserCount(roomId: string): number {
        return this.rooms[roomId]?.users.size || 0;
    }

    /** 룸에 입장한 기기 정보 목록 조회 (입장 순서) */
    getRoomUsers(roomId: string): DeviceInfo[] {
        return this.rooms[roomId] ? Array.from(this.rooms[roomId].users.values()) : [];
    }

    /** 룸에 있는 특정 기기 정보 조회 */
    getUser(roomId: string, socketId: string): DeviceInfo | undefined {
        return this.rooms[roomId]?.users.get(socketId);
    }

    /** 전체 룸 개수 조회 */
    getTotalRooms(): number {
        return Object.keys(this.rooms).length;
    }

    /** 전체 사용자 수 조회 */
    getTotalUsers(): number {
        return Object.values(this.rooms).reduce((sum, room) => sum + room.users.size, 0);
    }

    /** 실제 접속자 수 (모든 소켓이 공유 룸에 1회 입장하므로 공유 룸 인원 = 접속자 수) */
    getConnectedUserCount(): number {
        return this.getRoomUserCount(SHARED_ROOM_ID);
    }

    /** 특정 룸 데이터 조회 (스냅샷 복사본 — users Map은 내부 상태와 분리된 복사본이며, 반환값을 변경해도 실제 룸 상태에는 영향이 없음) */
    getRoomData(roomId: string): RoomData | undefined {
        const room = this.rooms[roomId];
        if (!room) {
            return undefined;
        }
        return { ...room, users: new Map(room.users) };
    }

    /** 전체 룸 데이터 조회 (디버깅/모니터링용 스냅샷 복사본 — 각 룸의 users Map도 복사되어 내부 상태와 분리됨) */
    getAllRooms(): Rooms {
        const copy: Rooms = {};
        for (const [roomId, room] of Object.entries(this.rooms)) {
            copy[roomId] = { ...room, users: new Map(room.users) };
        }
        return copy;
    }
}
