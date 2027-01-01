import fs from 'fs';
import path from 'path';
import { EventEmitter } from 'events';
import type { Request, Response } from 'express';
import logger from '../utils/logger';
import { requestLogger } from '../middleware/requestLogger';
import { maskFileName, maskIp, maskKey, maskRoomId, maskUrl } from '../utils/logRedact';

describe('로그에 파일 이름과 온전한 방 ID를 남기지 않는다', () => {
    test('방 ID는 앞부분만', () => {
        expect(maskRoomId('room-1a2b3c4d5e6f')).toBe('room-1a2b…');
        expect(maskRoomId('prv-g-2e1c13279bde')).toBe('prv-g-2e1c…');
        expect(maskRoomId('prv-abcdef012345')).toBe('prv-abcd…');
        expect(maskRoomId('room-shared')).toBe('room-shared');
    });

    test('파일 이름은 확장자만', () => {
        expect(maskFileName('급여 명세 (12월).PDF')).toBe('*.pdf');
        expect(maskFileName('이름만')).toBe('*');
        expect(maskFileName('.env')).toBe('*');
        expect(maskFileName('report.김철수')).toBe('*');
    });

    test('R2 키', () => {
        expect(maskKey('room-1a2b3c4d5e6f/홍길동.hwp')).toBe('room-1a2b…/*.hwp');
        expect(maskKey('thumbs/room-1a2b3c4d5e6f/홍길동.png.jpg')).toBe('thumbs/room-1a2b…/*.jpg');
        expect(maskKey('prv-abcdef012345/0123456789abcdef')).toBe('prv-abcd…/*');
    });

    test('요청 주소: 인코딩된 이름과 쿼리 값도 가린다', () => {
        const url = `/api/r2/files/room-1a2b3c4d5e6f/${encodeURIComponent('홍길동 이력서.pdf')}?token=secret&limit=5`;
        expect(maskUrl(url)).toBe('/api/r2/files/room-1a2b…/*.pdf?token&limit');
        expect(maskUrl('/api/r2/download-url/room-shared/%E0%A4%A.jpg')).toBe('/api/r2/download-url/room-shared/*.jpg');
        expect(maskUrl('/health')).toBe('/health');
    });

    test('requestLogger가 실패 요청을 남길 때 이름과 방 ID가 없다', () => {
        const lines: string[] = [];
        const spies = (['info', 'warn', 'error'] as const).map((k) =>
            jest.spyOn(logger, k).mockImplementation((...a: unknown[]) => { lines.push(a.join(' ')); }));
        const res = Object.assign(new EventEmitter(), { statusCode: 404 });
        const originalUrl = `/api/r2/files/room-1a2b3c4d5e6f/${encodeURIComponent('비밀계약서.docx')}`;
        requestLogger({ method: 'DELETE', originalUrl, ip: '1.1.1.1', socket: {} } as unknown as Request, res as unknown as Response, () => undefined);
        res.emit('finish');
        spies.forEach((s) => s.mockRestore());
        const all = lines.join('\n');
        expect(all).toContain('404');
        expect(all).toContain('*.docx');
        expect(all).not.toContain(encodeURIComponent('비밀계약서'));
        expect(all).not.toContain('1a2b3c4d5e6f');
        expect(all).toContain('IP: 1.1.1.x');
        expect(all).not.toContain('1.1.1.1');
    });

    test('IP는 끝자리를 가린다', () => {
        expect(maskIp('123.45.67.89')).toBe('123.45.67.x');
        expect(maskIp('::ffff:203.0.113.7')).toBe('203.0.113.x');
        expect(maskIp('2001:db8:1234:5678::1')).toBe('2001:db8:1234:x');
        expect(maskIp('2001:db8::1')).toBe('2001:db8:x');
        expect(maskIp('fe80::1%en0')).toBe('fe80:x');
        expect(maskIp('::1')).toBe('x');
        expect(maskIp(undefined)).toBe('x');
        expect(maskIp('not-an-ip')).toBe('x');
    });

    test('소스의 로그 문장에 가리지 않은 이름·키·방 ID를 넣지 않는다', () => {
        const root = path.join(__dirname, '..');
        const walk = (dir: string): string[] => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
            e.name === '__tests__' ? [] : e.isDirectory() ? walk(path.join(dir, e.name)) : e.name.endsWith('.ts') ? [path.join(dir, e.name)] : []);
        // logger.log는 운영에서 꺼져 있다. 운영에서도 나가는 info/warn/error만 본다
        const bad = walk(root).flatMap((file) => fs.readFileSync(file, 'utf8').split('\n')
            .filter((line) => /logger\.(info|warn|error)\(/.test(line)
                && !/maskKey\(`/.test(line)
                && /\$\{(key|fileName|generatedFileName|originalFileName|roomId|u\.Key|req\.(originalUrl|path|url))\}/.test(line))
            .map((line) => `${path.basename(file)}: ${line.trim()}`));
        expect(bad).toEqual([]);
    });
});
