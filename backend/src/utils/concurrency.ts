/** 기본 동시 실행 수 (R2 재기록·복원처럼 외부 I/O를 병렬로 묶을 때) */
export const DEFAULT_CONCURRENCY = 8;

/**
 * items를 최대 limit개씩 동시에 처리한다. 결과는 입력 순서를 유지한다.
 * fn이 던지면 그 항목 결과는 rejected가 아닌 호출자가 처리하도록 그대로 전파되므로,
 * 개별 실패를 허용하려면 fn 안에서 catch한다.
 */
export const mapLimit = async <T, R>(items: readonly T[], limit: number, fn: (item: T, index: number) => Promise<R>): Promise<R[]> => {
    const results = new Array<R>(items.length);
    let next = 0;
    const worker = async (): Promise<void> => {
        while (true) {
            const i = next++;
            if (i >= items.length) return;
            results[i] = await fn(items[i], i);
        }
    };
    const workers = Array.from({ length: Math.max(1, Math.min(limit, items.length)) }, worker);
    await Promise.all(workers);
    return results;
};
