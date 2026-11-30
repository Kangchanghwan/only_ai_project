import { R2Service } from '../services/r2Service';

describe('R2Service - getRoomTotalSize 캐시/페이징', () => {
  let service: R2Service;
  let sendSpy: jest.Mock;

  beforeAll(() => {
    process.env.R2_ACCOUNT_ID = 'a';
    process.env.R2_ACCESS_KEY_ID = 'k';
    process.env.R2_SECRET_ACCESS_KEY = 's';
    process.env.R2_BUCKET_NAME = 'b';
    process.env.R2_PUBLIC_URL = 'https://store.test';
    process.env.R2_LOCKED_BUCKET_NAME = 'locked';
  });

  beforeEach(() => {
    service = new R2Service();
    sendSpy = jest.fn();
    (service as unknown as { client: { send: jest.Mock } }).client.send = sendSpy;
  });

  const many = (n: number, size: number) =>
    Array.from({ length: n }, (_, i) => ({ Key: `room-x/f${i}`, Size: size, LastModified: new Date(2026, 0, 1) }));

  test('1000개를 넘는 객체도 모두 합산한다 (undercount 없음)', async () => {
    sendSpy.mockImplementation(async (cmd: { input: { Bucket: string; ContinuationToken?: string } }) => {
      if (cmd.input.Bucket === 'locked') return { Contents: [] };
      if (!cmd.input.ContinuationToken) return { Contents: many(1000, 10), IsTruncated: true, NextContinuationToken: 't' };
      return { Contents: many(500, 10) };
    });
    expect(await service.getRoomTotalSize('room-x')).toBe(15000);
  });

  test('TTL 안에서는 R2를 다시 조회하지 않는다', async () => {
    sendSpy.mockResolvedValue({ Contents: many(2, 5) });
    await service.getRoomTotalSize('room-x');
    const calls = sendSpy.mock.calls.length;
    await service.getRoomTotalSize('room-x');
    expect(sendSpy.mock.calls.length).toBe(calls);
  });

  test('동시 호출은 한 번의 조회를 공유한다', async () => {
    sendSpy.mockResolvedValue({ Contents: many(2, 5) });
    await Promise.all([service.getRoomTotalSize('room-x'), service.getRoomTotalSize('room-x'), service.getRoomTotalSize('room-x')]);
    expect(sendSpy.mock.calls.length).toBe(2); // 공개 + 잠금 버킷 각 1회
  });

  test('삭제·업로드 완료·잠금 삭제 후에는 캐시가 무효화된다', async () => {
    sendSpy.mockResolvedValue({ Contents: many(2, 5) });
    await service.getRoomTotalSize('room-x');
    for (const act of [
      () => service.deleteFile('room-x', 'f0'),
      () => service.completeMultipartUpload('room-x/f9', 'u', [{ PartNumber: 1, ETag: 'e' }]),
      () => service.deleteLockedFile('room-x', 'id1'),
      () => service.deleteObjectKey('room-x/f1'),
    ]) {
      await service.getRoomTotalSize('room-x');
      sendSpy.mockClear();
      await act();
      sendSpy.mockClear();
      await service.getRoomTotalSize('room-x');
      expect(sendSpy).toHaveBeenCalled();
    }
  });

  test('adjustRoomSize는 캐시된 값을 보정한다', async () => {
    sendSpy.mockResolvedValue({ Contents: many(2, 5) });
    expect(await service.getRoomTotalSize('room-x')).toBe(20);
    service.adjustRoomSize('room-x', 100);
    expect(await service.getRoomTotalSize('room-x')).toBe(120);
  });

  test('TTL 이후에는 다시 조회한다', async () => {
    jest.useFakeTimers();
    try {
      sendSpy.mockResolvedValue({ Contents: many(2, 5) });
      await service.getRoomTotalSize('room-x');
      sendSpy.mockClear();
      jest.setSystemTime(Date.now() + R2Service.SIZE_CACHE_TTL_MS + 1);
      await service.getRoomTotalSize('room-x');
      expect(sendSpy).toHaveBeenCalled();
    } finally {
      jest.useRealTimers();
    }
  });
});

describe('R2Service - 빈 룸 확인(isKnownEmpty)', () => {
  let service: R2Service;
  let sendSpy: jest.Mock;
  beforeEach(() => {
    process.env.R2_ACCOUNT_ID = 'a'; process.env.R2_ACCESS_KEY_ID = 'k'; process.env.R2_SECRET_ACCESS_KEY = 's';
    process.env.R2_BUCKET_NAME = 'b'; process.env.R2_PUBLIC_URL = 'https://store.test';
    service = new R2Service();
    sendSpy = jest.fn().mockResolvedValue({ Contents: [] });
    (service as unknown as { client: { send: jest.Mock } }).client.send = sendSpy;
  });

  test('객체가 없다고 확인되면 true, 업로드/presign/삭제 뒤에는 false', async () => {
    expect(service.isKnownEmpty('room-e')).toBe(false);
    await service.getRoomTotalSize('room-e');
    expect(service.isKnownEmpty('room-e')).toBe(true);
    service.adjustRoomSize('room-e', 10);
    expect(service.isKnownEmpty('room-e')).toBe(false);
    await service.getRoomTotalSize('room-e');
    service.invalidateRoomSize('room-e');
    expect(service.isKnownEmpty('room-e')).toBe(false);
  });

  test('객체가 있으면 빈 룸으로 확인하지 않는다', async () => {
    sendSpy.mockResolvedValue({ Contents: [{ Key: 'room-e/a', Size: 3, LastModified: new Date() }] });
    await service.getRoomTotalSize('room-e');
    expect(service.isKnownEmpty('room-e')).toBe(false);
  });
});
