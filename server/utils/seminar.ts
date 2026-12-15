import type { DeploymentId } from '#shared/types/seminar'
import { createHttpOpenClawClient } from '../lib/openclaw'
import type { OpenClawClient } from '../lib/openclaw'
import { SeminarStore } from '../lib/store'
import { createPresenterSocketHub } from '../lib/presenter-socket'
import { createStudentSocketHub } from '../lib/student-socket'

let store: SeminarStore | null = null

/** The process-wide in-memory store; all state is lost on restart by design. */
export function useSeminarStore(): SeminarStore {
  if (store) return store
  const config = useRuntimeConfig()
  const clients: Record<DeploymentId, OpenClawClient | null> = {
    native: clientFor(config.openclawNativeUrl, config.openclawNativeToken),
    clawkeeper: clientFor(config.openclawClawkeeperUrl, config.openclawClawkeeperToken)
  }
  store = new SeminarStore({
    clients,
    maxSessionsPerDeployment: Number(config.maxSessionsPerDeployment) || 20,
    siteUrl: config.public.siteUrl
  })
  return store
}

function clientFor(url: string, token: string): OpenClawClient | null {
  return url && token ? createHttpOpenClawClient({ baseUrl: url, token }) : null
}

let studentHub: ReturnType<typeof createStudentSocketHub> | null = null
let presenterHub: ReturnType<typeof createPresenterSocketHub> | null = null

export function useStudentSocketHub() {
  studentHub ??= createStudentSocketHub(useSeminarStore())
  return studentHub
}

export function usePresenterSocketHub() {
  presenterHub ??= createPresenterSocketHub(useSeminarStore())
  return presenterHub
}
