import { randomBytes } from 'crypto';
import { RoomManager } from '../managers/RoomManager';
import { StorageService } from '../services/StorageService';
import { DeviceInfo } from '../utils/deviceInfo';
import { getTextQueue, TextQueue, TextQueueStore, QueuedText } from '../utils/textQueue';

/** 범위별 텍스트 보관 수명: 가짜 시계로 RoomManager(방 정리)와 TextQueue(보관)를 함께 돌린다 */
const MIN = 60_000;
const HOUR = 60 * MIN;
const PRV = 'prv-0123456789abcdef01234567';
const IP = 'room-abc123';
const GLOBAL = 'room-shared';

const b64url = (buf: Buffer): string => buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
let seq = 0;
const plain = (roomId: string) => ({ type: 'text-shared', textId: `c-${++seq}`, roomId, timestamp: 1, content: '안녕' });
const cipher = (roomId: string) => ({
    type: 'text-shared', textId: `p-${++seq}`, roomId, timestamp: 1, enc: { v: 1, iv: b64url(randomBytes(12)), ct: b64url(randomBytes(40)) },
});
const device = (socketId: string): DeviceInfo => ({
    socketId, deviceType: 'desktop', browser: 'Chrome', os: 'Windows', deviceLabel: 'windows_pc', joinedAt: 0,
});
const owner = { sid: 's1', net: IP };

describe('텍스트 보관 수명 (범위별)', () => {
    let queue: TextQueue;
    let rm: RoomManager;
    let storage: jest.Mocked<StorageService>;
    const advance = async (ms: number) => { await jest.advanceTimersByTimeAsync(ms); };

    beforeEach(() => {
        jest.useFakeTimers();
        queue = getTextQueue();
        queue.reset();
        queue.setStore(null);
        queue.setClock(() => Date.now());
        storage = { deleteRoomFiles: jest.fn().mockResolvedValue({ success: true, deletedCount: 2 }) } as any;
        rm = new RoomManager(storage, 10 * MIN);
    });

    afterEach(() => {
        rm.cancelAllTimers();
        queue.reset();
        queue.setClock(Date.now);
        jest.useRealTimers();
    });

    test('1:1 보내고 23시간 뒤 목록에 있음', async () => {
        queue.offer(cipher(PRV), PRV);
        await advance(23 * HOUR);
        expect(queue.list(PRV)).toHaveLength(1);
    });

    test('1:1 보내고 25시간 뒤 목록에 없음', async () => {
        queue.offer(cipher(PRV), PRV);
        await advance(25 * HOUR);
        expect(queue.list(PRV)).toHaveLength(0);
    });

    test('1:1 방이 비어 정리돼도 텍스트와 파일은 지우지 않는다', async () => {
        rm.addUserToRoom(PRV, 'a', device('a'));
        queue.offer(cipher(PRV), PRV);
        await rm.removeUserFromRoom(PRV, 'a');
        await advance(11 * MIN);
        expect(queue.list(PRV)).toHaveLength(1);
        expect(storage.deleteRoomFiles).not.toHaveBeenCalled();
    });

    test('같은 네트워크, 한 기기 계속 접속 30분 → 있음', async () => {
        rm.addUserToRoom(IP, 'a', device('a'));
        rm.addUserToRoom(IP, 'b', device('b'));
        queue.offer(plain(IP), IP, undefined, owner);
        await rm.removeUserFromRoom(IP, 'b');
        await advance(30 * MIN);
        expect(queue.list(IP)).toHaveLength(1);
        expect(storage.deleteRoomFiles).not.toHaveBeenCalled();
    });

    test('같은 네트워크, 모두 나가고 9분 뒤 재접속 → 있음', async () => {
        rm.addUserToRoom(IP, 'a', device('a'));
        queue.offer(plain(IP), IP, undefined, owner);
        await rm.removeUserFromRoom(IP, 'a');
        await advance(9 * MIN);
        rm.addUserToRoom(IP, 'a2', device('a2'));
        await advance(5 * MIN);
        expect(queue.list(IP)).toHaveLength(1);
        expect(storage.deleteRoomFiles).not.toHaveBeenCalled();
    });

    test('같은 네트워크, 모두 나가고 11분 뒤 → 텍스트·파일 정리 호출됨', async () => {
        rm.addUserToRoom(IP, 'a', device('a'));
        queue.offer(plain(IP), IP, undefined, owner);
        await rm.removeUserFromRoom(IP, 'a');
        await advance(11 * MIN);
        expect(storage.deleteRoomFiles).toHaveBeenCalledWith(IP);
        expect(queue.list(IP)).toHaveLength(0);
    });

    test('전체 공유는 10분 뒤 없음 (방 정리와 무관)', async () => {
        queue.offer(plain(GLOBAL), GLOBAL);
        await advance(9 * MIN);
        expect(queue.list(GLOBAL)).toHaveLength(1);
        await advance(2 * MIN);
        expect(queue.list(GLOBAL)).toHaveLength(0);
    });

    test('재시작 복원: 1:1은 남고, 같은 네트워크는 아무도 안 오면 10분 뒤 삭제', async () => {
        const saved = new Map<string, QueuedText>();
        const store: TextQueueStore = {
            put: async (e) => { saved.set(e.textId, e); },
            remove: async (_r, ids) => { ids.forEach((id) => saved.delete(id)); },
            loadAll: async () => [...saved.values()],
        };
        queue.setStore(store);
        queue.offer(cipher(PRV), PRV);
        queue.offer(plain(IP), IP, undefined, owner);
        await jest.advanceTimersByTimeAsync(0);

        // 재시작: 새 대기열이 저장소에서 복원하고, 서버가 복원된 같은 네트워크 방에 정리 타이머를 건다
        queue.reset();
        expect(await queue.hydrate()).toBe(2);
        queue.roomIds().filter((id) => id === IP).forEach((id) => rm.scheduleEmptyRoomCleanup(id));
        expect(queue.list(PRV)).toHaveLength(1);
        expect(queue.list(IP)).toHaveLength(1);

        await advance(11 * MIN);
        expect(queue.list(IP)).toHaveLength(0);
        expect(storage.deleteRoomFiles).toHaveBeenCalledWith(IP);
        expect(queue.list(PRV)).toHaveLength(1);
    });

    test('재시작 복원 뒤 10분 안에 누가 들어오면 삭제하지 않는다', async () => {
        queue.offer(plain(IP), IP, undefined, owner);
        rm.scheduleEmptyRoomCleanup(IP);
        await advance(5 * MIN);
        rm.addUserToRoom(IP, 'a', device('a'));
        await advance(10 * MIN);
        expect(queue.list(IP)).toHaveLength(1);
        expect(storage.deleteRoomFiles).not.toHaveBeenCalled();
    });
});
