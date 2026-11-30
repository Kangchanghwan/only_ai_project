/**
 * 폴더 공유 메타데이터 (서버 메모리). 업로드된 파일이 어느 폴더의 어느 경로에 속하는지 기억한다.
 * - 파일: key = `${roomId}/${fileName}` → { folderId, path }
 * - 폴더: key = `${roomId}/${folderId}` → { root, ownerSocketId, status, updatedAt }
 * 24시간 뒤 만료되며, 파일 삭제/룸 정리 시 제거한다. 서버 재시작 시 사라지는 것이 정상이다:
 * 공유자 탭이 다시 연결되면 folder-register로 폴더를 재등록하고, 그 전까지 프론트는 폴더 표시를 생략한다.
 */
import { invalidateFileList } from './listCache';

export type FolderStatus = 'live' | 'offline';

/** 클라이언트가 업로드 요청에 붙이는 폴더 정보 */
export interface FolderInput {
    id: string;
    /** ip 방: 평문 하위 경로 */
    path?: string[];
    /** 그룹·1:1(prv-) 방: 방 열쇠로 암호화한 경로(서버는 풀 수 없다). path와 둘 중 정확히 하나 */
    ep?: string;
}

/** 파일 목록·알림에 붙는 폴더 정보 */
export interface FolderInfo {
    id: string;
    /** ip 방 */
    path?: string[];
    root?: string;
    /** prv 방: 암호화된 경로·루트(서버는 평문을 모른다) */
    ep?: string;
    er?: string;
    status: FolderStatus;
    owner?: string;
}

interface FileEntry {
    folderId: string;
    path?: string[];
    ep?: string;
    at: number;
}

interface FolderEntry {
    root?: string;
    er?: string;
    ownerSocketId: string;
    status: FolderStatus;
    updatedAt: number;
}

export const FOLDER_TTL_MS = 24 * 60 * 60 * 1000;
const MAX_ENTRIES = 20000;

const files = new Map<string, FileEntry>();
const folders = new Map<string, FolderEntry>();

const keyOf = (roomId: string, name: string) => `${roomId}/${name}`;

/** 가득 차면 만료분을 먼저 비우고, 그래도 가득하면 가장 오래된 것부터 버린다 (Map은 삽입 순서 유지) */
function makeRoom<V>(map: Map<string, V>, sweep: (now: number) => void, now: number): void {
    if (map.size >= MAX_ENTRIES) sweep(now);
    if (map.size >= MAX_ENTRIES) {
        const oldest = map.keys().next().value;
        if (oldest !== undefined) map.delete(oldest);
    }
}

export function recordFolderFile(roomId: string, fileName: string, folder: FolderInput, now: number = Date.now()): void {
    makeRoom(files, sweepExpired, now);
    const key = keyOf(roomId, fileName);
    files.delete(key);
    files.set(key, folder.ep !== undefined
        ? { folderId: folder.id, ep: folder.ep, at: now }
        : { folderId: folder.id, path: [...(folder.path ?? [])], at: now });
    invalidateFileList(roomId);
}

export function getFolderOf(roomId: string, fileName: string, now: number = Date.now()): FolderInfo | undefined {
    const key = keyOf(roomId, fileName);
    const entry = files.get(key);
    if (!entry) return undefined;
    if (now - entry.at > FOLDER_TTL_MS) {
        files.delete(key);
        return undefined;
    }
    const folder = folders.get(keyOf(roomId, entry.folderId));
    // 폴더가 재등록되지 않았으면(서버 재시작 등) 루트 이름을 모르고 공유자도 오프라인으로 본다
    const info: FolderInfo = entry.ep !== undefined
        ? { id: entry.folderId, ep: entry.ep, status: folder?.status ?? 'offline' }
        : { id: entry.folderId, path: entry.path, root: folder?.root ?? '', status: folder?.status ?? 'offline' };
    if (entry.ep !== undefined && folder?.er) info.er = folder.er;
    if (folder) info.owner = folder.ownerSocketId;
    return info;
}

export function removeFolderFile(roomId: string, fileName: string): void {
    files.delete(keyOf(roomId, fileName));
    invalidateFileList(roomId);
}

/** 방의 폴더 기록을 모두 지운다. keep에 든 파일명은 남긴다(잠긴 파일 등) */
export function clearRoomFolders(roomId: string, keep?: Set<string>): void {
    const prefix = `${roomId}/`;
    for (const key of Array.from(files.keys())) {
        if (key.startsWith(prefix) && !keep?.has(key.slice(prefix.length))) files.delete(key);
    }
    for (const key of Array.from(folders.keys())) {
        if (key.startsWith(prefix)) folders.delete(key);
    }
    invalidateFileList(roomId);
}

