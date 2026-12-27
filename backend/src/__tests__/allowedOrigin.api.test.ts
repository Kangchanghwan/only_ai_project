import http from 'http';
import { AddressInfo } from 'net';
import WebSocket from 'ws';
import { httpServer } from '../server';

/**
 * 외부 사이트가 방문자의 브라우저로 우리 서버에 붙는 것을 막는다 (cross-site WebSocket hijacking).
 * 같은 네트워크 방은 접속 IP로 정하므로, 출처를 보지 않으면 악성 사이트가 방문자 네트워크 방의 입장권을 받아 갔다.
 */
describe('접속 출처 검사', () => {
    const saved = process.env.ALLOWED_ORIGINS;
    let port: number;

    beforeAll((done) => {
        process.env.ALLOWED_ORIGINS = 'https://www.clipboardapp.org';
        httpServer.listen(0, () => {
            port = (httpServer.address() as AddressInfo).port;
            done();
        });
    });
    afterAll((done) => {
        if (saved === undefined) delete process.env.ALLOWED_ORIGINS; else process.env.ALLOWED_ORIGINS = saved;
        httpServer.close(() => done());
    });

    const headersOf = (origin?: string): Record<string, string> => (origin === undefined ? {} : { Origin: origin });

    /** 웹소켓으로 붙어 registered(방 입장권)까지 받는지 */
    const viaWebSocket = (origin?: string): Promise<'registered' | 'refused'> =>
        new Promise((resolve) => {
            const ws = new WebSocket(`ws://127.0.0.1:${port}/socket.io/?EIO=4&transport=websocket`, { headers: headersOf(origin) });
            const end = (r: 'registered' | 'refused') => { ws.removeAllListeners(); ws.on('error', () => undefined); ws.terminate(); resolve(r); };
            ws.on('message', (raw) => {
                const m = raw.toString();
                if (m.startsWith('0')) ws.send('40{}');
                else if (m.startsWith('42["registered"')) end('registered');
            });
            ws.on('unexpected-response', () => end('refused'));
            ws.on('error', () => end('refused'));
            ws.on('close', () => end('refused'));
        });

    const request = (method: string, path: string, headers: Record<string, string>, body?: string) =>
        new Promise<{ status: number; headers: http.IncomingHttpHeaders; body: string }>((resolve, reject) => {
            const req = http.request({ host: '127.0.0.1', port, method, path, headers }, (res) => {
                let text = '';
                res.on('data', (c) => { text += c; });
                res.on('end', () => resolve({ status: res.statusCode ?? 0, headers: res.headers, body: text }));
            });
            req.on('error', reject);
            req.end(body);
        });
    const viaPolling = (origin?: string) => request('GET', '/socket.io/?EIO=4&transport=polling', headersOf(origin));

    const ALLOWED = [
        'https://www.clipboardapp.org',
        'https://clipboardapp.org',
        'https://office.clipboardapp.org',
        'https://hwp.clipboardapp.org',
        'https://media.clipboardapp.org',
        'https://print.clipboardapp.org', // 앞으로 만들 서브도메인도 설정 없이 붙는다
    ];
    const REFUSED = [
        'https://evil.example',
        'https://clipboardapp.org.evil.example',
        'https://evilclipboardapp.org',
        'https://evil.example/.clipboardapp.org',
        'https://www.clipboardapp.org@evil.example',
        'http://office.clipboardapp.org', // 암호화되지 않은 페이지는 중간에서 바꿀 수 있다
        'https://office.clipboardapp.org:8443',
        'http://localhost:5173',
        'null',
        '',
    ];

    test.each(ALLOWED)('허용: %s', async (origin) => {
        expect(await viaWebSocket(origin)).toBe('registered');
        const r = await viaPolling(origin);
        expect(r.status).toBe(200);
        expect(r.headers['access-control-allow-origin']).toBe(origin);
    });

    test('출처가 없는 접속(터미널 클라이언트·단축어)은 허용한다', async () => {
        expect(await viaWebSocket()).toBe('registered');
        expect((await viaPolling()).status).toBe(200);
    });

    test.each(REFUSED)('거절: %j', async (origin) => {
        expect(await viaWebSocket(origin)).toBe('refused');
        const r = await viaPolling(origin);
        expect(r.status).toBe(403);
        expect(r.body).not.toContain('sid');
        expect(r.headers['access-control-allow-origin']).toBeUndefined();
    });

    describe('빠른 보내기', () => {
        const send = (origin?: string) => request('POST', '/api/quick-send', {
            ...headersOf(origin), 'Content-Type': 'multipart/form-data; boundary=b',
        }, '--b\r\nContent-Disposition: form-data; name="text"\r\n\r\nhello\r\n--b--\r\n');

        test('외부 사이트가 보낸 것은 403으로 막는다', async () => {
            const r = await send('https://evil.example');
            expect(r.status).toBe(403);
            expect(JSON.parse(r.body)).toMatchObject({ ok: false, code: 'BAD_ORIGIN' });
        });
        test('단축어(출처 없음)와 우리 사이트는 그대로 된다', async () => {
            expect((await send()).status).toBe(200);
            expect((await send('https://www.clipboardapp.org')).status).toBe(200);
        });
    });
});
