import { createHmac } from 'crypto';

/** socket.handshake의 일부만 사용하는 최소 인터페이스 */
interface HandshakeLike {
    headers: Record<string, string | string[] | undefined>;
    address?: string;
}

const firstHeader = (value: string | string[] | undefined): string | undefined => {
    if (Array.isArray(value)) return value[0];
    return value;
};

// === 신뢰 프록시 판별 ===

/** Cloudflare가 공개한 프록시 IP 대역 (https://www.cloudflare.com/ips/) */
export const CLOUDFLARE_IPV4_RANGES = [
    '173.245.48.0/20', '103.21.244.0/22', '103.22.200.0/22', '103.31.4.0/22', '141.101.64.0/18',
    '108.162.192.0/18', '190.93.240.0/20', '188.114.96.0/20', '197.234.240.0/22', '198.41.128.0/17',
    '162.158.0.0/15', '104.16.0.0/13', '104.24.0.0/14', '172.64.0.0/13', '131.0.72.0/22',
];
export const CLOUDFLARE_IPV6_RANGES = [
    '2400:cb00::/32', '2606:4700::/32', '2803:f800::/32', '2405:b500::/32',
    '2405:8100::/32', '2a06:98c0::/29', '2c0f:f248::/32',
];
/** 로컬 프록시·도커·cloudflared 터널이 붙는 루프백/사설 대역 */
export const LOCAL_RANGES = [
    '127.0.0.0/8', '10.0.0.0/8', '172.16.0.0/12', '192.168.0.0/16', '169.254.0.0/16', '100.64.0.0/10',
    '::1/128', 'fc00::/7', 'fe80::/10',
];

interface ParsedIp { v6: boolean; value: bigint }

const parseIp = (raw: string): ParsedIp | null => {
    let ip = raw.trim().split('%')[0];
    const mapped = ip.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/i);
    if (mapped) ip = mapped[1];
    if (/^\d+\.\d+\.\d+\.\d+$/.test(ip)) {
        const parts = ip.split('.').map(Number);
        if (parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return null;
        return { v6: false, value: parts.reduce((acc, n) => (acc << 8n) | BigInt(n), 0n) };
    }
    if (!ip.includes(':') || !/^[0-9a-f:]+$/i.test(ip)) return null;
    const halves = ip.split('::');
    if (halves.length > 2) return null;
    const head = halves[0] ? halves[0].split(':') : [];
    const tail = halves.length === 2 && halves[1] ? halves[1].split(':') : [];
    const missing = 8 - head.length - tail.length;
    if (halves.length === 1 ? missing !== 0 : missing < 1) return null;
    const groups = [...head, ...new Array(halves.length === 2 ? missing : 0).fill('0'), ...tail];
    if (groups.length !== 8 || groups.some((g) => g.length === 0 || g.length > 4)) return null;
    return { v6: true, value: groups.reduce((acc, g) => (acc << 16n) | BigInt(parseInt(g, 16)), 0n) };
};

interface Cidr { v6: boolean; base: bigint; mask: bigint }

const parseCidr = (cidr: string): Cidr | null => {
    const [addr, bitsStr] = cidr.trim().split('/');
    const p = parseIp(addr);
    if (!p) return null;
    const total = p.v6 ? 128 : 32;
    const bits = bitsStr === undefined ? total : Number(bitsStr);
    if (!Number.isInteger(bits) || bits < 0 || bits > total) return null;
    const mask = bits === 0 ? 0n : ((1n << BigInt(bits)) - 1n) << BigInt(total - bits);
    return { v6: p.v6, base: p.value & mask, mask };
};

const compile = (list: string[]): Cidr[] => list.map(parseCidr).filter((c): c is Cidr => c !== null);
const BUILTIN_TRUSTED = compile([...CLOUDFLARE_IPV4_RANGES, ...CLOUDFLARE_IPV6_RANGES, ...LOCAL_RANGES]);

