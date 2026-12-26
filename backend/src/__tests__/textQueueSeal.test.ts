import { sealText, openText, isSealedText } from '../utils/textQueueSeal';
import { TextQueue, TEXT_QUEUE_IP_MAX_TTL_MS } from '../utils/textQueue';

const objects = new Map<string, unknown>();
let lockedEnabled = true;
jest.mock('../services/r2Service', () => ({
    getR2Service: () => ({
        isLockedEnabled: () => lockedEnabled,
        putLockedJson: async (key: string, value: unknown) => { objects.set(key, JSON.parse(JSON.stringify(value))); },
        getLockedJson: async (key: string) => objects.get(key) ?? null,
        listLockedKeys: async (prefix: string) => [...objects.keys()].filter((k) => k.startsWith(prefix)),
        deleteLockedKeys: async (keys: string[]) => { keys.forEach((k) => objects.delete(k)); },
    }),
}));
import { r2TextQueueStore } from '../services/textQueueStore';

const ROOM = 'room-abc123';
const SECRET_TEXT = '오늘 인증번호는 482913 입니다';
const settle = () => new Promise((r) => setTimeout(r, 20));
const raw = () => JSON.stringify([...objects.values()]);
const share = (q: TextQueue, textId = 'a1', content = SECRET_TEXT) =>
    q.offer({ type: 'text-shared', textId, content, timestamp: 1 }, ROOM, { socketId: 's1', deviceLabel: 'galaxy', browser: 'Chrome' } as never);

describe('텍스트 보관본 봉인', () => {
    beforeEach(() => { objects.clear(); lockedEnabled = true; });

    test('저장소에는 본문도 보낸 사람도 평문으로 남지 않는다', async () => {
        const q = new TextQueue({ store: r2TextQueueStore });
        expect(share(q).stored).toBe(true);
        await settle();
        expect(objects.size).toBe(1);
        expect(raw()).not.toContain('482913');
        expect(raw()).not.toContain('galaxy');
        expect(raw()).not.toContain('content');
        expect(isSealedText([...objects.values()][0])).toBe(true);
    });

    test('서버가 다시 켜진 뒤 늦게 들어온 기기도 그대로 받는다', async () => {
        share(new TextQueue({ store: r2TextQueueStore }));
        await settle();
        const next = new TextQueue({ store: r2TextQueueStore });
        expect(await next.hydrate()).toBe(1);
        expect(next.list(ROOM)[0].content).toBe(SECRET_TEXT);
        expect(next.list(ROOM)[0].sender?.deviceLabel).toBe('galaxy');
    });

    test('봉인 전 버전이 남긴 평문은 읽으면서 봉인해 다시 쓴다', async () => {
        const key = `_texts/${ROOM}/old1.json`;
        objects.set(key, { roomId: ROOM, textId: 'old1', timestamp: 1, expiresAt: Date.now() + 60_000, content: SECRET_TEXT });
        const q = new TextQueue({ store: r2TextQueueStore });
        expect(await q.hydrate()).toBe(1);
        expect(q.list(ROOM)[0].content).toBe(SECRET_TEXT);
        expect(raw()).not.toContain('482913');
        expect(isSealedText(objects.get(key))).toBe(true);
    });

    test('쓸 수 없는 평문 보관본은 지운다', async () => {
        objects.set(`_texts/${ROOM}/bad.json`, { roomId: ROOM, textId: 'other', timestamp: 1, expiresAt: Date.now() + 60_000, content: SECRET_TEXT });
        objects.set(`_texts/${ROOM}/bad2.json`, { content: SECRET_TEXT });
        expect(await new TextQueue({ store: r2TextQueueStore }).hydrate()).toBe(0);
        expect(objects.size).toBe(0);
    });

    test('봉인된 보관본도 만료되면 저장소에서 지워진다', async () => {
        share(new TextQueue({ store: r2TextQueueStore }));
        await settle();
        const later = new TextQueue({ store: r2TextQueueStore, now: () => Date.now() + TEXT_QUEUE_IP_MAX_TTL_MS + 1000 });
        expect(await later.hydrate()).toBe(0);
        await settle();
        expect(objects.size).toBe(0);
    });

    test('비밀값이 다르거나, 다른 방 자리로 옮겼거나, 내용이 바뀌면 열리지 않는다', () => {
        const s = sealText('_texts/r1/a.json', { x: 1 }, 'secret-1');
        expect(openText('_texts/r1/a.json', s, 'secret-1')).toEqual({ x: 1 });
        expect(openText('_texts/r1/a.json', s, 'secret-2')).toBeNull();
        expect(openText('_texts/r2/a.json', s, 'secret-1')).toBeNull();
        const flipped = Buffer.from(s.ct, 'base64url');
        flipped[0] ^= 1;
        expect(openText('_texts/r1/a.json', { ...s, ct: flipped.toString('base64url') }, 'secret-1')).toBeNull();
        expect(openText('_texts/r1/a.json', { ...s, ct: '' }, 'secret-1')).toBeNull();
    });

    test('같은 내용도 봉인할 때마다 다르다', () => {
        expect(sealText('k', { x: 1 }, 's').ct).not.toBe(sealText('k', { x: 1 }, 's').ct);
    });

    test('못 여는 보관본이 섞여 있어도 나머지는 읽는다', async () => {
        share(new TextQueue({ store: r2TextQueueStore }));
        await settle();
        objects.set(`_texts/${ROOM}/bad.json`, sealText(`_texts/${ROOM}/bad.json`, { roomId: ROOM }, 'other-secret'));
        expect(await new TextQueue({ store: r2TextQueueStore }).hydrate()).toBe(1);
    });
});
