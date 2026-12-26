import { useCallback, useEffect, useState } from 'react'
import { AppState, Platform, Pressable, ScrollView, Share, StyleSheet, Text, View } from 'react-native'
import * as Notifications from 'expo-notifications'
import { randomUUID } from './uuid'
import {
  type AlarmEvent,
  clearEvents,
  getBlockers,
  getEvents,
  requestAlarmPermission,
  scheduleTestAlarm,
} from './FamilyAlarm'

const message = (error: unknown) => (error instanceof Error ? error.message : String(error))

export default function App() {
  const [blockers, setBlockers] = useState<string[]>([])
  const [events, setEvents] = useState<AlarmEvent[]>([])
  const [token, setToken] = useState<string>()
  const [problem, setProblem] = useState<string>()

  const refresh = useCallback(async () => {
    setBlockers(await getBlockers())
    setEvents(await getEvents())
  }, [])

  const run = useCallback(
    async (action: () => Promise<unknown>) => {
      setProblem(undefined)
      try {
        await action()
        await refresh()
      } catch (error) {
        setProblem(message(error))
      }
    },
    [refresh],
  )

  useEffect(() => {
    void run(async () => {})
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') void run(async () => {})
    })
    return () => subscription.remove()
  }, [run])

  const allow = () =>
    run(async () => {
      const { granted } = await Notifications.requestPermissionsAsync()
      await requestAlarmPermission()
      if (!granted) throw new Error('Notifications are off. Turn them on in Settings.')
      const { data } = await Notifications.getDevicePushTokenAsync()
      setToken(String(data))
    })

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Text style={styles.heading}>Bluetape alarm test</Text>
      {problem && <Text style={styles.problem}>{problem}</Text>}
      {blockers.map((blocker) => (
        <Text key={blocker} style={styles.problem}>
          {blocker}
        </Text>
      ))}

      <Button label="1. Allow alarms and get this phone's code" onPress={allow} />
      {token && (
        <>
          <Text selectable style={styles.token}>
            {token}
          </Text>
          <Button
            label="2. Share the code with the sender"
            onPress={() => run(() => Share.share({ message: token }))}
          />
        </>
      )}
      <Button
        label="Ring a test alarm in 10 seconds"
        onPress={() => run(() => scheduleTestAlarm(randomUUID(), 10))}
      />

      <Text style={styles.subheading}>What happened on this {Platform.OS === 'ios' ? 'iPhone' : 'phone'}</Text>
      {events.length === 0 && <Text style={styles.body}>Nothing yet.</Text>}
      {events.map((event, index) => (
        <View key={`${event.at}-${index}`} style={styles.event}>
          <Text style={styles.body}>
            {new Date(event.at).toLocaleTimeString()} {event.event.replaceAll('_', ' ')}
            {event.title ? `: ${event.title}` : ''}
          </Text>
          {event.detail && <Text style={styles.detail}>{event.detail}</Text>}
        </View>
      ))}
      <Button label="Clear this list" onPress={() => run(clearEvents)} />
    </ScrollView>
  )
}

function Button({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={styles.button}>
      <Text style={styles.buttonLabel}>{label}</Text>
    </Pressable>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#F5F2EB' },
  content: { padding: 20, paddingTop: 72, gap: 12 },
  heading: { fontSize: 30, fontWeight: '600', color: '#0A2950' },
  subheading: { fontSize: 18, fontWeight: '600', color: '#0A2950', marginTop: 16 },
  body: { fontSize: 16, color: '#171A20' },
  detail: { fontSize: 14, color: '#5A5660' },
  problem: { fontSize: 16, color: '#B63D3D' },
  token: { fontSize: 13, color: '#5A5660' },
  event: { borderBottomWidth: 1, borderColor: '#E2DACD', paddingBottom: 8 },
  button: { backgroundColor: '#0A2950', borderRadius: 12, padding: 16 },
  buttonLabel: { color: '#FFFFFF', fontSize: 16, fontWeight: '600', textAlign: 'center' },
})
