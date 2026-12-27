import http, { createServer, Server as HttpServer } from 'http';
import net, { AddressInfo } from 'net';
import { Server } from 'socket.io';
import WebSocket from 'ws';
import { createShutdown } from '../utils/shutdown';

const FORCE_MS = 200;
const GIVE_UP_MS = 1500;

describe('서버 종료', () => {
    let httpServer: HttpServer;
    let io: Server;
    let port: number;
    let onStart: jest.Mock;
    let shutdown: (reason: string, code?: number) => void;
    let exited: Promise<{ code: number; ms: number }>;
    let exit: jest.Mock;
    const cleanups: Array<() => void> = [];

    beforeEach((done) => {
        httpServer = createServer((req, res) => { req.resume(); req.on('end', () => res.end('ok')); });
        io = new Server(httpServer);
        onStart = jest.fn();
        const from = Date.now();
        exited = new Promise((resolve) => { exit = jest.fn((code: number) => resolve({ code, ms: Date.now() - from })); });
        shutdown = createShutdown({ httpServer, io, onStart, exit, forceCloseMs: FORCE_MS, giveUpMs: GIVE_UP_MS });
        httpServer.listen(0, () => { port = (httpServer.address() as AddressInfo).port; done(); });
    });
    afterEach(() => { cleanups.splice(0).forEach((fn) => fn()); });

    const connect = () => new Promise<WebSocket>((resolve) => {
        const ws = new WebSocket(`ws://127.0.0.1:${port}/socket.io/?EIO=4&transport=websocket`);
        ws.on('error', () => undefined);
        cleanups.push(() => ws.terminate());
        ws.on('message', (raw) => {
            if (raw.toString().startsWith('0')) ws.send('40');
            else if (raw.toString().startsWith('40')) resolve(ws);
        });
    });

    test('연결이 없으면 바로 0으로 끝난다', async () => {
        shutdown('SIGTERM');
        const { code, ms } = await exited;
        expect(code).toBe(0);
        expect(ms).toBeLessThan(FORCE_MS);
    });

    test('응답하는 웹소켓은 기다리지 않고 닫힌다', async () => {
        await connect();
        const at = Date.now();
        shutdown('SIGTERM');
        expect((await exited).code).toBe(0);
        expect(Date.now() - at).toBeLessThan(FORCE_MS);
    });

    test('종료 프레임에 응답하지 않는 웹소켓이 있어도 0으로 끝난다', async () => {
        const ws = await connect();
        (ws as unknown as { _socket: net.Socket })._socket.pause(); // 절전 중인 폰
        const at = Date.now();
        shutdown('SIGTERM');
        expect((await exited).code).toBe(0);
        expect(Date.now() - at).toBeGreaterThanOrEqual(FORCE_MS - 20);
        expect(Date.now() - at).toBeLessThan(GIVE_UP_MS);
    });

    test('본문을 다 보내지 않은 요청이 있어도 0으로 끝난다', async () => {
        const arrived = new Promise<void>((resolve) => httpServer.once('request', () => resolve()));
        const req = http.request({ host: '127.0.0.1', port, method: 'PUT', headers: { 'Content-Length': '1000' } });
        req.on('error', () => undefined);
        cleanups.push(() => req.destroy());
        req.write('x');
        await arrived;
        shutdown('SIGTERM');
        expect((await exited).code).toBe(0);
    });

    test('제한 시간 안에 끝나는 요청은 응답을 받는다', async () => {
        const arrived = new Promise<void>((resolve) => httpServer.once('request', () => resolve()));
        const status = new Promise<number | undefined>((resolve, reject) => {
            const req = http.request({ host: '127.0.0.1', port, method: 'PUT', headers: { 'Content-Length': '2' } }, (res) => {
                res.resume();
                resolve(res.statusCode);
            });
            req.on('error', reject);
            req.write('x');
            void arrived.then(() => { shutdown('SIGTERM'); setTimeout(() => req.end('y'), FORCE_MS / 4); });
        });
        expect(await status).toBe(200);
        expect((await exited).code).toBe(0);
    });

    test('신호가 두 번 와도 한 번만 종료하고, 종료 중 예외는 1로 끝난다', async () => {
        shutdown('SIGTERM');
        shutdown('SIGTERM');
        shutdown('UNCAUGHT_EXCEPTION', 1);
        expect((await exited).code).toBe(1);
        expect(onStart).toHaveBeenCalledTimes(1);
        await new Promise((resolve) => setTimeout(resolve, FORCE_MS * 2));
        expect(exit).toHaveBeenCalledTimes(1);
    });
});
