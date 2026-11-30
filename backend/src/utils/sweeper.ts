/** 일정 주기로 fn을 실행하는 타이머. unref되어 프로세스 종료를 막지 않는다. 같은 fn은 한 번만 등록 */
const started = new WeakSet<() => void>();
export const startSweeper = (fn: () => void, intervalMs: number): void => {
    if (started.has(fn)) return;
    started.add(fn);
    const t = setInterval(fn, intervalMs);
    t.unref?.();
};
export const SWEEP_INTERVAL_MS = 10 * 60 * 1000;
