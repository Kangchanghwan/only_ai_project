# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

Real-time file/image sharing web app ("ClipboardApp") using Socket.IO. Devices on the same network auto-join an IP-scoped room (HMAC of the normalized IP; IPv6 grouped by /64) and exchange files, images, and text in real time. Users can also share in the 전체 공유 (everyone) tab, or create 1:1 and group rooms (always end-to-end encrypted, picture-code/QR entry). Files are stored on Cloudflare R2. Production domain: `www.clipboardapp.org`.

## Monorepo Structure

```
backend/   → Node.js + TypeScript + Express 5 + Socket.IO 4.8 server
frontend/  → Vue 3 (Composition API, plain JavaScript) + Vite 7 + Tailwind CSS 4 SPA
```

See `backend/CLAUDE.md` for detailed backend patterns and Socket.IO best practices.

## Commands

### Root
```bash
npm run build:prod       # Install frontend deps + production build (shortcut)
```

### Backend (from `backend/`)
```bash
npm run dev              # Dev server with hot reload (port 3001)
npm run build            # TypeScript compilation to dist/
npm run build:prod       # Production TypeScript build
npm start                # Run from dist/ (after build)
npm test                 # Run Jest tests
npm run test:watch       # Watch mode
npm run test:coverage    # Coverage report
npx jest src/__tests__/RoomManager.test.ts   # Single test file
npx jest -t "test name"                      # Single test by name
```

### Frontend (from `frontend/`)
```bash
npm run dev              # Vite dev server (port 5173)
npm run build            # Production build
npm run build:prod       # Optimized production build (mode=production)
npm run build:seo        # Production build + Puppeteer prerendering
npm run assets:brand     # Regenerate favicon/OG/PWA icons from public/favicon.svg + og-image.svg (Puppeteer)
npm test                 # Run Vitest tests
npm run test:ui          # Vitest with browser UI
```

No linting or formatting tools (ESLint, Prettier) are configured. Node.js >= 22.9.0 required.

## Architecture

### Communication Flow
```
Browser (Vue 3) ←→ Socket.IO ←→ Node.js Server ←→ CloudFlare R2 (storage)
```

Socket.IO handles real-time events (file publish, user join/leave). File uploads go through REST endpoints with presigned URLs for R2. Socket.IO server config: `pingTimeout: 60s`, `pingInterval: 25s`, `connectTimeout: 45s`.

**첫 목록 (`initial-lists`)**: 접속할 때 `auth.lists`를 보낸 클라이언트에는 `registered.lists`로 예고한 뒤 텍스트(ip·global, 합계 64KB까지)와 보고 있는 방의 파일 첫 50개를 소켓으로 바로 보낸다 (`backend/src/handlers/initialLists.ts`, `frontend/src/services/initialLists.js`). 예고가 없거나 3초 안에 안 오면 REST로 받는다. 연결 복구 때 옛 목록이 다시 가지 않도록 ack를 붙여 보낸다.

### Backend Key Modules (`backend/src/`)
- `server.ts` — Express + Socket.IO setup, REST API endpoints, graceful shutdown
- `managers/RoomManager.ts` — In-memory room state singleton, auto-cleanup of empty rooms via StorageService
- `handlers/socketHandlers.ts` — Socket event handlers (connection auto-joins the IP-scoped room, room join/leave, publish, disconnect)
- `services/r2Service.ts` — CloudFlare R2 wrapper (S3-compatible SDK)
- `services/StorageService.ts` — Wraps r2Service for room cleanup on last user leave
- `types/index.ts` — TypeScript interfaces for all Socket.IO events
- `utils/logger.ts` — Environment-aware logger (suppresses logs in test/production)

### Frontend 3-Layer Architecture
```
Components (UI) → Composables (Logic) → Services (API)
```

- **Composables** (`src/composables/`): `useRoomManager`, `useFileManager`, `useSocket`, `useClipboard`, `useNotification`, `useDownload`, `useTextShare`, `useTheme`, `useQRCode`
- **Services** (`src/services/`): `socketService` (Socket.IO singleton), `r2Service` (R2 storage client), `roomHealthService`, `notificationService`
- **Routing**: Hash-based without Vue Router (`src/utils/router.js`). Routes: `/` = home/room, `/#/download?r={roomId}&f={base64fileNames}` = download page

