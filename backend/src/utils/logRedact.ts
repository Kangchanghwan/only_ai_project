/**
 * 로그에 파일 이름과 온전한 방 ID를 남기지 않기 위한 변환 (회사 철학: 정보는 최소화).
 * 장애 추적에는 방 ID 앞부분, 확장자, 크기면 충분하다.
 */

/** 방 ID 앞부분만 남긴다: `room-1a2b3c4d5e6f` → `room-1a2b…`. 사람들이 공유하는 고정 ID(room-shared)는 그대로 둔다 */
export const maskRoomId = (roomId: string): string => {
    if (roomId === 'room-shared') return roomId;
    const m = /^(room-|prv-g-|prv-)/.exec(roomId);
    const prefix = m ? m[1] : '';
    return `${prefix}${roomId.slice(prefix.length, prefix.length + 4)}…`;
};

/** 파일 이름에서 확장자만 남긴다: `급여 명세.pdf` → `*.pdf`. 확장자로 보기 어려우면 `*` */
export const maskFileName = (fileName: string): string => {
    const m = /[^./]\.([A-Za-z0-9]{1,8})$/.exec(fileName);
    return m ? `*.${m[1].toLowerCase()}` : '*';
};

/** R2 키(`방ID/파일이름`, 앞에 thumbs/ 등이 붙을 수 있음)를 로그용으로 바꾼다 */
export const maskKey = (key: string): string => {
    const parts = key.split('/');
    const roomIndex = parts.findIndex((p) => /^(room-|prv-)/.test(p));
    if (roomIndex < 0) return maskFileName(parts[parts.length - 1]);
    const head = parts.slice(0, roomIndex);
    return [...head, maskRoomId(parts[roomIndex]), maskFileName(parts[parts.length - 1])].join('/');
};

/**
 * 요청 주소를 로그용으로 바꾼다: 쿼리는 이름만 남기고, 방 ID와 그 뒤에 오는 조각(파일 이름)은 가린다.
 * 예) `/api/r2/files/room-1a2b3c4d5e6f/사진.jpg?limit=5` → `/api/r2/files/room-1a2b…/*.jpg?limit`
 */
export const maskUrl = (url: string): string => {
    const [path, query] = url.split('?', 2);
    let afterRoom = false;
    const masked = path.split('/').map((raw) => {
        let seg = raw;
        try { seg = decodeURIComponent(raw); } catch { /* 잘못된 인코딩은 원문 기준으로 가린다 */ }
        if (afterRoom && seg) return maskFileName(seg);
        if (/^(room-|prv-)/.test(seg)) {
            afterRoom = true;
            return maskRoomId(seg);
        }
        return raw;
    }).join('/');
    if (!query) return masked;
    const names = query.split('&').map((p) => p.split('=')[0]).filter(Boolean).slice(0, 10);
    return names.length ? `${masked}?${names.join('&')}` : masked;
};

/**
 * 접속 IP의 끝자리를 가린다. 장애 추적에는 어느 대역에서 온 요청인지만 있으면 된다.
 * IPv4 `123.45.67.89` → `123.45.67.x`, IPv4 매핑 `::ffff:123.45.67.89` → `123.45.67.x`,
 * IPv6 `2001:db8:1234:5678::1` → `2001:db8:1234:x` (앞 세 칸만). 알아볼 수 없는 값은 `x`.
 */
export const maskIp = (ip: string | undefined | null): string => {
    if (!ip) return 'x';
    const v4 = /^(?:::ffff:)?(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.\d{1,3}$/i.exec(ip.trim());
    if (v4) return `${v4[1]}.${v4[2]}.${v4[3]}.x`;
    const v6 = ip.trim().split('%')[0];
    if (/^[0-9a-f:]+$/i.test(v6) && v6.includes(':')) {
        const [head] = v6.split('::');
        const parts = head ? head.split(':').filter(Boolean) : [];
        const kept = parts.slice(0, 3);
        return kept.length ? `${kept.join(':')}:x` : 'x';
    }
    return 'x';
};
