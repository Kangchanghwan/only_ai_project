import { Server } from 'socket.io';
import { ExtendedSocket } from '../types';
import { RoomManager } from '../managers/RoomManager';
import { getUploader, toSender, Sender } from '../utils/uploaderStore';
import { hasPrivateRoomPrefix } from '../utils/privateRoom';
import type { DeviceInfo } from '../utils/deviceInfo';
import { TokenBucket } from '../utils/tokenBucket';

/** 한 번에 알릴 수 있는 파일 수 (ZIP으로 여러 개를 받을 때) */
export const RECEIVED_MAX_FILES = 200;
const MAX_NAME_LENGTH = 512;
/** 소켓당 속도 제한: 버스트 30건, 이후 초당 1건 */
export const RECEIVED_BUCKET_CAPACITY = 30;
export const RECEIVED_REFILL_PER_SEC = 1;

const sameIdentity = (a: Sender['identity'], b: Sender['identity']): boolean =>
    !!a && !!b && a.adj === b.adj && a.animal === b.animal && a.suffix === b.suffix;

/**
 * 올린 뒤 다시 연결했으면 소켓 ID가 바뀌었으므로 이름표·기기·브라우저가 모두 같은 기기를 찾는다.
 * 비공개 방에서는 이름표가 겹칠 수 있어, 딱 하나일 때만 그 기기로 본다.
 */
const findReconnected = (devices: DeviceInfo[], uploader: Sender): DeviceInfo | undefined => {
    const same = devices.filter((d) => sameIdentity(d.identity, uploader.identity) && d.deviceLabel === uploader.deviceLabel && d.browser === uploader.browser);
    return same.length === 1 ? same[0] : undefined;
};

/**
 * "받음" 알림: 받는 기기가 파일을 받기 시작하면 그 파일을 보낸 기기 하나에만 전한다.
 *
 * - 아무것도 저장하지 않는다. 보낸 기기가 지금 방에 없으면 버린다.
 * - 방 전체에 알리지 않는다: 누가 무엇을 받았는지는 보낸 사람만 본다.
 * - 전체 공유 방은 다루지 않는다 (모르는 사람끼리라 받은 기기를 알릴 이유가 없다).
 * - 보낸 기기는 서버가 적어 둔 업로더 기록으로만 찾는다 (클라이언트가 받는 쪽을 고를 수 없다).
 */
export const setupReceivedHandler = (socket: ExtendedSocket, io: Server, roomManager: RoomManager): void => {
    const bucket = new TokenBucket(RECEIVED_BUCKET_CAPACITY, RECEIVED_REFILL_PER_SEC);

    socket.on('file-received', (payload: unknown) => {
        const p = (payload && typeof payload === 'object' ? payload : {}) as { roomId?: unknown; fileNames?: unknown };
        const roomId = p.roomId;
        if (typeof roomId !== 'string' || !Array.isArray(p.fileNames) || p.fileNames.length > RECEIVED_MAX_FILES) return;
        if (roomId !== socket.ipRoomId && !hasPrivateRoomPrefix(roomId)) return;
        if (!socket.rooms.has(roomId) || !bucket.tryConsume()) return;
        const me = roomManager.getUser(roomId, socket.id);
        if (!me) return;

        const byTarget = new Map<string, string[]>();
        for (const name of new Set(p.fileNames)) {
            if (typeof name !== 'string' || !name || name.length > MAX_NAME_LENGTH) continue;
            const uploader = getUploader(roomId, name);
            // 내가 올린 파일을 내가(또는 같은 이름표를 쓰는 내 다른 탭이) 받은 것은 알리지 않는다
            if (!uploader || uploader.socketId === socket.id || sameIdentity(uploader.identity, me.identity)) continue;
            const target = roomManager.getUser(roomId, uploader.socketId) ?? findReconnected(roomManager.getRoomUsers(roomId), uploader);
            if (!target) continue;
            byTarget.set(target.socketId, [...(byTarget.get(target.socketId) ?? []), name]);
        }

        const from = toSender(me);
        for (const [socketId, fileNames] of byTarget) {
            io.to(socketId).emit('file-received', { roomId, fileNames, from });
        }
    });
};
