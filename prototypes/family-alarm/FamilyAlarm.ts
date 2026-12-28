import { requireNativeModule } from 'expo'

/** Written in Kotlin (modules/family-alarm) and Swift (native/ios and targets/). */
type FamilyAlarmModule = {
  /** What stops alarms from ringing properly on this phone. Empty when all is well. */
  getBlockers(): Promise<string[]>
  requestAlarmPermission(): Promise<void>
  schedule(alarmJson: string): Promise<void>
  getEvents(): Promise<string>
  clearEvents(): Promise<void>
}

export type AlarmEvent = {
  at: number
  event: string
  alarmId?: string
  title?: string
  detail?: string
}

const native = requireNativeModule<FamilyAlarmModule>('FamilyAlarm')

export const getBlockers = () => native.getBlockers()
export const requestAlarmPermission = () => native.requestAlarmPermission()
export const clearEvents = () => native.clearEvents()

export async function getEvents(): Promise<AlarmEvent[]> {
  return JSON.parse(await native.getEvents())
}

export function scheduleTestAlarm(id: string, seconds: number) {
  return native.schedule(
    JSON.stringify({ id, title: 'Test alarm', ringAt: Date.now() + seconds * 1000 }),
  )
}
