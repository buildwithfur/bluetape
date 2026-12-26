/** Good enough for test alarms; React Native has no built-in crypto.randomUUID. */
export function randomUUID() {
  return 'xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx'.replace(/x/g, () =>
    Math.floor(Math.random() * 16).toString(16),
  )
}
