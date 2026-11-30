import { mapLimit } from '../utils/concurrency';

describe('mapLimit', () => {
    test('동시 실행 수를 제한하고 입력 순서대로 결과를 돌려준다', async () => {
        let active = 0; let peak = 0;
        const out = await mapLimit([1, 2, 3, 4, 5, 6, 7], 3, async (n) => {
            active++; peak = Math.max(peak, active);
            await new Promise((r) => setTimeout(r, 5));
            active--;
            return n * 2;
        });
        expect(out).toEqual([2, 4, 6, 8, 10, 12, 14]);
        expect(peak).toBeLessThanOrEqual(3);
    });
    test('빈 입력도 처리한다', async () => {
        expect(await mapLimit([], 8, async () => 1)).toEqual([]);
    });
});