/** root는 ip 방의 평문 루트 이름, 암호화 루트(er)는 prv 방용 (서버는 풀 수 없다) */
export function registerFolderOwner(roomId: string, folderId: string, root: string | { er: string }, socketId: string, now: number = Date.now()): void {
    makeRoom(folders, sweepExpired, now);
    const key = keyOf(roomId, folderId);
    folders.delete(key);
    folders.set(key, { ...(typeof root === 'string' ? { root } : { er: root.er }), ownerSocketId: socketId, status: 'live', updatedAt: now });
    invalidateFileList(roomId);
}

/** 소켓이 공유자인 폴더를 모두 offline으로 바꾸고, 실제로 바뀐 것만 돌려준다 */
export function markOwnerOffline(socketId: string, now: number = Date.now()): Array<{ roomId: string; folderId: string }> {
    const changed: Array<{ roomId: string; folderId: string }> = [];
    for (const [key, f] of folders) {
        if (f.ownerSocketId !== socketId || f.status === 'offline') continue;
        f.status = 'offline';
        f.updatedAt = now;
        const i = key.indexOf('/');
        changed.push({ roomId: key.slice(0, i), folderId: key.slice(i + 1) });
        invalidateFileList(key.slice(0, i));
    }
    return changed;
}

/** 공유자가 이 폴더 공유를 끝냈을 때(다른 폴더로 바꿈·다른 탭이 가져감). 그 소켓이 주인이고 live였으면 offline으로 바꾸고 true */
export function markFolderOffline(roomId: string, folderId: string, socketId: string, now: number = Date.now()): boolean {
    const f = folders.get(keyOf(roomId, folderId));
    if (!f || f.ownerSocketId !== socketId || f.status === 'offline') return false;
    f.status = 'offline';
    f.updatedAt = now;
    invalidateFileList(roomId);
    return true;
}

/** 폴더를 다시 live로 (공유자가 같은 소켓으로 돌아왔을 때). 바뀌었으면 true */
export function markOwnerLive(roomId: string, folderId: string, socketId: string, now: number = Date.now()): boolean {
    const f = folders.get(keyOf(roomId, folderId));
    if (!f) return false;
    const changed = f.status !== 'live' || f.ownerSocketId !== socketId;
    f.status = 'live';
    f.ownerSocketId = socketId;
    f.updatedAt = now;
    if (changed) invalidateFileList(roomId);
    return changed;
}

export function sweepExpired(now: number = Date.now()): void {
    for (const [key, e] of files) {
        if (now - e.at > FOLDER_TTL_MS) files.delete(key);
    }
    for (const [key, f] of folders) {
        if (now - f.updatedAt > FOLDER_TTL_MS) folders.delete(key);
    }
}

/** 테스트용 */
export function resetFolders(): void {
    files.clear();
    folders.clear();
}

// === 입력 검증 ===

const FOLDER_ID_RE = /^[A-Za-z0-9_-]{6,40}$/;
/** 암호화 메타: b64u(iv).b64u(ct) */
const ENC_META_RE = /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/;
export const isValidEncMeta = (v: unknown): v is string => typeof v === 'string' && v.length >= 20 && v.length <= 2048 && ENC_META_RE.test(v);
const MAX_PATH_DEPTH = 8;
const MAX_SEGMENT_LENGTH = 100;
// eslint-disable-next-line no-control-regex
const FORBIDDEN_SEGMENT_CHARS = /[\/\\\u0000-\u001f\u007f]/;

export type ParsedFolder = { ok: true; folder: FolderInput | undefined } | { ok: false };

/** 폴더 id가 형식에 맞는지 (folder-register 등에서 재사용) */
export const isValidFolderId = (v: unknown): v is string => typeof v === 'string' && FOLDER_ID_RE.test(v);

/**
 * 업로드 요청의 선택 항목 folder를 검증한다. 없으면(undefined/null) { ok: true, folder: undefined }.
 * 잘못되면 { ok: false } → 호출한 쪽이 400 INVALID_FOLDER로 응답한다.
 */
export function parseFolderInput(raw: unknown): ParsedFolder {
    if (raw === undefined || raw === null) return { ok: true, folder: undefined };
    if (typeof raw !== 'object' || Array.isArray(raw)) return { ok: false };
    const { id, path, ep } = raw as { id?: unknown; path?: unknown; ep?: unknown };
    if (!isValidFolderId(id)) return { ok: false };
    if (ep !== undefined) {
        if (path !== undefined || !isValidEncMeta(ep)) return { ok: false };
        return { ok: true, folder: { id, ep } };
    }
    if (!Array.isArray(path) || path.length < 1 || path.length > MAX_PATH_DEPTH) return { ok: false };
    const cleaned: string[] = [];
    for (const seg of path) {
        if (typeof seg !== 'string') return { ok: false };
        if (FORBIDDEN_SEGMENT_CHARS.test(seg)) return { ok: false };
        const t = seg.trim();
        if (t.length < 1 || t.length > MAX_SEGMENT_LENGTH) return { ok: false };
        if (t === '.' || t === '..') return { ok: false };
        cleaned.push(t);
    }
    return { ok: true, folder: { id, path: cleaned } };
}