### REST API Endpoints (backend)
- `GET /health` — Server status + room/user counts
- `GET /stats` — Room/user counts
- `POST /api/r2/presigned-url` — Generate upload URL (body: roomId, fileName, contentType, folder?). `folder` `{id, path[]}` = 폴더 공유 메타데이터(ip 방 전용, 아니면 400 `FOLDER_SCOPE`, 형식 오류 400 `INVALID_FOLDER`). `presigned-urls`는 파일 항목별 `folder`(없으면 요청 공통 `folder`), `/api/r2/upload`는 JSON 문자열 필드 `folder`, `multipart/create`(비잠금)도 동일
- `POST /api/r2/upload` — Direct upload via multer (max 1MB)
- `GET /api/r2/files/:roomId` — List files (query: limit, continuationToken). 업로더·폴더 기록이 있는 파일에는 `uploader`, `folder: {id, path, root, status}`가 붙는다
- `GET /api/r2/size/:roomId` — Room total size in bytes
- `DELETE /api/r2/files/:roomId` — Delete all room files
- `DELETE /api/r2/files/:roomId/:fileName` — Delete single file
- `GET /api/texts/:roomId` — Queued texts (kept per scope, see Text queue; plain texts as-is, locked texts carry only `lock.salt`, no ciphertext)
- `POST /api/texts/unlock` — Ciphertext of locked queued texts (body: roomId, textIds, verifier; shares the locked-file attempt limiter)
- `POST /api/texts/delete` — Delete queued texts (body: roomId, textIds | all, deleteKeys?, proofs?[{salt, verifier}]; 1:1 rooms and plain texts need membership only)

### Folder sharing (폴더 공유, ip 방 전용)
`backend/src/utils/folderStore.ts`: 파일 → `{folderId, path}`, 폴더 → `{root, ownerSocketId, status}`를 서버 메모리에 24시간 보관(재시작 시 사라지며 공유자 탭이 재등록). 소켓 `folder-register {roomId, folderId, root}`(ack `{success}`) 후 방에 `message {type:'folder-status', folderId, status:'live'|'offline'}`가 나가고, 공유자 소켓이 끊기면 offline으로 바뀐다. `file-uploaded` 메시지의 `folder` 필드는 그대로 중계된다.

### Storage
- **Primary**: CloudFlare R2 via AWS S3 SDK. Files stored as `{roomId}/{fileName}`.
- Files <1MB upload directly through server; >1MB use presigned URLs for direct R2 upload.
- File size limits via env vars: `VITE_MAX_FILE_SIZE_MB` (default 5120MB), `VITE_MAX_ROOM_SIZE_MB` (default 10240MB).
- Files auto-deleted when room empties (grace period configurable via `ROOM_GRACE_PERIOD_SEC`).
- **Text queue** (`backend/src/utils/textQueue.ts`, frontend `useTextQueue`): every `text-shared` is kept so devices that join/reload later receive it. Retention per scope (`ttlFor`, owner decision 2026-12-17): same network = while a device is in the room, max 1 day, deleted with the room's files 10 minutes after the last device leaves; global = 10 minutes; 1:1 and group rooms = 1 day (ciphertext only). 1:1 rooms: room-key ciphertext (`enc`) only. ip/global: lock off → plain `content` (relayed/listed as-is to room-token holders), lock on → ciphertext (`locked: true`, `lock: {salt, vh, dh}`; list/relay carry only `lock.salt`). Mixed plain+cipher messages are not kept. Limits: 96KiB (plaintext UTF-8) per text (over → relayed but not kept, ack `notStored: 'TOO_LARGE'`), 20 per room, per-sender quota 5 (socket in ip/1:1 rooms, network/IP-room-hash in global; 1:1 rooms 10) — over quota evicts the sender's own oldest, a full room evicts from the largest sender. `publish` is rate-limited per socket (text-shared: burst 10, 1 per 3s; others: burst 300, 50/s) → ack `{success:false, code:'RATE_LIMITED'}`. Text content is never logged. In-memory, written through to the private locked bucket under `_texts/<roomId>/<textId>.json` and rehydrated on start (memory-only when `R2_LOCKED_BUCKET_NAME` is unset). Expiry is enforced on read and by a 60s sweep.

