import {
    recordFolderFile, getFolderOf, removeFolderFile, clearRoomFolders, registerFolderOwner,
    markOwnerOffline, markOwnerLive, resetFolders, parseFolderInput, FOLDER_TTL_MS,
} from '../utils/folderStore';

describe('folderStore', () => {
    beforeEach(() => resetFolders());

    test('기록한 파일은 폴더 정보와 함께 조회된다', () => {
        registerFolderOwner('room-a', 'folder01', 'docs', 'sock1');
        recordFolderFile('room-a', 'a.txt', { id: 'folder01', path: ['docs', 'sub'] });
        expect(getFolderOf('room-a', 'a.txt')).toEqual({ id: 'folder01', path: ['docs', 'sub'], root: 'docs', status: 'live', owner: 'sock1' });
        expect(getFolderOf('room-a', 'none.txt')).toBeUndefined();
        expect(getFolderOf('room-b', 'a.txt')).toBeUndefined();
    });

    test('폴더가 등록되지 않았으면 offline으로 보인다 (서버 재시작 직후)', () => {
        recordFolderFile('room-a', 'a.txt', { id: 'folder01', path: ['x'] });
        expect(getFolderOf('room-a', 'a.txt')).toMatchObject({ status: 'offline', root: '' });
    });

    test('24시간이 지나면 만료된다', () => {
        const t0 = 1_000_000;
        recordFolderFile('room-a', 'a.txt', { id: 'folder01', path: ['x'] }, t0);
        expect(getFolderOf('room-a', 'a.txt', t0 + FOLDER_TTL_MS - 1)).toBeDefined();
        expect(getFolderOf('room-a', 'a.txt', t0 + FOLDER_TTL_MS + 1)).toBeUndefined();
    });

    test('파일 삭제와 방 정리', () => {
        registerFolderOwner('room-a', 'folder01', 'docs', 's1');
        recordFolderFile('room-a', 'a.txt', { id: 'folder01', path: ['x'] });
        recordFolderFile('room-a', 'b.txt', { id: 'folder01', path: ['x'] });
        recordFolderFile('room-b', 'c.txt', { id: 'folder01', path: ['x'] });
        removeFolderFile('room-a', 'a.txt');
        expect(getFolderOf('room-a', 'a.txt')).toBeUndefined();
        expect(getFolderOf('room-a', 'b.txt')).toBeDefined();
        clearRoomFolders('room-a');
        expect(getFolderOf('room-a', 'b.txt')).toBeUndefined();
        expect(getFolderOf('room-b', 'c.txt')).toBeDefined();
        // 폴더 등록도 지워졌다
        recordFolderFile('room-a', 'd.txt', { id: 'folder01', path: ['x'] });
        expect(getFolderOf('room-a', 'd.txt')?.status).toBe('offline');
    });

    test('공유자 소켓이 끊기면 offline, 다시 live로 돌릴 수 있다', () => {
        registerFolderOwner('room-a', 'folder01', 'docs', 's1');
        registerFolderOwner('room-b', 'folder02', 'pics', 's1');
        registerFolderOwner('room-a', 'folder03', 'other', 's2');
        recordFolderFile('room-a', 'a.txt', { id: 'folder01', path: ['x'] });
        const changed = markOwnerOffline('s1');
        expect(changed).toEqual(expect.arrayContaining([{ roomId: 'room-a', folderId: 'folder01' }, { roomId: 'room-b', folderId: 'folder02' }]));
        expect(changed).toHaveLength(2);
        expect(getFolderOf('room-a', 'a.txt')?.status).toBe('offline');
        expect(markOwnerOffline('s1')).toEqual([]);
        expect(markOwnerLive('room-a', 'folder01', 's3')).toBe(true);
        expect(getFolderOf('room-a', 'a.txt')).toMatchObject({ status: 'live', owner: 's3' });
        expect(markOwnerLive('room-a', 'nope1234', 's3')).toBe(false);
    });
});

describe('parseFolderInput', () => {
    test('없으면 통과, 정상 입력은 trim', () => {
        expect(parseFolderInput(undefined)).toEqual({ ok: true, folder: undefined });
        expect(parseFolderInput({ id: 'abc_123-XY', path: [' a ', 'b'] })).toEqual({ ok: true, folder: { id: 'abc_123-XY', path: ['a', 'b'] } });
    });

    test.each([
        ['문자열', 'x'],
        ['배열', []],
        ['id 짧음', { id: 'abc', path: ['a'] }],
        ['id 문자', { id: 'abc def!', path: ['a'] }],
        ['path 없음', { id: 'abcdef' }],
        ['path 빈 배열', { id: 'abcdef', path: [] }],
        ['path 9단계', { id: 'abcdef', path: Array(9).fill('a') }],
        ['빈 조각', { id: 'abcdef', path: ['  '] }],
        ['101자', { id: 'abcdef', path: ['a'.repeat(101)] }],
        ['슬래시', { id: 'abcdef', path: ['a/b'] }],
        ['역슬래시', { id: 'abcdef', path: ['a\\b'] }],
        ['널', { id: 'abcdef', path: ['a\0b'] }],
        ['제어문자', { id: 'abcdef', path: ['a\nb'] }],
        ['점', { id: 'abcdef', path: ['.'] }],
        ['점점', { id: 'abcdef', path: ['..'] }],
        ['숫자 조각', { id: 'abcdef', path: [1] }],
    ])('거부: %s', (_n, raw) => {
        expect(parseFolderInput(raw)).toEqual({ ok: false });
    });
});
