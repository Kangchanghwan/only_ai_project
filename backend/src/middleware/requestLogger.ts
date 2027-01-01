import { Request, Response, NextFunction } from 'express';
import logger from '../utils/logger';
import { maskIp, maskUrl } from '../utils/logRedact';

/** 운영에서 성공(2xx/3xx) + 빠른 요청 중 로그로 남기는 비율. env REQUEST_LOG_SAMPLE_RATE(0~1)로 조정 */
const getSampleRate = (): number => {
  const n = Number.parseFloat(process.env.REQUEST_LOG_SAMPLE_RATE ?? '');
  return Number.isFinite(n) && n >= 0 && n <= 1 ? n : 0.05;
};
/** 이 시간(ms) 이상 걸린 요청은 운영에서도 항상 남긴다 */
export const SLOW_REQUEST_MS = 1000;

/**
 * HTTP 요청 로깅 미들웨어
 * 개발/테스트: 모든 요청의 메서드, URL, 상태 코드, 응답 시간을 기록.
 * 운영(NODE_ENV=production): 4xx/5xx·느린 요청은 항상, 성공한 빠른 요청은 샘플링해서만 기록한다.
 */
export const requestLogger = (req: Request, res: Response, next: NextFunction): void => {
  const startTime = Date.now();
  const production = process.env.NODE_ENV === 'production';
  const quiet = production && Math.random() >= getSampleRate();

  // 요청 시작 로그 (운영에서는 샘플링에 걸린 요청만)
  // IP는 끝자리를 가려서 남긴다 (정보는 최소화)
  const clientIp = maskIp(req.ip || req.socket.remoteAddress);

  if (!quiet) logger.info(`[REQ] ${req.method} ${maskUrl(req.originalUrl)} - IP: ${clientIp}`);

  // 응답 완료 시 로그
  res.on('finish', () => {
    const duration = Date.now() - startTime;
    const statusCode = res.statusCode;

    // 상태 코드에 따라 로그 레벨 결정
    const logMessage = `[RES] ${req.method} ${maskUrl(req.originalUrl)} - ${statusCode} - ${duration}ms`;

    if (statusCode >= 500) {
      logger.error(logMessage);
    } else if (statusCode >= 400) {
      logger.warn(logMessage);
    } else if (!quiet || duration >= SLOW_REQUEST_MS) {
      logger.info(logMessage);
    }
  });

  // 응답 에러 시 로그
  res.on('error', (error) => {
    const duration = Date.now() - startTime;
    logger.error(`[RES] ${req.method} ${maskUrl(req.originalUrl)} - ERROR - ${duration}ms`, error);
  });

  next();
};

export default requestLogger;
