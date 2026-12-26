import { getR2Service, R2Service } from './r2Service';
import { TextQueueStore, QueuedText, TEXT_QUEUE_MAX_TOTAL, readStoredText } from '../utils/textQueue';
import { sealText, openText, isSealedText } from '../utils/textQueueSeal';
import logger from '../utils/logger';

/** 대기열 객체 프리픽스. 잠금 파일(`<roomId>/<id>`)과 겹치지 않는다 */
export const TEXT_QUEUE_PREFIX = '_texts/';

export const textQueueKey = (roomId: string, textId: string): string => `${TEXT_QUEUE_PREFIX}${roomId}/${textId}.json`;

/** 잠금(비공개) 버킷이 설정돼 있을 때만 R2 서비스. 공개 버킷에는 절대 쓰지 않는다 */
const lockedR2 = (): R2Service | null => {
    try {
        const r2 = getR2Service();
        return r2.isLockedEnabled() ? r2 : null;
    } catch {
        return null; // R2 환경 변수 없음 (테스트·로컬): 메모리만 쓴다
    }
};

/**
 * 텍스트 대기열의 R2 저장소: 비공개 버킷 `_texts/<roomId>/<textId>.json`.
 * 공개 도메인이 없고 1일 수명 주기가 걸린 버킷이라, 정리가 실패해도 하루 안에 사라진다.
 * 항목 전체를 서버 키로 봉인해 쓴다(textQueueSeal): 저장소에는 본문도 보낸 사람도 평문으로 남지 않는다.
 * 잠금 버킷이 없으면 아무것도 하지 않는다(재시작 시 대기열이 비는 것만 다르다).
 */
export const r2TextQueueStore: TextQueueStore = {
    async put(entry: QueuedText) {
        const key = textQueueKey(entry.roomId, entry.textId);
        await lockedR2()?.putLockedJson(key, sealText(key, entry));
    },
    async remove(roomId: string, textIds: string[]) {
        await lockedR2()?.deleteLockedKeys(textIds.map((id) => textQueueKey(roomId, id)));
    },
    async loadAll() {
        const r2 = lockedR2();
        if (!r2) return [];
        const keys = (await r2.listLockedKeys(TEXT_QUEUE_PREFIX)).slice(0, TEXT_QUEUE_MAX_TOTAL * 2);
        const out: unknown[] = [];
        let unreadable = 0;
        const brokenPlain: string[] = [];
        for (const key of keys) {
            const value = await r2.getLockedJson(key).catch(() => null);
            if (!value) continue;
            if (isSealedText(value)) {
                const opened = openText(key, value);
                if (opened) out.push(opened);
                else unreadable += 1;
                continue;
            }
            // 봉인하기 전 버전이 평문으로 남긴 보관본: 읽은 김에 같은 자리에 봉인해 다시 쓴다
            const legacy = readStoredText(value);
            if (!legacy || textQueueKey(legacy.roomId, legacy.textId) !== key) {
                brokenPlain.push(key); // 쓸 수 없는 평문은 남겨 두지 않는다
                continue;
            }
            out.push(legacy);
            if (legacy.expiresAt > Date.now()) {
                await r2.putLockedJson(key, sealText(key, legacy)).catch(() => logger.error('[TextQueue] 옛 보관본 봉인 실패'));
            }
        }
        if (brokenPlain.length > 0) await r2.deleteLockedKeys(brokenPlain).catch(() => undefined);
        if (unreadable > 0) logger.error(`[TextQueue] 열 수 없는 보관본 ${unreadable}개 (서버 비밀값이 바뀌었을 수 있음)`);
        return out;
    },
};
