import { ExtendedSocket, InitialListsAnnouncement } from '../types';
import { TextQueue, toPublicText } from '../utils/textQueue';
import { buildFileList } from '../services/fileList';
import logger from '../utils/logger';

/**
 * 접속 직후의 첫 목록 보내기 (왕복 줄이기).
 *
 * 예전에는 클라이언트가 registered로 룸 토큰을 받은 뒤 목록을 REST로 다시 요청했다. 서버에서 먼 나라는 이 왕복만큼 늦게 보였다.
 * auth.lists를 보낸 클라이언트에게는 registered에 "곧 보낼 목록"을 예고하고 바로 이어서 'initial-lists'로 보낸다.
 * 예고하지 않은 목록, 오지 않은 목록은 클라이언트가 기존 REST로 받는다 (구버전 클라이언트·CLI는 아무것도 받지 않는다).
 *
 * - 방 입장(registered)은 목록을 기다리지 않는다. 텍스트는 메모리에서 바로, 파일은 R2 조회가 끝나는 대로 따로 보낸다.
 * - 목록은 registered 뒤에 만든다. 그 뒤의 추가·삭제는 소켓 메시지로 가고 클라이언트가 목록 위에 덧씌운다.
 * - ack를 붙여 보낸다: ack가 있는 패킷은 connectionStateRecovery가 저장하지 않으므로 끊겼다 복구될 때 옛 목록이 다시 가지 않는다.
 *   (volatile은 registered 직후처럼 전송 중이면 패킷을 버려서 쓸 수 없다)
 * - 폴링 전송은 여러 패킷이 한 번에 처리돼 순서 보장이 약하므로 웹소켓일 때만 보낸다.
 */

/** 프론트 FILE_PAGE_SIZE와 같다. 클라이언트가 정하게 하지 않는다 (캐시 키를 하나로 유지) */
export const INITIAL_FILES_LIMIT = 50;
/** 첫 텍스트 목록 합계 상한. 넘는 방은 예고하지 않는다 (뒤따르는 소켓 메시지를 막지 않게) */
export const INITIAL_TEXTS_MAX_BYTES = 64 * 1024;
/** 동시에 진행하는 첫 파일 목록 조회 수. 넘으면 예고하지 않아 요청 제한이 걸린 REST로 간다 */
export const INITIAL_FILES_MAX_INFLIGHT = 20;

let filesInFlight = 0;

export interface InitialListsPlan {
    /** registered에 싣는 예고 */
    announcement: InitialListsAnnouncement;
    /** registered를 보낸 직후 부른다 */
    send: () => void;
}

const noop = () => { /* ack는 복구 저장을 피하려고만 붙인다 */ };

/** auth.lists 요청을 읽어 보낼 목록을 정한다. 요청하지 않았거나 보낼 것이 없으면 null */
export const planInitialLists = (
    socket: ExtendedSocket,
    rooms: { globalRoomId: string; ipRoomId: string },
    textQueue: TextQueue
): InitialListsPlan | null => {
    const want = (socket.handshake.auth as Record<string, unknown> | undefined)?.lists as { files?: unknown } | undefined;
    if (!want || typeof want !== 'object') return null;
    if (socket.conn?.transport?.name !== 'websocket') return null;

    const texts: Record<string, unknown[]> = {};
    let bytes = 0;
    for (const roomId of [rooms.ipRoomId, rooms.globalRoomId]) {
        const list = textQueue.list(roomId).map(toPublicText);
        const size = Buffer.byteLength(JSON.stringify(list));
        if (bytes + size > INITIAL_TEXTS_MAX_BYTES) continue;
        bytes += size;
        texts[roomId] = list;
    }

    const wanted = want.files === 'ip' ? rooms.ipRoomId : want.files === 'global' ? rooms.globalRoomId : null;
    const filesRoomId = wanted && filesInFlight < INITIAL_FILES_MAX_INFLIGHT ? wanted : null;
    const textRoomIds = Object.keys(texts);
    if (textRoomIds.length === 0 && !filesRoomId) return null;

    return {
        announcement: {
            texts: textRoomIds,
            ...(filesRoomId ? { files: { roomId: filesRoomId, limit: INITIAL_FILES_LIMIT } } : {}),
        },
        send: () => {
            if (textRoomIds.length > 0) socket.emit('initial-lists', { texts }, noop);
            if (!filesRoomId) return;
            filesInFlight++;
            buildFileList(filesRoomId, INITIAL_FILES_LIMIT)
                .then((body) => { if (socket.connected) socket.emit('initial-lists', { files: { roomId: filesRoomId, body } }, noop); })
                .catch((error) => {
                    logger.error('[conn] 첫 파일 목록 조회 오류:', error instanceof Error ? error.message : error);
                    // 바로 REST로 넘어가게 알린다
                    if (socket.connected) socket.emit('initial-lists', { files: { roomId: filesRoomId, body: null } }, noop);
                })
                .finally(() => { filesInFlight--; });
        },
    };
};
