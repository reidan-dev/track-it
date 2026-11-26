import { lazy } from 'react'

// A deploy can roll out while this tab is still open: its already-loaded
// index.html references chunk hashes a newer build has since replaced, so a
// route-level import() 404s. Reload once to pick up the fresh build instead
// of leaving React stuck on a failed Suspense boundary (blank screen).
export function lazyWithRetry(importer) {
  return lazy(() =>
    importer().catch((err) => {
      const key = 'chunk-retry-reload'
      if (!sessionStorage.getItem(key)) {
        sessionStorage.setItem(key, '1')
        window.location.reload()
        return new Promise(() => {}) // suspend forever; the reload takes over
      }
      sessionStorage.removeItem(key)
      throw err
    })
  )
}
