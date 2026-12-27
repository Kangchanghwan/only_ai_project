import { RoomManager, SHARED_ROOM_ID } from '../managers/RoomManager';
import { StorageService } from '../services/StorageService';
import { DeviceInfo } from '../utils/deviceInfo';
import { recordUploader, getUploader, resetUploaders } from '../utils/uploaderStore';
import { recordContentHash, getContentHash, resetContentHashes } from '../utils/contentHashStore';
import { recordFolderFile, getFolderOf, resetFolders } from '../utils/folderStore';

const device = (socketId: string): DeviceInfo => ({
    socketId,
    deviceType: 'desktop',
    browser: 'Chrome',
    os: 'Windows',
    deviceLabel: 'windows_pc',
    joinedAt: 0
});

describe('RoomManager - Storage Integration', () => {
    let roomManager: RoomManager;
    let mockStorageService: jest.Mocked<StorageService>;

    beforeEach(() => {
        jest.useFakeTimers();

        mockStorageService = {
            deleteRoomFiles: jest.fn()
        } as any;

        roomManager = new RoomManager(mockStorageService, 5000);
    });

    afterEach(() => {
        jest.clearAllMocks();
        jest.useRealTimers();
    });

    describe('getSharedRoomId', () => {
        it('고정 룸 ID를 반환해야 함', () => {
            expect(roomManager.getSharedRoomId()).toBe('room-shared');
            expect(SHARED_ROOM_ID).toBe('room-shared');
        });
    });

    describe('getConnectedUserCount', () => {
        it('IP 룸 인원과 무관하게 공유 룸 인원만 실제 접속자 수로 반환해야 함', () => {
            roomManager.addUserToRoom(SHARED_ROOM_ID, 'sock-1', device('sock-1'));
            roomManager.addUserToRoom(SHARED_ROOM_ID, 'sock-2', device('sock-2'));
            roomManager.addUserToRoom('room-ipA', 'sock-1', device('sock-1'));
            roomManager.addUserToRoom('room-ipB', 'sock-2', device('sock-2'));

            expect(roomManager.getTotalUsers()).toBe(4);
            expect(roomManager.getConnectedUserCount()).toBe(2);
        });
    });

    describe('getRoomUsers', () => {
        it('룸에 입장한 기기 정보 목록을 반환해야 함', () => {
            const roomId = 'room-ipA';
            const d1 = device('sock-1');
            const d2: DeviceInfo = { ...device('sock-2'), deviceType: 'mobile', browser: 'Safari', os: 'iOS' };

            roomManager.addUserToRoom(roomId, 'sock-1', d1);
            roomManager.addUserToRoom(roomId, 'sock-2', d2);

            expect(roomManager.getRoomUsers(roomId)).toEqual([d1, d2]);
        });

        it('사용자가 나가면 목록에서 제거되어야 함', async () => {
            const roomId = 'room-ipA';
            roomManager.addUserToRoom(roomId, 'sock-1', device('sock-1'));
            roomManager.addUserToRoom(roomId, 'sock-2', device('sock-2'));

            await roomManager.removeUserFromRoom(roomId, 'sock-1');

            expect(roomManager.getRoomUsers(roomId)).toEqual([device('sock-2')]);
        });

        it('존재하지 않는 룸은 빈 배열을 반환해야 함', () => {
            expect(roomManager.getRoomUsers('room-nonexistent')).toEqual([]);
        });

        it('같은 socketId로 재입장해도 인원수가 중복 카운트되지 않아야 함', () => {
            const roomId = 'room-ipA';
            roomManager.addUserToRoom(roomId, 'sock-1', device('sock-1'));
            roomManager.addUserToRoom(roomId, 'sock-1', device('sock-1'));

            expect(roomManager.getRoomUserCount(roomId)).toBe(1);
        });
    });

    describe('removeUserFromRoom - Delayed Cleanup', () => {
        it('마지막 사용자가 나가면 grace period 후 스토리지 파일을 삭제해야 함', async () => {
            const roomId = SHARED_ROOM_ID;

            roomManager.addUserToRoom(roomId, 'sock-1', device('sock-1'));

            mockStorageService.deleteRoomFiles.mockResolvedValue({
                success: true,
                deletedCount: 5
            });

            const remainingUsers = await roomManager.removeUserFromRoom(roomId, 'sock-1');
            expect(remainingUsers).toBe(0);

            expect(mockStorageService.deleteRoomFiles).not.toHaveBeenCalled();
            expect(roomManager.getRoomData(roomId)).toBeDefined();

            jest.advanceTimersByTime(5000);
            await Promise.resolve();

            expect(mockStorageService.deleteRoomFiles).toHaveBeenCalledWith(roomId);
            expect(mockStorageService.deleteRoomFiles).toHaveBeenCalledTimes(1);

            expect(roomManager.getRoomUserCount(roomId)).toBe(0);
            expect(roomManager.getRoomData(roomId)).toBeUndefined();
        });

        it('사용자가 남아있을 때는 삭제를 스케줄링하지 않아야 함', async () => {
            const roomId = SHARED_ROOM_ID;

            roomManager.addUserToRoom(roomId, 'sock-1', device('sock-1'));
            roomManager.addUserToRoom(roomId, 'sock-2', device('sock-2'));

            const remainingUsers = await roomManager.removeUserFromRoom(roomId, 'sock-1');

            expect(mockStorageService.deleteRoomFiles).not.toHaveBeenCalled();
            expect(remainingUsers).toBe(1);

            jest.advanceTimersByTime(5000);
            await Promise.resolve();

            expect(mockStorageService.deleteRoomFiles).not.toHaveBeenCalled();
        });

        it('스토리지 삭제가 실패해도 방은 삭제되어야 함', async () => {
            const roomId = SHARED_ROOM_ID;

            roomManager.addUserToRoom(roomId, 'sock-1', device('sock-1'));

            mockStorageService.deleteRoomFiles.mockResolvedValue({
                success: false,
                deletedCount: 0,
                error: 'Storage error'
            });

            await roomManager.removeUserFromRoom(roomId, 'sock-1');

            jest.advanceTimersByTime(5000);
            await Promise.resolve();

            expect(mockStorageService.deleteRoomFiles).toHaveBeenCalledWith(roomId);
            expect(roomManager.getRoomData(roomId)).toBeUndefined();
        });

        it('존재하지 않는 방의 사용자를 제거하려고 하면 0을 반환해야 함', async () => {
            const roomId = 'room-nonexistent';

            const remainingUsers = await roomManager.removeUserFromRoom(roomId, 'sock-1');

            expect(mockStorageService.deleteRoomFiles).not.toHaveBeenCalled();
            expect(remainingUsers).toBe(0);
        });

        it('재입장 시 삭제 타이머가 취소되어야 함', async () => {
            const roomId = SHARED_ROOM_ID;

            roomManager.addUserToRoom(roomId, 'sock-1', device('sock-1'));

            mockStorageService.deleteRoomFiles.mockResolvedValue({
                success: true,
                deletedCount: 5
            });

            await roomManager.removeUserFromRoom(roomId, 'sock-1');

            jest.advanceTimersByTime(3000);
            roomManager.addUserToRoom(roomId, 'sock-1', device('sock-1'));

            jest.advanceTimersByTime(3000);
            await Promise.resolve();

            expect(mockStorageService.deleteRoomFiles).not.toHaveBeenCalled();
            expect(roomManager.getRoomUserCount(roomId)).toBe(1);
        });
    });

    describe('cancelAllTimers', () => {
        it('모든 방의 삭제 타이머를 취소해야 함', async () => {
            const roomId = SHARED_ROOM_ID;

            roomManager.addUserToRoom(roomId, 'sock-1', device('sock-1'));

            mockStorageService.deleteRoomFiles.mockResolvedValue({
                success: true,
                deletedCount: 0
            });

            await roomManager.removeUserFromRoom(roomId, 'sock-1');

            roomManager.cancelAllTimers();

            jest.advanceTimersByTime(5000);
            await Promise.resolve();

            expect(mockStorageService.deleteRoomFiles).not.toHaveBeenCalled();
        });
    });

    describe('중복 퇴장 호출', () => {
        it('빈 룸에서 removeUserFromRoom이 반복돼도 정리는 한 번만 실행된다', async () => {
            mockStorageService.deleteRoomFiles.mockResolvedValue({ success: true, deletedCount: 0 });
            roomManager.addUserToRoom('room-dup', 's1', device('s1'));
            await roomManager.removeUserFromRoom('room-dup', 's1');
            await roomManager.removeUserFromRoom('room-dup', 's1');
            await roomManager.removeUserFromRoom('room-dup', 's1');
            jest.advanceTimersByTime(5000);
            await Promise.resolve();
            expect(mockStorageService.deleteRoomFiles).toHaveBeenCalledTimes(1);
        });
    });

    describe('비공개 방 정리', () => {
        it('빈 비공개 방은 파일을 지우지 않고 메모리 방만 정리한다', async () => {
            mockStorageService.deleteRoomFiles.mockResolvedValue({ success: true, deletedCount: 0 } as any);
            const priv = 'prv-0123456789abcdef01234567';
            roomManager.addUserToRoom(priv, 'a', device('a'));
            await roomManager.removeUserFromRoom(priv, 'a');
            await jest.advanceTimersByTimeAsync(6000);
            expect(mockStorageService.deleteRoomFiles).not.toHaveBeenCalled();
            expect(roomManager.getRoomData(priv)).toBeUndefined();

            roomManager.addUserToRoom('room-x', 'a', device('a'));
            await roomManager.removeUserFromRoom('room-x', 'a');
            await jest.advanceTimersByTimeAsync(6000);
            expect(mockStorageService.deleteRoomFiles).toHaveBeenCalledWith('room-x');
        });

        it('빈 그룹 방이 정리돼도 남은 파일의 업로더·지문·폴더 기록은 남는다 (다시 들어온 기기의 \'나\' 표시)', async () => {
            resetUploaders(); resetContentHashes(); resetFolders();
            const group = 'prv-g-0123456789abcdef01234567';
            const h = 'a'.repeat(64);
            recordUploader(group, 'f1', { socketId: 'a', deviceLabel: 'windows_pc', browser: 'Chrome' } as any);
            recordContentHash(group, 'f1', h);
            recordFolderFile(group, 'f1', { id: 'F1', ep: 'enc-path' });
            const folderBefore = getFolderOf(group, 'f1');
            expect(folderBefore).toBeDefined();
            roomManager.addUserToRoom(group, 'a', device('a'));
            await roomManager.removeUserFromRoom(group, 'a');
            await jest.advanceTimersByTimeAsync(6000);
            expect(roomManager.getRoomData(group)).toBeUndefined();
            expect(getUploader(group, 'f1')?.socketId).toBe('a');
            expect(getContentHash(group, 'f1')).toBe(h);
            expect(getFolderOf(group, 'f1')).toEqual(folderBefore);
        });

        it('같은 네트워크 방은 파일과 함께 업로더·지문 기록도 지운다', async () => {
            mockStorageService.deleteRoomFiles.mockResolvedValue({ success: true, deletedCount: 1 } as any);
            resetUploaders(); resetContentHashes();
            recordUploader('room-y', 'f1', { socketId: 'a', deviceLabel: 'windows_pc', browser: 'Chrome' } as any);
            recordContentHash('room-y', 'f1', 'b'.repeat(64));
            roomManager.addUserToRoom('room-y', 'a', device('a'));
            await roomManager.removeUserFromRoom('room-y', 'a');
            await jest.advanceTimersByTimeAsync(6000);
            expect(getUploader('room-y', 'f1')).toBeUndefined();
            expect(getContentHash('room-y', 'f1')).toBeUndefined();
        });
    });
});
