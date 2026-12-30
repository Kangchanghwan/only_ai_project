// App.vue 의 처리 구간을 원래 순서대로 한 번씩 실행한다. 구간들은 ctx 객체로 이름을 주고받는다 (한 파일이던 때의 위에서 아래 순서 그대로).
import { useAppCore } from './useAppCore'
import { usePresenceFlow } from './usePresenceFlow'
import { usePairingFlow } from './usePairingFlow'
import { useGroupFlow } from './useGroupFlow'
import { usePrivateRoomSync } from './usePrivateRoomSync'
import { useVisibleItems } from './useVisibleItems'
import { useConnection } from './useConnection'
import { useArrivalFlow } from './useArrivalFlow'
import { useFolderFlow } from './useFolderFlow'
import { useCarryTexts } from './useCarryTexts'
import { useUploadFlow } from './useUploadFlow'
import { useDownloadFlow } from './useDownloadFlow'
import { useTextFlow } from './useTextFlow'
import { useDeleteFlow } from './useDeleteFlow'
import { useShareTarget } from './useShareTarget'
import { useRoomRouting } from './useRoomRouting'
import { useAppBoot } from './useAppBoot'

const SECTIONS = [
  useAppCore,
  usePresenceFlow,
  usePairingFlow,
  useGroupFlow,
  usePrivateRoomSync,
  useVisibleItems,
  useConnection,
  useArrivalFlow,
  useFolderFlow,
  useCarryTexts,
  useUploadFlow,
  useDownloadFlow,
  useTextFlow,
  useDeleteFlow,
  useShareTarget,
  useRoomRouting,
  useAppBoot
]

export function runAppSections(ctx) {
  for (const run of SECTIONS) run(ctx)
  return ctx
}
