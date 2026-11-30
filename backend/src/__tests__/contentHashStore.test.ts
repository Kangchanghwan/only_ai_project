import { recordContentHash, getContentHash, deleteContentHash, deleteContentHashesForRoom, resetContentHashes, CONTENT_HASH_TTL_MS } from '../utils/contentHashStore';

const H1 = 'a'.repeat(64);
const H2 = 'b'.repeat(64);

describe('contentHashStore', () => {
    beforeEach(() => resetContentHashes());

    it('기록·조회·삭제', () => {
        expect(recordContentHash('room-a', 'f.png', H1)).toBe(true);
        expect(getContentHash('room-a', 'f.png')).toBe(H1);
        deleteContentHash('room-a', 'f.png');
        expect(getContentHash('room-a', 'f.png')).toBeUndefined();
    });

    it('잘못된 h 는 무시한다', () => {
        for (const bad of ['', 'A'.repeat(64), 'a'.repeat(63), 'a'.repeat(65), 'g'.repeat(64), 123, null, undefined, {}]) {
            expect(recordContentHash('room-a', 'f', bad)).toBe(false);
        }
        expect(getContentHash('room-a', 'f')).toBeUndefined();
    });

    it('global 방은 무시한다', () => {
        expect(recordContentHash('room-shared', 'f', H1)).toBe(false);
        expect(getContentHash('room-shared', 'f')).toBeUndefined();
    });

    it('24시간이 지나면 만료된다', () => {
        recordContentHash('room-a', 'f', H1, 1000);
        expect(getContentHash('room-a', 'f', 1000 + CONTENT_HASH_TTL_MS)).toBe(H1);
        expect(getContentHash('room-a', 'f', 1000 + CONTENT_HASH_TTL_MS + 1)).toBeUndefined();
    });

    it('룸 정리는 keep 과 다른 룸을 건드리지 않는다', () => {
        recordContentHash('room-a', '1', H1);
        recordContentHash('room-a', '2', H2);
        recordContentHash('room-b', '1', H1);
        deleteContentHashesForRoom('room-a', new Set(['2']));
        expect(getContentHash('room-a', '1')).toBeUndefined();
        expect(getContentHash('room-a', '2')).toBe(H2);
        expect(getContentHash('room-b', '1')).toBe(H1);
    });
});
