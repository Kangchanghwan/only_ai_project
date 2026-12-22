import { getR2Service } from './r2Service';
import { reservedBytesForRoom } from '../utils/multipartStore';
import logger from '../utils/logger';
import { maskRoomId } from '../utils/logRedact';

/**
 * 파일 삭제 결과 인터페이스
 */
export interface DeleteResult {
    success: boolean;
    deletedCount: number;
    error?: string;
}

/**
 * Cloudflare R2 Storage 관리 서비스
 * - 방 폴더의 파일 삭제
 */
export class StorageService {
    /**
     * 특정 룸의 모든 파일을 삭제합니다.
     * @param roomId - 룸 ID (예: 'room-shared')
     * @returns 삭제 결과
     */
    async deleteRoomFiles(roomId: string): Promise<DeleteResult> {
        try {
            const r2Service = getR2Service();

            // 최근 조회에서 비어 있음이 확인됐고 진행 중 멀티파트도 없으면 R2 목록·삭제 호출을 건너뛴다
            if (r2Service.isKnownEmpty?.(roomId) && reservedBytesForRoom(roomId) === 0) {
                logger.log(`Skip R2 cleanup for empty room ${maskRoomId(roomId)}`);
                return { success: true, deletedCount: 0 };
            }

            const deletedCount = await r2Service.deleteAllFiles(roomId);

            logger.log(`Successfully deleted ${deletedCount} files for room ${maskRoomId(roomId)}`);
            return {
                success: true,
                deletedCount
            };

        } catch (error) {
            const errorMessage = error instanceof Error ? error.message : 'Unknown error';
            logger.error(`Unexpected error deleting files for room ${maskRoomId(roomId)}:`, error);
            return {
                success: false,
                deletedCount: 0,
                error: errorMessage
            };
        }
    }
}
