import type { Server as HttpServer } from 'http';
import type { Socket } from 'net';
import logger from './logger';

/** 이 시간까지 안 끝난 연결은 끊는다 */
const FORCE_CLOSE_MS = 5_000;
/** 그래도 못 끝내면 종료한다. docker가 SIGKILL을 보내는 10초보다 짧아야 로그가 남는다 */
const GIVE_UP_MS = 9_000;

interface ShutdownOptions {
    httpServer: HttpServer;
    io: { close: () => Promise<void> };
    /** 종료를 시작할 때 한 번 부른다 */
    onStart?: () => void;
    exit?: (code: number) => void;
    forceCloseMs?: number;
    giveUpMs?: number;
}

/**
 * 서버 종료 함수를 만든다. httpServer가 연결을 받기 전에 불러야 한다.
 *
 * 절전 중인 폰처럼 응답 없는 웹소켓은 ws가 최대 30초 기다린다. 그동안 httpServer.close가 끝나지 않아
 * 재시작할 때마다 강제 종료될 수 있었다. 그래서 소켓을 직접 추적해 남은 것을 끊는다
 * (httpServer.closeAllConnections는 웹소켓으로 바뀐 연결을 끊지 않는다).
 */
export const createShutdown = ({
    httpServer,
    io,
    onStart,
    exit = (code) => process.exit(code),
    forceCloseMs = FORCE_CLOSE_MS,
    giveUpMs = GIVE_UP_MS,
}: ShutdownOptions): ((reason: string, code?: number) => void) => {
    const sockets = new Set<Socket>();
    httpServer.on('connection', (socket: Socket) => {
        sockets.add(socket);
        socket.once('close', () => sockets.delete(socket));
    });

    let started = false;
    let exitCode = 0;

    return (reason, code = 0) => {
        // 종료 중에 예외가 나면 실패로 끝낸다
        exitCode = Math.max(exitCode, code);
        if (started) return;
        started = true;
        logger.info(`${reason}: 서버 종료 시작 (연결 ${sockets.size}개)`);
        onStart?.();

        const forceTimer = setTimeout(() => {
            logger.info(`응답 없는 연결 ${sockets.size}개를 끊는다`);
            sockets.forEach((socket) => socket.destroy());
        }, forceCloseMs);
        const giveUpTimer = setTimeout(() => {
            logger.error(`타임아웃으로 강제 종료 (남은 연결 ${sockets.size}개)`);
            exit(1);
        }, giveUpMs);

        httpServer.close(() => {
            clearTimeout(forceTimer);
            clearTimeout(giveUpTimer);
            logger.info('서버 종료 완료');
            exit(exitCode);
        });
        io.close().catch((error) => logger.error('Socket.IO 종료 실패:', error));
    };
};
