export const ALL_TOPICS = ['menu', 'orders', 'reservations', 'events', 'notifications', 'feedback', 'closures', 'users']

// The server sends a short "what changed" message; after a reconnect everything is reloaded.
export function subscribeToChanges(onTopics) {
  if (typeof EventSource === 'undefined') return () => {}
  const source = new EventSource('/api/stream')
  let opened = 0
  source.addEventListener('open', () => {
    opened += 1
    if (opened > 1) onTopics(ALL_TOPICS)
  })
  source.addEventListener('change', (event) => {
    try {
      onTopics(JSON.parse(event.data).topics ?? [])
    } catch {
      onTopics(ALL_TOPICS)
    }
  })
  return () => source.close()
}
