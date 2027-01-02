// Minimal, update-friendly PWA service worker with Web Push rest-timer alerts.
// Never caches /api/ calls; uses network-first for HTML so deploys show immediately.
const CACHE = 'tc-shell-v154'

self.addEventListener('install', () => {
  self.skipWaiting()
})

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k.startsWith('tc-shell-') && k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  )
})

self.addEventListener('fetch', event => {
  const req = event.request
  if (req.method !== 'GET') return
  const url = new URL(req.url)
  if (url.origin !== self.location.origin) return
  if (url.pathname.startsWith('/api/')) return

  // Network-first for HTML documents (keeps SPA deploys fresh)
  if (req.mode === 'navigate' || (req.headers.get('accept') || '').includes('text/html')) {
    event.respondWith(
      fetch(req)
        .then(res => {
          if (res.ok) {
            const copy = res.clone()
            caches.open(CACHE).then(c => c.put(req, copy)).catch(() => {})
          }
          return res
        })
        .catch(() => caches.match(req, { ignoreSearch: true }).then(r => r || caches.match('/', { ignoreSearch: true })))
    )
    return
  }

  // Network-first with cache fallback for static exercises.json catalog (standalone offline bundles)
  if (url.pathname.endsWith('/exercises.json')) {
    event.respondWith(
      fetch(req)
        .then(res => {
          const ctype = (res.headers.get('content-type') || '').toLowerCase()
          if (res.ok && !ctype.includes('text/html')) {
            const copy = res.clone()
            caches.open(CACHE).then(c => c.put(req, copy)).catch(() => {})
          }
          return res
        })
        .catch(() => caches.match(req))
    )
    return
  }

  // Cache-first for hashed static assets & icons
  if (url.pathname.startsWith('/assets/') || /\.(png|svg|webmanifest|woff2?)$/i.test(url.pathname)) {
    event.respondWith(
      caches.match(req).then(cached => cached || fetch(req).then(res => {
        const ctype = (res.headers.get('content-type') || '').toLowerCase()
        if (res.ok && !ctype.includes('text/html')) {
          const copy = res.clone()
          caches.open(CACHE).then(c => c.put(req, copy)).catch(() => {})
        }
        return res
      }))
    )
  }
})

// Web Push lock-screen notification (Rest Timer complete)
self.addEventListener('push', event => {
  let title = '🔔 Rest complete'
  let body = 'Next set ready!'
  let url = '/#gym'
  try {
    if (event.data) {
      const d = event.data.json()
      if (d?.title) title = String(d.title)
      if (d?.body) body = String(d.body)
      if (d?.url) url = String(d.url)
    }
  } catch {
    const txt = event.data?.text?.()
    if (txt) body = txt
  }
  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      icon: '/icon-192.png',
      badge: '/icon-192.png',
      tag: 'tc-rest-timer',
      renotify: true,
      vibrate: [220, 100, 220],
      data: { url },
    })
  )
})

self.addEventListener('notificationclick', event => {
  event.notification.close()
  const targetUrl = event.notification?.data?.url || '/#gym'
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => {
      for (const client of list) {
        if ('focus' in client) {
          return client.focus().then(focused => {
            const c = focused || client
            if ('navigate' in c && !c.url.includes('#gym')) return c.navigate(targetUrl).catch(() => {})
          })
        }
      }
      if (self.clients.openWindow) return self.clients.openWindow(targetUrl)
    })
  )
})
