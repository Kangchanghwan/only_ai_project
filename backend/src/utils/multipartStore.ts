/** 멀티파트 업로드 파트 크기 (마지막 파트 제외 고정, 64MiB) */
export const MULTIPART_PART_SIZE = 64 * 1024 * 1024;
/** S3/R2 파트 수 상한 */
export const MAX_PART_COUNT = 10000;
/** 한 번의 sign 요청으로 받을 수 있는 최대 파트 수 */
export const MAX_SIGN_PARTS = 20;
/** 레코드 보관 시간(프론트 resume 24시간 + 여유) */
const RECORD_TTL_MS = 25 * 3600 * 1000;

export interface MultipartRecord {
    roomId: string;
    key: string;
    size: number;
    partSize: number;
    partCount: number;
    /** 일일 한도 예약 키(날짜:HMAC(IP)) */
    ipKey: string;
    createdAt: number;
    /** 서버 재시작 후 클라이언트 size로 복원된 레코드 (일일 한도 예약 없음) */
    recovered?: boolean;
    /** 비밀번호 잠금 업로드(비공개 버킷). size는 암호문 크기 */
    locked?: boolean;
    /** 잠금 업로드의 평문 크기 */
    pt?: number;
}

import { startSweeper, SWEEP_INTERVAL_MS } from './sweeper';

/** 진행 중 레코드 수 상한 (넘으면 가장 오래된 것부터 버린다) */
export const MULTIPART_MAX_RECORDS = 5000;

const records = new Map<string, MultipartRecord>();
/** 룸별 예약 바이트 합 (reservedBytesForRoom이 전체를 훑지 않게) */
const reservedByRoom = new Map<string, number>();

const addReserved = (rec: MultipartRecord): void => {
    reservedByRoom.set(rec.roomId, (reservedByRoom.get(rec.roomId) ?? 0) + rec.size);
};
const subReserved = (rec: MultipartRecord): void => {
    const left = (reservedByRoom.get(rec.roomId) ?? 0) - rec.size;
    if (left > 0) reservedByRoom.set(rec.roomId, left); else reservedByRoom.delete(rec.roomId);
};
const removeRecord = (id: string): void => {
    const rec = records.get(id);
    if (!rec) return;
    records.delete(id);
    subReserved(rec);
};

export const computePartCount = (size: number, partSize: number = MULTIPART_PART_SIZE): number =>
    Math.ceil(size / partSize);

/** partNumber(1-base)의 바이트 길이. 마지막 파트는 나머지 크기 */
export const partLength = (size: number, partSize: number, partNumber: number): number => {
    const count = computePartCount(size, partSize);
    if (partNumber < count) return partSize;
    return size - partSize * (count - 1);
};

export const pruneMultipartRecords = (now: number = Date.now()): void => {
    for (const [id, rec] of records) {
        if (now - rec.createdAt > RECORD_TTL_MS) removeRecord(id);
    }
};
const prune = pruneMultipartRecords;
const sweep = (): void => prune(Date.now());

export const putRecord = (uploadId: string, rec: MultipartRecord): void => {
    startSweeper(sweep, SWEEP_INTERVAL_MS);
    prune(Date.now());
    removeRecord(uploadId);
    while (records.size >= MULTIPART_MAX_RECORDS) {
        const oldest = records.keys().next().value;
        if (oldest === undefined) break;
        removeRecord(oldest);
    }
    records.set(uploadId, rec);
    addReserved(rec);
};
export const getRecord = (uploadId: string): MultipartRecord | undefined => records.get(uploadId);
export const deleteRecord = (uploadId: string): void => {
    removeRecord(uploadId);
};

/** 룸의 진행 중 업로드 예약 바이트 합 */
export const reservedBytesForRoom = (roomId: string): number => {
    return reservedByRoom.get(roomId) ?? 0;
};

/** 룸의 레코드를 모두 제거한다 (룸 정리 시) */
export const deleteRecordsForRoom = (roomId: string): void => {
    if (!reservedByRoom.has(roomId)) return;
    for (const [id, rec] of records) if (rec.roomId === roomId) removeRecord(id);
    reservedByRoom.delete(roomId);
};

export const resetMultipartStore = (): void => { records.clear(); reservedByRoom.clear(); };
export const multipartRecordCount = (): number => records.size;