let extraKey: string | undefined;
let extraCompiled: Cidr[] = [];
/** env TRUSTED_PROXY_CIDRS(쉼표 구분)로 추가한 신뢰 대역. 값이 바뀔 때만 다시 컴파일 */
const extraTrusted = (): Cidr[] => {
    const raw = process.env.TRUSTED_PROXY_CIDRS ?? '';
    if (raw !== extraKey) { extraKey = raw; extraCompiled = compile(raw.split(',').filter(Boolean)); }
    return extraCompiled;
};

/** 직접 연결한 상대(peer)가 헤더를 믿어도 되는 프록시인지 (Cloudflare / 루프백 / 사설 / 추가 대역) */
export const isTrustedProxy = (peer: string | undefined | null): boolean => {
    if (process.env.TRUST_PROXY_HEADERS_ALWAYS === '1') return true;
    if (!peer) return false;
    const p = parseIp(peer);
    if (!p) return false;
    return [...BUILTIN_TRUSTED, ...extraTrusted()].some((c) => c.v6 === p.v6 && (p.value & c.mask) === c.base);
};

/**
 * 실제 공인 IP를 추출한다.
 * 직접 연결한 상대가 신뢰 프록시(Cloudflare·루프백·사설망)일 때만 CF-Connecting-IP → X-Forwarded-For 첫 IP를 쓰고,
 * 그 밖의 연결은 헤더를 위조할 수 있으므로 handshake.address(소켓 원격 주소)를 쓴다.
 */
export const extractClientIp = (handshake: HandshakeLike): string | null => {
    const addr = handshake.address?.trim();
    if (isTrustedProxy(addr)) {
        const cf = firstHeader(handshake.headers['cf-connecting-ip']);
        if (cf && cf.trim()) return cf.trim();

        const xff = firstHeader(handshake.headers['x-forwarded-for']);
        if (xff && xff.trim()) {
            const first = xff.split(',')[0].trim();
            if (first) return first;
        }
    }
    return addr ? addr : null;
};

/**
 * 그룹핑 키로 IP를 정규화한다.
 * - IPv4(및 IPv4-mapped IPv6): 전체 주소
 * - IPv6: /64 프리픽스(앞 4 hextet)로 묶음
 */
export const normalizeIp = (ip: string): string => {
    // IPv6 zone id 제거 (예: fe80::1%eth0 → fe80::1)
    ip = ip.split('%')[0];

    // IPv4-mapped IPv6 (::ffff:a.b.c.d) → IPv4
    const mapped = ip.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/i);
    if (mapped) return mapped[1];

    // IPv4
    if (/^\d+\.\d+\.\d+\.\d+$/.test(ip)) return ip;

    // IPv6: 앞 4개 hextet(= /64)만 사용
    if (ip.includes(':')) {
        const full = expandIpv6(ip);
        return full.slice(0, 4).join(':');
    }

    return ip;
};

/**
 * IPv6를 8개 hextet 배열로 확장하고 각 hextet의 선행 0을 정규화한다.
 * 압축(::)·비압축 표기가 동일한 정규형으로 수렴하도록 hextet을 숫자로 파싱해 다시 렌더링한다.
 */
const expandIpv6 = (ip: string): string[] => {
    const [head, tail = ''] = ip.split('::');
    const headParts = head ? head.split(':') : [];
    const tailParts = tail ? tail.split(':') : [];
    const missing = 8 - headParts.length - tailParts.length;
    const middle = missing > 0 ? new Array(missing).fill('0') : [];
    return [...headParts, ...middle, ...tailParts].map(h => {
        const parsed = parseInt(h || '0', 16);
        return (Number.isNaN(parsed) ? 0 : parsed).toString(16);
    });
};

/**
 * 공인 IP로부터 불투명한 격리 룸 ID를 만든다.
 * HMAC(secret) 으로 raw IP 노출과 추측을 막는다.
 */
export const deriveIpRoomId = (ip: string, secret: string): string => {
    const normalized = normalizeIp(ip);
    const digest = createHmac('sha256', secret).update(normalized).digest('hex');
    return `room-${digest.slice(0, 12)}`;
};
