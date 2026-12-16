// Travel HQ's service worker: only the Home Screen badge (lib/badge.ts). It caches nothing, so the app always loads
// fresh. A push carries the new count of what needs the person; iPhones allow no silent push, so each one shows a
// notification too. Tapping it opens the place that needs them.
self.addEventListener('push', (event) => {
  const data = event.data ? event.data.json() : {}
  const badge = typeof data.badge === 'number' ? data.badge : 0
  event.waitUntil(
    Promise.all([
      self.navigator.setAppBadge ? self.navigator.setAppBadge(badge).catch(() => {}) : null,
      self.registration.showNotification(data.title || 'Travel HQ', {
        body: data.body || '',
        icon: '/icons/icon-192.png',
        data: { url: data.url || '/organize' },
      }),
    ])
  )
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const url = new URL(event.notification.data?.url || '/organize', self.location.origin).href
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((open) => {
      const tab = open.find((c) => c.url.startsWith(self.location.origin))
      return tab ? tab.focus().then((c) => c.navigate(url)) : self.clients.openWindow(url)
    })
  )
})
