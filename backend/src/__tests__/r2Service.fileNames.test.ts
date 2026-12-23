import { R2Service } from '../services/r2Service';
import { decodeUploadName } from '../utils/uploadName';
import { ListObjectsV2Command } from '@aws-sdk/client-s3';

describe('R2Service - 저장 이름', () => {
  let service: R2Service;
  let keys: string[];
  let send: jest.Mock;

  beforeAll(() => {
    process.env.R2_ACCOUNT_ID = 'test-account';
    process.env.R2_ACCESS_KEY_ID = 'test-key';
    process.env.R2_SECRET_ACCESS_KEY = 'test-secret';
    process.env.R2_BUCKET_NAME = 'test-bucket';
    process.env.R2_PUBLIC_URL = 'https://store.test';
  });

  beforeEach(() => {
    keys = [];
    service = new R2Service();
    send = jest.fn(async (command: unknown) => {
      if (command instanceof ListObjectsV2Command) {
        return command.input.Delimiter
          ? { CommonPrefixes: [{ Prefix: 'room-a/' }, { Prefix: 'room-b/' }] }
          : { Contents: keys.map((Key) => ({ Key, Size: 1 })) };
      }
      return {};
    });
    (service as unknown as { client: { send: jest.Mock } }).client.send = send;
  });

  test('일본어·러시아어·아랍어 이름을 지우지 않는다', () => {
    expect(service.sanitizeFileName('資料 会議.pdf')).toBe('資料_会議.pdf');
    expect(service.sanitizeFileName('отчёт.pdf')).toBe('отчёт.pdf');
    expect(service.sanitizeFileName('تقرير.pdf')).toBe('تقرير.pdf');
    expect(service.sanitizeFileName('हिन्दी.pdf')).toBe('हिन्दी.pdf');
  });

  test('길이 제한에서 글자가 반쪽으로 잘리지 않는다', () => {
    const out = service.sanitizeFileName('a' + '𠮷'.repeat(200) + '.pdf');
    expect(out.length).toBeLessThanOrEqual(255);
    expect(() => encodeURIComponent(out)).not.toThrow();
  });

  test('방에 같은 이름이 있으면 번호를 붙여 둘 다 남긴다', async () => {
    keys = ['room-a/image.png', 'room-a/image_2.png'];
    expect(await service.reserveFileNames('room-a', [{ fileName: 'image.png', size: 5 }])).toEqual(['image_3.png']);
  });

  test('한 번에 올리는 같은 이름 파일도 서로 덮지 않는다', async () => {
    expect(await service.reserveFileNames('room-a', [{ fileName: 'a.png', size: 1 }, { fileName: 'a.png', size: 1 }])).toEqual(['a.png', 'a_2.png']);
  });

  test('아직 올라가지 않은 이름은 크기가 다른 파일에 주지 않고, 같은 파일의 다시 시도에는 준다', async () => {
    const ask = (size: number) => service.reserveFileNames('room-a', [{ fileName: 'a.png', size }]);
    expect(await ask(1)).toEqual(['a.png']);
    expect(await ask(2)).toEqual(['a_2.png']);
    expect(await ask(1)).toEqual(['a.png']);
  });

  test('덮어쓰기 저장은 이름을 그대로 쓴다', async () => {
    keys = ['room-a/a.docx'];
    expect(await service.reserveFileNames('room-a', [{ fileName: 'a.docx', size: 1, overwrite: true }])).toEqual(['a.docx']);
  });

  test('목록 조회가 실패해도 이름을 준다', async () => {
    send.mockRejectedValueOnce(new Error('boom'));
    expect(await service.reserveFileNames('room-a', [{ fileName: 'a.png', size: 1 }])).toEqual(['a.png']);
  });

  test('파일이 남은 공개 범위 방 ID를 돌려준다', async () => {
    expect((await service.listOpenRoomIds()).sort()).toEqual(['room-a', 'room-b']);
  });
});

test('multer가 latin1로 읽은 이름을 되살리고, 아닌 이름은 그대로 둔다', () => {
  expect(decodeUploadName(Buffer.from('보고서.pdf', 'utf8').toString('latin1'))).toBe('보고서.pdf');
  expect(decodeUploadName('보고서.pdf')).toBe('보고서.pdf');
  expect(decodeUploadName('a\xe9.pdf')).toBe('a\xe9.pdf');
});
