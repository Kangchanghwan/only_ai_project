import { randomBytes } from 'crypto';

/**
 * 그룹 방 "특정 기기 초대" 상태 관리 (메모리). 소켓 통신은 모르고 상태·제한만 다룬다.
 * 흐름: pending(초대자가 보냄) → accepted(대상이 수락, 공개키 첨부) → 초대자가 암호화한 입장 정보를 한 번 전달하면 끝.
 * 서버는 입장 정보(방 열쇠·입장권)를 해석하지 못한다: 대상의 공개키로 초대자가 암호화한 덩어리를 그대로 전달만 한다.
 */
export type GroupInviteState = 'pending' | 'accepted';

export interface GroupInvite {
    id: string;
    roomId: string;
    inviter: string;
    target: string;
    state: GroupInviteState;
    expiresAt: number;
    /** 대상이 수락할 때 보낸 임시 공개키 (초대자에게만 전달) */
    targetPk?: string;
}

export type GroupInviteErrorCode = 'SELF' | 'TARGET_NOT_FOUND' | 'DUPLICATE' | 'COOLDOWN' | 'TOO_MANY' | 'TARGET_BUSY';
export type GroupInviteResult = { ok: true; invite: GroupInvite } | { ok: false; code: GroupInviteErrorCode };

/** 요청 유효 시간(대기), 수락 뒤 전달 마감 */
export const GROUP_INVITE_TTL_MS = 60 * 1000;
export const GROUP_INVITE_DELIVER_TTL_MS = 30 * 1000;
/** 같은 초대자→대상 쿨다운(거절·취소·만료 뒤) */
export const GROUP_INVITE_COOLDOWN_MS = 15 * 1000;
/** 초대자당 동시 진행 / 대상당 동시 수신 상한 */
export const GROUP_INVITE_MAX_PER_INVITER = 5;
export const GROUP_INVITE_MAX_PER_TARGET = 3;

export class GroupInviteManager {
    private invites = new Map<string, GroupInvite>();
    /** `${inviter}|${target}` → 쿨다운 끝 시각 */
    private cooldowns = new Map<string, number>();

    constructor(private readonly now: () => number = Date.now) {}

    get(id: string): GroupInvite | undefined {
        return this.invites.get(id);
    }

    size(): number {
        return this.invites.size;
    }

    invite(inviter: string, target: string, roomId: string, ctx: { targetConnected: boolean }): GroupInviteResult {
        if (inviter === target) return { ok: false, code: 'SELF' };
        if (!ctx.targetConnected) return { ok: false, code: 'TARGET_NOT_FOUND' };
        const key = `${inviter}|${target}`;
        const until = this.cooldowns.get(key);
        if (until !== undefined) {
            if (until > this.now()) return { ok: false, code: 'COOLDOWN' };
            this.cooldowns.delete(key);
        }
        let mine = 0;
        let toTarget = 0;
        for (const v of this.invites.values()) {
            if (v.inviter === inviter) {
                if (v.target === target && v.roomId === roomId) return { ok: false, code: 'DUPLICATE' };
                mine++;
            }
            if (v.target === target) toTarget++;
        }
        if (mine >= GROUP_INVITE_MAX_PER_INVITER) return { ok: false, code: 'TOO_MANY' };
        if (toTarget >= GROUP_INVITE_MAX_PER_TARGET) return { ok: false, code: 'TARGET_BUSY' };
        const invite: GroupInvite = {
            id: randomBytes(16).toString('hex'),
            roomId,
            inviter,
            target,
            state: 'pending',
            expiresAt: this.now() + GROUP_INVITE_TTL_MS,
        };
        this.invites.set(invite.id, invite);
        return { ok: true, invite };
    }

    /** 대상의 응답. 대상이 아니거나 pending이 아니면 null. 거절이면 제거(쿨다운), 수락이면 accepted + 공개키 */
    respond(id: string, responder: string, accept: boolean, pk?: string): GroupInvite | null {
        const v = this.invites.get(id);
        if (!v || v.target !== responder || v.state !== 'pending') return null;
        if (!accept) {
            this.invites.delete(id);
            this.cooldowns.set(`${v.inviter}|${v.target}`, this.now() + GROUP_INVITE_COOLDOWN_MS);
            return v;
        }
        v.state = 'accepted';
        v.targetPk = pk;
        v.expiresAt = this.now() + GROUP_INVITE_DELIVER_TTL_MS;
        return v;
    }

    /** 초대자의 전달: accepted 상태의 본인 초대에서 한 번만. 끝나면 제거하고 반환 */
    takeForDelivery(id: string, inviter: string): GroupInvite | null {
        const v = this.invites.get(id);
        if (!v || v.inviter !== inviter || v.state !== 'accepted') return null;
        this.invites.delete(id);
        return v;
    }

    /** 멤버(초대자·대상)의 취소. 제거된 초대 반환. 쿨다운은 초대자가 취소한 경우에만 건다 */
    cancel(id: string, socketId: string): GroupInvite | null {
        const v = this.invites.get(id);
        if (!v || (v.inviter !== socketId && v.target !== socketId)) return null;
        this.invites.delete(id);
        if (v.inviter === socketId) this.cooldowns.set(`${v.inviter}|${v.target}`, this.now() + GROUP_INVITE_COOLDOWN_MS);
        return v;
    }

    removeBySocket(socketId: string): GroupInvite[] {
        const removed: GroupInvite[] = [];
        for (const v of this.invites.values()) {
            if (v.inviter === socketId || v.target === socketId) {
                this.invites.delete(v.id);
                removed.push(v);
            }
        }
        for (const key of this.cooldowns.keys()) {
            if (key.startsWith(`${socketId}|`) || key.endsWith(`|${socketId}`)) this.cooldowns.delete(key);
        }
        return removed;
    }

    expireDue(): GroupInvite[] {
        const t = this.now();
        const expired: GroupInvite[] = [];
        for (const v of this.invites.values()) {
            if (v.expiresAt <= t) {
                this.invites.delete(v.id);
                expired.push(v);
                this.cooldowns.set(`${v.inviter}|${v.target}`, t + GROUP_INVITE_COOLDOWN_MS);
            }
        }
        for (const [key, until] of this.cooldowns) {
            if (until <= t) this.cooldowns.delete(key);
        }
        return expired;
    }
}