### Internationalization
21 languages in `frontend/src/i18n/locales/`. Browser language auto-detected, persisted to localStorage. Fallback language: Korean (`ko`). When adding UI text, add keys to all locale files.

## Design System
Always read `DESIGN.md` before making any visual or UI decisions.
All font choices, colors, spacing, and aesthetic direction are defined there.
Do not deviate without explicit user approval.
In QA mode, flag any code that doesn't match `DESIGN.md`.

## Testing

- **Backend**: Jest + ts-jest. Tests use real Socket.IO server instances. Test files in `src/__tests__/`. Setup in `src/__tests__/setup.ts`. Custom Jest environment mocks `localStorage` for socket.io-client. Timeout: 10s.
- **Frontend**: Vitest + Vue Test Utils with happy-dom. Test files colocated with source (`*.test.js`). Configured in `vite.config.js`. `useFileManager.integration.test.js` hits a real backend and is skipped unless `RUN_INTEGRATION=1` is set (see `frontend/README.md`).

## Environment Variables

### Backend
```
PORT=3001
ALLOWED_ORIGINS=https://www.clipboardapp.org
ROOM_GRACE_PERIOD_SEC=600
ROOM_ID_SECRET=<long-random-string>   # IP 격리 룸 ID 생성용 HMAC 시크릿. 운영 필수(미설정 시 추측 가능한 기본값으로 강등 + 시작 경고)
R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET_NAME, R2_PUBLIC_URL
R2_LOCKED_BUCKET_NAME=clipboard-share-locked   # 비밀번호 잠금 파일용 비공개 버킷(공개 도메인 없음, 1일 수명 주기). 비우면 잠금 기능 꺼짐(503)
VAPID_PUBLIC_KEY=   # 도착 알림(Web Push)용 VAPID 키쌍(web-push generate-vapid-keys). 둘 중 하나라도 비우면 기능 전체가 꺼짐(GET /api/push/key 404, 프론트 UI 숨김)
VAPID_PRIVATE_KEY=
VAPID_SUBJECT=https://www.clipboardapp.org   # 선택(기본값 동일)
```

### Frontend
```
VITE_SOCKET_URL=http://localhost:3001
VITE_API_URL=http://localhost:3001
VITE_R2_PUBLIC_URL=https://store.clipboardapp.org
VITE_MAX_FILE_SIZE_MB=10
VITE_MAX_ROOM_SIZE_MB=500
```

## Key Conventions

- Backend uses strict TypeScript (`noUnusedLocals`, `noUnusedParameters`, `noImplicitReturns`). Frontend is plain JavaScript.
- Socket.IO events are typed via interfaces in `backend/src/types/index.ts`
- Connection State Recovery enabled (2-minute window for reconnection)
- Frontend uses Vue 3 Composition API exclusively (no Options API)
- Props Down / Emit Up pattern for component communication

## Deployment

- **Frontend**: Vercel (`vercel.json`) — SPA fallback, security headers, immutable caching for static assets
- **Backend**: Docker multi-stage build (`Dockerfile`) — node:22-alpine, health check on `/health`. Deployed manually (no CI/CD); the API host lags the Vercel-auto-deployed frontend until the image is rebuilt and restarted, so new frontend API calls should ship with a fallback to the previous endpoint.
- **Production URLs**: frontend `https://www.clipboardapp.org`, API `https://api.clipboardapp.org`, R2 storage `https://store.clipboardapp.org`
- **SEO**: Puppeteer prerendering via `frontend/scripts/prerender.mjs` (used in `build:seo`)
- **Frontend build optimizations**: Terser with `drop_console`, CSS code splitting, manual chunks (vendor, socket.io-client, vue-i18n), source maps disabled in production

## Known Legacy Code

- `backend/src/config/supabase.ts` is a legacy Supabase reference — R2 is the current storage.
- `frontend/ARCHITECTURE.md` is outdated (still references Supabase).
- **`backend/CLAUDE.md` is significantly outdated**: describes 6-digit room numbers (100000-999999) and `room-${roomNumber}` format, but the current architecture uses IP-scoped rooms plus 1:1 and group rooms. Trust the root CLAUDE.md over `backend/CLAUDE.md` when they conflict.
- Root `README.md` is also outdated (describes the old 6-digit room model in Korean).
