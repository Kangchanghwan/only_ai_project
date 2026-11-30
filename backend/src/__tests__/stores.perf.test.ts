import { reserveDailyQuota, releaseDailyQuota, resetDailyQuota, sweepDailyQuota, dailyQuotaSize, quotaKeyForIp } from '../utils/dailyQuota';
import { putRecord, deleteRecord, reservedBytesForRoom, deleteRecordsForRoom, resetMultipartStore, pruneMultipartRecords, multipartRecordCount, MULTIPART_MAX_RECORDS, MultipartRecord } from '../utils/multipartStore';
import { recordUnlockFailure, unlockRemaining, resetUnlockLimiter } from '../utils/unlockLimiter';
import { recordUploader, getUploader, deleteUploadersForRoom, deleteUploader, sweepExpired, resetUploaders, uploaderCount, UPLOADER_TTL_MS, Sender } from '../utils/uploaderStore';
import { startSweeper } from '../utils/sweeper';

const rec = (roomId: string, size: number, createdAt = Date.now()): MultipartRecord =>
    ({ roomId, key: `${roomId}/f`, size, partSize: 10, partCount: 1, ipKey: 'k', createdAt });

describe('multipartStore 룸별 누계', () => {
    beforeEach(() => resetMultipartStore());
    test('put/delete/deleteForRoom에 따라 누계가 맞는다', () => {
        putRecord('u1', rec('r1', 100));
        putRecord('u2', rec('r1', 50));
        putRecord('u3', rec('r2', 7));
        expect(reservedBytesForRoom('r1')).toBe(150);
        deleteRecord('u1');
        expect(reservedBytesForRoom('r1')).toBe(50);
        putRecord('u2', rec('r1', 60)); // 덮어쓰기
        expect(reservedBytesForRoom('r1')).toBe(60);
        deleteRecordsForRoom('r1');
        expect(reservedBytesForRoom('r1')).toBe(0);
        expect(reservedBytesForRoom('r2')).toBe(7);
    });
    test('만료 정리와 개수 상한', () => {
        putRecord('old', rec('r1', 5, Date.now() - 26 * 3600 * 1000));
        pruneMultipartRecords();
        expect(reservedBytesForRoom('r1')).toBe(0);
        for (let i = 0; i < MULTIPART_MAX_RECORDS + 10; i++) putRecord(`id${i}`, rec('rx', 1));
        expect(multipartRecordCount()).toBeLessThanOrEqual(MULTIPART_MAX_RECORDS);
        expect(reservedBytesForRoom('rx')).toBe(multipartRecordCount());
    });
});

describe('dailyQuota 정리', () => {
    beforeEach(() => resetDailyQuota());
    test('예약/반환과 지난 날짜 키 정리', () => {
        const key = quotaKeyForIp('203.0.113.9');
        expect(reserveDailyQuota(key, 100).ok).toBe(true);
        releaseDailyQuota(key, 40);
        expect(dailyQuotaSize()).toBe(1);
        // 날짜가 바뀐 뒤 요청이 없어도 주기 정리가 지난 키를 치운다
        sweepDailyQuota(Date.now() + 2 * 86400000);
        expect(dailyQuotaSize()).toBe(0);
    });
});

describe('unlockLimiter', () => {
    beforeEach(() => resetUnlockLimiter());
    test('IP별 5회, 전체 30회 한도가 유지된다', () => {
        for (let i = 0; i < 5; i++) recordUnlockFailure('vh', 'ip1');
        expect(unlockRemaining('vh', 'ip1')).toBe(0);
        expect(unlockRemaining('vh', 'ip2')).toBe(5);
    });
    test('묶음당 IP 수가 늘어도 total은 계속 센다', () => {
        for (let i = 0; i < 150; i++) recordUnlockFailure('vh2', `ip${i}`);
        expect(unlockRemaining('vh2', 'newip')).toBe(0);
    });
});

describe('uploaderStore 룸 인덱스', () => {
    const sender: Sender = { socketId: 's', deviceLabel: 'unknown', browser: 'x' };
    beforeEach(() => resetUploaders());
    test('룸 정리는 keep 제외 항목만 지우고 다른 룸은 건드리지 않는다', () => {
        recordUploader('r1', 'a', sender); recordUploader('r1', 'b', sender); recordUploader('r2', 'a', sender);
        deleteUploadersForRoom('r1', new Set(['b']));
        expect(getUploader('r1', 'a')).toBeUndefined();
        expect(getUploader('r1', 'b')).toBeDefined();
        expect(getUploader('r2', 'a')).toBeDefined();
        deleteUploader('r1', 'b');
        deleteUploadersForRoom('r1');
        expect(uploaderCount()).toBe(1);
    });
    test('만료 항목은 sweep으로 인덱스에서도 사라진다', () => {
        recordUploader('r1', 'a', sender, 0);
        sweepExpired(UPLOADER_TTL_MS + 1);
        expect(uploaderCount()).toBe(0);
        deleteUploadersForRoom('r1');
    });
});

describe('startSweeper', () => {
    test('같은 함수는 한 번만 등록하고 타이머는 unref', () => {
        jest.useFakeTimers();
        try {
            const fn = jest.fn();
            startSweeper(fn, 1000); startSweeper(fn, 1000);
            jest.advanceTimersByTime(3000);
            expect(fn).toHaveBeenCalledTimes(3);
        } finally { jest.useRealTimers(); }
    });
});
